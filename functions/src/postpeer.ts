import * as admin from "firebase-admin";
import cors from "cors";
import * as functions from "firebase-functions/v1";

/**
 * PostPeer integration. PostPeer is a unified social posting API: it owns the
 * OAuth connections for every platform and accepts a single "create post" call
 * that fans out to YouTube / Instagram / Facebook / TikTok. We keep the API key
 * server-side and expose thin, authenticated proxies to the browser.
 *
 * Docs: https://www.postpeer.dev/docs
 */

const POSTPEER_BASE = "https://api.postpeer.dev/v1";
const PROJECT_ID = "clipload-app-1234";
const STORAGE_BUCKET = "clipload-app-1234.firebasestorage.app";
const APP_URL = `https://${PROJECT_ID}.web.app`;

const corsHandler = cors({ origin: true });

// The four platforms the app surfaces. PostPeer slugs are lowercase platform
// names and line up 1:1 with our NetworkId values.
const SUPPORTED_LIST = ["youtube", "instagram", "facebook", "tiktok"] as const;
const SUPPORTED = new Set<string>(SUPPORTED_LIST);

function normalizePlatform(p?: string): string | null {
  if (!p) return null;
  const s = String(p).toLowerCase();
  if (s.includes("youtube")) return "youtube";
  if (s.includes("instagram")) return "instagram";
  if (s.includes("facebook")) return "facebook";
  if (s.includes("tiktok")) return "tiktok";
  return s; // unknown — gets filtered out by SUPPORTED
}

function ppKey(): string {
  const k = process.env.POSTPEER_API_KEY;
  if (!k) throw new Error("POSTPEER_API_KEY no está configurada en el entorno de las funciones");
  return k;
}

// Thin wrapper around the PostPeer REST API. Throws on non-2xx with the API's
// error message when available.
async function pp(path: string, init?: RequestInit): Promise<any> {
  const res = await fetch(`${POSTPEER_BASE}${path}`, {
    ...init,
    headers: {
      "x-access-key": ppKey(),
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const msg = data?.error || data?.message || `PostPeer respondió ${res.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return data;
}

async function verifyBearer(req: functions.https.Request): Promise<string> {
  const idToken = (req.headers.authorization || "").replace("Bearer ", "");
  const decoded = await admin.auth().verifyIdToken(idToken);
  return decoded.uid;
}

// Each Firebase user gets one PostPeer "profile" so their connected accounts
// are isolated from other users sharing the same API key/project.
async function getOrCreateProfile(uid: string): Promise<string> {
  const db = admin.firestore();
  const ref = db.collection("postpeer_profiles").doc(uid);
  const snap = await ref.get();
  const existing = snap.data()?.profileId as string | undefined;
  if (existing) return existing;

  const created = await pp("/profiles", {
    method: "POST",
    body: JSON.stringify({ name: `clipload-${uid}` }),
  });
  const profileId = created?.id || created?.profile?.id || created?.profileId;
  if (!profileId) throw new Error("PostPeer no devolvió un id de perfil");
  await ref.set({ profileId, createdAt: admin.firestore.FieldValue.serverTimestamp() });
  return profileId;
}

async function listIntegrations(profileId: string): Promise<any[]> {
  const data = await pp(`/connect/integrations?profileId=${encodeURIComponent(profileId)}`);
  const list = Array.isArray(data) ? data : data?.integrations || data?.data || [];
  return Array.isArray(list) ? list : [];
}

function mapIntegration(it: any) {
  return {
    id: it.id || it.integrationId,
    platform: normalizePlatform(it.platform),
    accountId: it.accountId || it.account_id || it.id,
    username: it.username || it.handle || null,
    displayName: it.displayName || it.name || it.accountName || null,
  };
}

function buildCaption(content: any): string {
  const tags = Array.isArray(content?.hashtags)
    ? content.hashtags.map((h: string) => `#${h}`).join(" ")
    : "";
  return [content?.title, content?.description, tags]
    .map((s: string) => (s || "").trim())
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Starts PostPeer's OAuth flow for a platform. The client passes a Firebase ID
 * token as a query param; we verify it, ensure the user's profile exists, ask
 * PostPeer for the authorize URL and redirect the browser to it. PostPeer
 * bounces back to the dashboard when done.
 */
export const postpeerConnect = functions.https.onRequest(async (req, res) => {
  const idToken = req.query.token as string | undefined;
  const platform = (req.query.platform as string | undefined)?.toLowerCase();
  if (!idToken || !platform) {
    res.status(400).send("Missing token or platform");
    return;
  }

  let uid: string;
  try {
    uid = (await admin.auth().verifyIdToken(idToken)).uid;
  } catch {
    res.status(401).send("Invalid or expired token");
    return;
  }

  if (!SUPPORTED.has(platform)) {
    res.redirect(`${APP_URL}/dashboard?connected=0`);
    return;
  }

  try {
    const profileId = await getOrCreateProfile(uid);
    const params = new URLSearchParams({
      profileId,
      redirectUrl: `${APP_URL}/dashboard?connected=1`,
    });
    const data = await pp(`/connect/${platform}?${params.toString()}`);
    const url = data?.url || data?.authUrl || data?.redirectUrl;
    if (!url) throw new Error("PostPeer no devolvió una URL de conexión");
    res.redirect(url);
  } catch (e) {
    console.error("postpeerConnect error", e);
    res.redirect(`${APP_URL}/dashboard?connected=0`);
  }
});

/**
 * Returns the user's connected accounts (filtered to the platforms we surface).
 */
export const postpeerIntegrations = functions.https.onRequest((req, res) => {
  corsHandler(req, res, async () => {
    let uid: string;
    try {
      uid = await verifyBearer(req);
    } catch {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    try {
      const profileId = await getOrCreateProfile(uid);
      const integrations = (await listIntegrations(profileId))
        .map(mapIntegration)
        .filter((it) => it.platform && SUPPORTED.has(it.platform));
      res.status(200).json({ integrations });
    } catch (e) {
      console.error("postpeerIntegrations error", e);
      res.status(500).json({ error: e instanceof Error ? e.message : "Error" });
    }
  });
});

/**
 * Disconnects a connected account by its PostPeer integration id.
 */
export const postpeerDisconnect = functions.https.onRequest((req, res) => {
  corsHandler(req, res, async () => {
    let uid: string;
    try {
      uid = await verifyBearer(req);
    } catch {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const integrationId = (req.body?.integrationId || "") as string;
    if (!integrationId) {
      res.status(400).json({ error: "Falta integrationId" });
      return;
    }
    try {
      const profileId = await getOrCreateProfile(uid);
      await pp(
        `/connect/integrations/${encodeURIComponent(integrationId)}?profileId=${encodeURIComponent(profileId)}`,
        { method: "DELETE" }
      );
      res.status(200).json({ success: true });
    } catch (e) {
      console.error("postpeerDisconnect error", e);
      res.status(500).json({ error: e instanceof Error ? e.message : "Error al desconectar" });
    }
  });
});

/**
 * Publishes (or schedules) a saved post through PostPeer:
 *   1. verify the caller owns the post,
 *   2. download the processed clip from Storage,
 *   3. upload it to PostPeer (presigned PUT → publicUrl),
 *   4. create the post targeting the user's connected accounts,
 *   5. write per-network results back to Firestore.
 * If the post has a future scheduledAt, PostPeer handles the scheduling.
 */
export const publishPost = functions
  .runWith({ timeoutSeconds: 540, memory: "1GB" })
  .https.onRequest((req, res) => {
    corsHandler(req, res, async () => {
      if (req.method !== "POST") {
        res.status(405).json({ error: "Method not allowed" });
        return;
      }
      let uid: string;
      try {
        uid = await verifyBearer(req);
      } catch {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      const postId = (req.body?.postId || "") as string;
      if (!postId) {
        res.status(400).json({ error: "Falta postId" });
        return;
      }

      const db = admin.firestore();
      const postRef = db.collection("posts").doc(postId);
      const snap = await postRef.get();
      if (!snap.exists) {
        res.status(404).json({ error: "Post no encontrado" });
        return;
      }
      const post = snap.data()!;
      if (post.uid !== uid) {
        res.status(403).json({ error: "No autorizado" });
        return;
      }

      // Scheduling intent is whether the user saved a scheduledAt at all — NOT a
      // wall-clock comparison. Re-deriving "is it still in the future?" here is a
      // time-of-check/time-of-use bug: clip processing + upload can take long
      // enough that a genuinely-scheduled post would slip under the threshold and
      // get published immediately. If the time has slipped into the past, clamp
      // it forward rather than publishing now against the user's intent.
      const scheduledAtMs: number | null = post.scheduledAt?.toMillis?.() ?? null;
      const isScheduled = scheduledAtMs != null;

      try {
        await postRef.update({
          status: isScheduled ? "scheduled" : "publishing",
          error: admin.firestore.FieldValue.delete(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        // 1. Resolve target accounts from the user's connected integrations.
        const profileId = await getOrCreateProfile(uid);
        const byPlatform = new Map<string, any>();
        for (const raw of await listIntegrations(profileId)) {
          const it = mapIntegration(raw);
          if (it.platform && SUPPORTED.has(it.platform) && !byPlatform.has(it.platform)) {
            byPlatform.set(it.platform, it);
          }
        }

        const targets: Record<string, boolean> = post.targets || {};
        const chosen: Array<{ net: string; accountId: string }> = [];
        const skipped: string[] = [];
        for (const net of SUPPORTED_LIST) {
          if (!targets[net]) continue;
          const it = byPlatform.get(net);
          if (it?.accountId) chosen.push({ net, accountId: it.accountId });
          else skipped.push(net);
        }
        if (!chosen.length) {
          throw new Error("No hay cuentas conectadas para las redes seleccionadas");
        }

        // 2. Download the processed clip and upload it to PostPeer. Derive the
        //    Storage path from the verified uid + postId — never trust the
        //    client-supplied clip.storagePath (the admin SDK bypasses Storage
        //    rules, so a forged path would otherwise read another user's clip).
        const storagePath = `users/${uid}/clips/${postId}.mp4`;
        const bucket = admin.storage().bucket(STORAGE_BUCKET);
        const [buffer] = await bucket.file(storagePath).download();
        const filename = (post.clip?.fileName || `${postId}.mp4`).replace(/[^\w.\-]+/g, "_");

        const uploadInfo = await pp("/media/upload", {
          method: "POST",
          body: JSON.stringify({ filename, mimeType: "video/mp4" }),
        });
        const uploadUrl = uploadInfo?.uploadUrl;
        const publicUrl = uploadInfo?.publicUrl;
        if (!uploadUrl || !publicUrl) throw new Error("PostPeer no devolvió la URL de subida");

        const putRes = await fetch(uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": "video/mp4" },
          body: buffer,
        });
        if (!putRes.ok) throw new Error(`Error subiendo el clip a PostPeer (${putRes.status})`);

        // 3. Build the create-post payload.
        const content = post.content || {};
        const caption = buildCaption(content);
        const tags: string[] = Array.isArray(content.hashtags) ? content.hashtags : [];
        const title = String(content.title || "Clip").slice(0, 100);
        const privacyStatus = post.options?.youtubePrivacy || "public";

        const platforms = chosen.map(({ net, accountId }) => {
          const entry: any = { platform: net, accountId };
          if (net === "youtube") {
            entry.platformSpecificData = {
              title,
              description: content.description || caption,
              privacyStatus,
              tags,
            };
          } else if (net === "tiktok") {
            entry.platformSpecificData = { title };
          }
          return entry;
        });

        const body: any = {
          content: caption || title,
          mediaItems: [{ type: "video", url: publicUrl }],
          platforms,
        };
        if (isScheduled) {
          // Clamp forward if the scheduled instant slipped into the past during
          // processing/upload, so PostPeer doesn't reject a past timestamp.
          const whenMs = Math.max(scheduledAtMs as number, Date.now() + 60_000);
          body.scheduledFor = new Date(whenMs).toISOString();
          body.timezone = "UTC";
        } else {
          body.publishNow = true;
        }

        const created = await pp("/posts", { method: "POST", body: JSON.stringify(body) });
        const ppPostId = created?.id || created?.postId || created?.post?.id || null;

        // 4. Record per-network results.
        const now = Date.now();
        const results: Record<string, any> = {};
        for (const { net } of chosen) results[net] = { ok: true, id: ppPostId || undefined, at: now };
        for (const net of skipped) {
          results[net] = { ok: false, error: "Cuenta no conectada en PostPeer", at: now };
        }

        await postRef.update({
          status: isScheduled ? "scheduled" : skipped.length ? "partial" : "published",
          postpeer: { postId: ppPostId, status: created?.status || null },
          results,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        res.status(200).json({ success: true, postId: ppPostId, scheduled: isScheduled });
      } catch (e) {
        console.error("publishPost error", e);
        const message = e instanceof Error ? e.message : "Error publicando el post";
        await postRef
          .update({
            status: "error",
            error: message,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          })
          .catch(() => {});
        res.status(500).json({ error: message });
      }
    });
  });
