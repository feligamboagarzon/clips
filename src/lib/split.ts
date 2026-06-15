"use client";

import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  type DocumentData,
} from "firebase/firestore";
import { ref, uploadBytesResumable } from "firebase/storage";
import type { User } from "firebase/auth";
import { db, storage, SPLITTER_URL } from "./firebase";
import type { SplitJob } from "./types";

const JOBS = "splitJobs";

export function newJobId(): string {
  return doc(collection(db, JOBS)).id;
}

// Uploads the raw compilation to the user's `sources` namespace (resumable, so a
// 1 h file survives flaky connections). Mirrors uploadClip in posts.ts.
export function uploadSource(
  uid: string,
  jobId: string,
  file: File,
  onProgress?: (ratio: number) => void
): Promise<{ storagePath: string }> {
  const storagePath = `users/${uid}/sources/${jobId}.mp4`;
  const task = uploadBytesResumable(ref(storage, storagePath), file, {
    contentType: file.type || "video/mp4",
  });
  return new Promise((resolve, reject) => {
    task.on(
      "state_changed",
      (snap) => onProgress?.(snap.bytesTransferred / snap.totalBytes),
      reject,
      () => resolve({ storagePath })
    );
  });
}

// Creates the splitJobs/{jobId} document the Cloud Run service will fill in.
export async function createSplitJob(
  uid: string,
  jobId: string,
  meta: { sourcePath: string; sourceName: string }
): Promise<void> {
  await setDoc(doc(db, JOBS, jobId), {
    uid,
    status: "queued",
    progress: 0,
    sourceName: meta.sourceName,
    sourcePath: meta.sourcePath,
    createdPostIds: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

// Kicks off processing on Cloud Run. The request is held open for the whole job
// (that's what keeps the service's CPU allocated); the UI tracks progress via
// subscribeJob, so callers should await this AND watch the job doc.
export async function startSplit(user: User, jobId: string): Promise<void> {
  if (!SPLITTER_URL) {
    throw new Error(
      "El servicio de auto-corte no está configurado (SPLITTER_URL en firebase.ts)."
    );
  }
  const idToken = await user.getIdToken();
  const res = await fetch(`${SPLITTER_URL}/process`, {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ jobId }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "No se pudo procesar la compilación");
  }
}

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === "number") return value;
  return Date.now();
}

function fromSnapshot(id: string, data: DocumentData): SplitJob {
  return {
    id,
    uid: data.uid,
    status: data.status ?? "queued",
    phase: data.phase,
    progress: typeof data.progress === "number" ? data.progress : 0,
    sourceName: data.sourceName ?? "",
    sourcePath: data.sourcePath ?? "",
    sourceDuration: data.sourceDuration,
    detectedCount: data.detectedCount,
    createdPostIds: data.createdPostIds ?? [],
    strategy: data.strategy,
    error: data.error ?? null,
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

// Live subscription to a single job document.
export function subscribeJob(
  jobId: string,
  cb: (job: SplitJob | null) => void
): () => void {
  return onSnapshot(doc(db, JOBS, jobId), (snap) =>
    cb(snap.exists() ? fromSnapshot(snap.id, snap.data()) : null)
  );
}
