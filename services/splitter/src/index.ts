// Cloud Run service: splits an uploaded compilation into individual clips and
// creates one draft post per clip.
//
// Flow (POST /process { jobId }):
//   verify Firebase ID token → load splitJobs/{jobId} (owned by caller)
//   → download source from Storage → one ffmpeg analysis pass
//   → fuse signals into segments → cut each segment, upload, create a draft
//   → clean up → mark the job done. Progress is written to the job doc
//   throughout so the browser can show it live.

import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import express, { type Request, type Response } from "express";
import cors from "cors";
import * as admin from "firebase-admin";

import { detectSignals } from "./detect";
import { computeSegments } from "./segments";
import { cut, probe } from "./ffmpeg";
import { downloadSource, uploadClip, deleteFile } from "./storage";
import { createDraft, newPostId } from "./drafts";
import { updateJob } from "./job";
import { DEFAULT_DETECT, DEFAULT_SEGMENT } from "./types";

admin.initializeApp();

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

app.get("/health", (_req, res) => res.status(200).send("ok"));

async function verifyToken(req: Request): Promise<string> {
  const idToken = (req.headers.authorization || "").replace("Bearer ", "");
  const decoded = await admin.auth().verifyIdToken(idToken);
  return decoded.uid;
}

function baseTitle(fileName: string): string {
  const noExt = (fileName || "").replace(/\.[^/.]+$/, "").trim();
  return noExt || "Clip";
}

app.post("/process", async (req: Request, res: Response) => {
  let uid: string;
  try {
    uid = await verifyToken(req);
  } catch {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const jobId = String(req.body?.jobId || "");
  if (!jobId) {
    res.status(400).json({ error: "Falta jobId" });
    return;
  }

  const db = admin.firestore();
  const jobRef = db.collection("splitJobs").doc(jobId);
  const snap = await jobRef.get();
  if (!snap.exists) {
    res.status(404).json({ error: "Job no encontrado" });
    return;
  }
  const job = snap.data()!;
  if (job.uid !== uid) {
    res.status(403).json({ error: "No autorizado" });
    return;
  }

  // Security: the source must live under the caller's namespace.
  const sourcePath: string = job.sourcePath || `users/${uid}/sources/${jobId}.mp4`;
  if (!sourcePath.startsWith(`users/${uid}/`)) {
    res.status(403).json({ error: "Ruta de origen inválida" });
    return;
  }

  const tmpDir = os.tmpdir();
  const localSource = path.join(tmpDir, `${jobId}-src.mp4`);
  const tempClips: string[] = [];

  try {
    await updateJob(jobId, { status: "processing", phase: "downloading", progress: 5 });
    await downloadSource(sourcePath, localSource);

    const meta = await probe(localSource);
    await updateJob(jobId, { sourceDuration: meta.durationSec, phase: "analyzing", progress: 15 });

    // One decode pass for black + silence + scene signals.
    const signals = await detectSignals(localSource, DEFAULT_DETECT);
    const { segments, strategy } = computeSegments(signals, meta.durationSec, DEFAULT_SEGMENT);

    await updateJob(jobId, {
      phase: "cutting",
      progress: 30,
      detectedCount: segments.length,
      strategy,
    });

    const title = baseTitle(job.sourceName || "");
    const createdPostIds: string[] = [];

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const postId = newPostId();
      const localClip = path.join(tmpDir, `${jobId}-clip-${i}.mp4`);
      tempClips.push(localClip);

      await cut(localSource, seg.start, seg.end, localClip);
      const clipMeta = await probe(localClip);
      const dest = `users/${uid}/clips/${postId}.mp4`;
      const uploaded = await uploadClip(localClip, dest);

      await createDraft(uid, postId, {
        storagePath: uploaded.storagePath,
        downloadURL: uploaded.downloadURL,
        durationSec: clipMeta.durationSec || seg.end - seg.start,
        width: clipMeta.width || meta.width,
        height: clipMeta.height || meta.height,
        sizeBytes: uploaded.sizeBytes,
        fileName: `${title} - Clip ${i + 1}.mp4`,
      }, `${title} — Clip ${i + 1}`);

      createdPostIds.push(postId);

      // Spread cutting across 30 → 95%.
      const progress = 30 + Math.round(((i + 1) / segments.length) * 65);
      await updateJob(jobId, { progress, createdPostIds });

      await fs.rm(localClip, { force: true }).catch(() => undefined);
    }

    // Best-effort cleanup: drop the (large) source from Storage and disk.
    await deleteFile(sourcePath);

    await updateJob(jobId, { status: "done", phase: "done", progress: 100, createdPostIds });
    res.status(200).json({ success: true, count: createdPostIds.length, strategy });
  } catch (e) {
    console.error("split /process error", e);
    const message = e instanceof Error ? e.message : "Error al procesar el video";
    await updateJob(jobId, { status: "error", error: message }).catch(() => undefined);
    res.status(500).json({ error: message });
  } finally {
    await fs.rm(localSource, { force: true }).catch(() => undefined);
    await Promise.all(tempClips.map((c) => fs.rm(c, { force: true }).catch(() => undefined)));
  }
});

const port = Number(process.env.PORT) || 8080;
app.listen(port, () => console.log(`clip-splitter listening on :${port}`));
