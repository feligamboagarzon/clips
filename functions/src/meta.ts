import * as crypto from "crypto";
import * as admin from "firebase-admin";
import cors from "cors";
import * as functions from "firebase-functions/v1";
import Busboy from "busboy";

const db = admin.firestore();

const PROJECT_ID = "clipload-app-1234";
const STORAGE_BUCKET = "clipload-app-1234.firebasestorage.app";
const META_APP_ID = "1012958464468498";
const REDIRECT_URI = `https://us-central1-${PROJECT_ID}.cloudfunctions.net/metaAuthCallback`;
const APP_URL = `https://${PROJECT_ID}.web.app`;
const GRAPH_VERSION = "v21.0";
const GRAPH_URL = `https://graph.facebook.com/${GRAPH_VERSION}`;

const META_SCOPES = [
  "pages_show_list",
  "pages_manage_posts",
  "pages_read_engagement",
  "instagram_basic",
  "instagram_content_publish",
  "business_management",
].join(",");

const corsHandler = cors({ origin: true });
const RUNTIME_OPTS: functions.RuntimeOptions = { secrets: ["META_APP_SECRET"] };

/**
 * Starts the Meta (Facebook/Instagram) OAuth flow. Mirrors youtubeAuthStart:
 * verify the caller's Firebase ID token, stash a state nonce, redirect to
 * Facebook's login dialog.
 */
export const metaAuthStart = functions
  .runWith(RUNTIME_OPTS)
  .https.onRequest(async (req, res) => {
    const idToken = req.query.token as string | undefined;
    if (!idToken) {
      res.status(400).send("Missing token");
      return;
    }

    let uid: string;
    try {
      const decoded = await admin.auth().verifyIdToken(idToken);
      uid = decoded.uid;
    } catch {
      res.status(401).send("Invalid or expired token");
      return;
    }

    const state = crypto.randomBytes(16).toString("hex");
    await db.collection("oauth_states").doc(state).set({
      uid,
      provider: "meta",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const params = new URLSearchParams({
      client_id: META_APP_ID,
      redirect_uri: REDIRECT_URI,
      state,
      scope: META_SCOPES,
      response_type: "code",
    });

    res.redirect(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params.toString()}`);
  });

/**
 * Facebook redirects here after consent. Exchanges the code for a long-lived
 * user token, discovers the user's Page (and its linked Instagram Business
 * account), and stores everything needed to publish later.
 */
export const metaAuthCallback = functions
  .runWith(RUNTIME_OPTS)
  .https.onRequest(async (req, res) => {
    const { code, state, error } = req.query;

    if (error) {
      res.redirect(`${APP_URL}/dashboard?meta=error`);
      return;
    }
    if (!code || !state) {
      res.status(400).send("Missing code or state");
      return;
    }

    const stateRef = db.collection("oauth_states").doc(state as string);
    const stateDoc = await stateRef.get();
    if (!stateDoc.exists) {
      res.redirect(`${APP_URL}/dashboard?meta=error`);
      return;
    }
    const { uid } = stateDoc.data() as { uid: string };
    await stateRef.delete();

    const appSecret = process.env.META_APP_SECRET as string;

    try {
      // 1. Exchange code for a short-lived user access token.
      const tokenParams = new URLSearchParams({
        client_id: META_APP_ID,
        client_secret: appSecret,
        redirect_uri: REDIRECT_URI,
        code: code as string,
      });
      const shortLivedRes = await fetch(`${GRAPH_URL}/oauth/access_token?${tokenParams.toString()}`);
      const shortLivedData = await shortLivedRes.json() as any;
      if (!shortLivedRes.ok) {
        throw new Error(shortLivedData.error?.message || "Error obteniendo token de acceso");
      }

      // 2. Exchange for a long-lived user access token (~60 days).
      const longLivedParams = new URLSearchParams({
        grant_type: "fb_exchange_token",
        client_id: META_APP_ID,
        client_secret: appSecret,
        fb_exchange_token: shortLivedData.access_token,
      });
      const longLivedRes = await fetch(`${GRAPH_URL}/oauth/access_token?${longLivedParams.toString()}`);
      const longLivedData = await longLivedRes.json() as any;
      if (!longLivedRes.ok) {
        throw new Error(longLivedData.error?.message || "Error obteniendo token de larga duración");
      }
      const userAccessToken = longLivedData.access_token as string;

      // 3. List the Pages this user manages.
      const pagesRes = await fetch(
        `${GRAPH_URL}/me/accounts?fields=id,name,access_token&access_token=${encodeURIComponent(userAccessToken)}`
      );
      const pagesData = await pagesRes.json() as any;
      if (!pagesRes.ok) {
        throw new Error(pagesData.error?.message || "Error obteniendo páginas de Facebook");
      }
      const page = pagesData.data?.[0];
      if (!page) {
        throw new Error("No se encontró ninguna Página de Facebook administrada por este usuario");
      }

      // 4. Find the Instagram Business account linked to that Page (if any).
      let igUserId: string | null = null;
      let igUsername: string | null = null;
      try {
        const igRes = await fetch(
          `${GRAPH_URL}/${page.id}?fields=instagram_business_account{id,username}&access_token=${encodeURIComponent(page.access_token)}`
        );
        const igData = await igRes.json() as any;
        if (igRes.ok && igData.instagram_business_account) {
          igUserId = igData.instagram_business_account.id;
          igUsername = igData.instagram_business_account.username;
        }
      } catch (e) {
        console.error("Failed to fetch Instagram business account", e);
      }

      await db.collection("meta_tokens").doc(uid).set({
        pageId: page.id,
        pageName: page.name,
        pageAccessToken: page.access_token,
        igUserId,
        igUsername,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      await db.collection("meta_connections").doc(uid).set({
        facebookConnected: true,
        facebookPageName: page.name,
        instagramConnected: !!igUserId,
        instagramUsername: igUsername,
        connectedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      res.redirect(`${APP_URL}/dashboard?meta=connected`);
    } catch (e) {
      console.error("Meta OAuth callback error", e);
      res.redirect(`${APP_URL}/dashboard?meta=error`);
    }
  });

/**
 * Disconnects Facebook/Instagram: deletes stored tokens and clears status.
 */
export const metaDisconnect = functions
  .runWith(RUNTIME_OPTS)
  .https.onRequest((req, res) => {
    corsHandler(req, res, async () => {
      const idToken = (req.headers.authorization || "").replace("Bearer ", "");
      let uid: string;
      try {
        const decoded = await admin.auth().verifyIdToken(idToken);
        uid = decoded.uid;
      } catch {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      await Promise.all([
        db.collection("meta_tokens").doc(uid).delete(),
        db.collection("meta_connections").doc(uid).set(
          { facebookConnected: false, instagramConnected: false },
          { merge: true }
        ),
      ]);

      res.status(200).json({ success: true });
    });
  });

function parseMultipart(req: functions.https.Request): Promise<{
  fields: Record<string, string>;
  buffer: Buffer;
  filename: string;
  mimeType: string;
}> {
  return new Promise((resolve, reject) => {
    const busboy = Busboy({ headers: req.headers });
    const fields: Record<string, string> = {};
    const chunks: Buffer[] = [];
    let filename = "video.mp4";
    let mimeType = "video/mp4";
    let hasFile = false;

    busboy.on("field", (name, val) => {
      fields[name] = val;
    });

    busboy.on("file", (_name, file, info) => {
      hasFile = true;
      filename = info.filename || filename;
      mimeType = info.mimeType || mimeType;
      file.on("data", (data: Buffer) => chunks.push(data));
    });

    busboy.on("finish", () => {
      if (!hasFile) {
        reject(new Error("No se recibió el archivo de video"));
        return;
      }
      resolve({ fields, buffer: Buffer.concat(chunks), filename, mimeType });
    });

    busboy.on("error", reject);

    if (req.rawBody) {
      busboy.end(req.rawBody);
    } else {
      req.pipe(busboy);
    }
  });
}

async function publishToFacebookPage(pageId: string, pageAccessToken: string, buffer: Buffer, filename: string, mimeType: string, description: string) {
  const form = new FormData();
  form.append("access_token", pageAccessToken);
  form.append("description", description);
  form.append("source", new Blob([new Uint8Array(buffer)], { type: mimeType }), filename);

  const res = await fetch(`https://graph-video.facebook.com/${GRAPH_VERSION}/${pageId}/videos`, {
    method: "POST",
    body: form,
  });
  const data = await res.json() as any;
  if (!res.ok) {
    throw new Error(data.error?.message || "Error publicando en Facebook");
  }
  return data;
}

async function publishToInstagram(igUserId: string, pageAccessToken: string, buffer: Buffer, filename: string, mimeType: string, caption: string) {
  // Instagram requires a publicly reachable URL for the video, so stage it
  // in Cloud Storage with a short-lived signed URL.
  const bucket = admin.storage().bucket(STORAGE_BUCKET);
  const tempPath = `temp-uploads/${igUserId}-${Date.now()}-${filename}`;
  const file = bucket.file(tempPath);

  try {
    await file.save(buffer, { contentType: mimeType });
    const [videoUrl] = await file.getSignedUrl({
      action: "read",
      expires: Date.now() + 30 * 60 * 1000,
    });

    const containerParams = new URLSearchParams({
      media_type: "REELS",
      video_url: videoUrl,
      caption,
      access_token: pageAccessToken,
    });
    const containerRes = await fetch(`${GRAPH_URL}/${igUserId}/media?${containerParams.toString()}`, {
      method: "POST",
    });
    const containerData = await containerRes.json() as any;
    if (!containerRes.ok) {
      throw new Error(containerData.error?.message || "Error creando el contenedor de Instagram");
    }
    const creationId = containerData.id;

    // Poll until Instagram finishes processing the video.
    const maxAttempts = 60;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const statusRes = await fetch(
        `${GRAPH_URL}/${creationId}?fields=status_code&access_token=${encodeURIComponent(pageAccessToken)}`
      );
      const statusData = await statusRes.json() as any;
      if (statusData.status_code === "FINISHED") break;
      if (statusData.status_code === "ERROR") {
        throw new Error("Instagram no pudo procesar el video");
      }
      if (attempt === maxAttempts - 1) {
        throw new Error("Tiempo de espera agotado procesando el video en Instagram");
      }
      await new Promise((r) => setTimeout(r, 3000));
    }

    const publishParams = new URLSearchParams({
      creation_id: creationId,
      access_token: pageAccessToken,
    });
    const publishRes = await fetch(`${GRAPH_URL}/${igUserId}/media_publish?${publishParams.toString()}`, {
      method: "POST",
    });
    const publishData = await publishRes.json() as any;
    if (!publishRes.ok) {
      throw new Error(publishData.error?.message || "Error publicando en Instagram");
    }
    return publishData;
  } finally {
    file.delete().catch((e) => console.error("Failed to delete temp upload", e));
  }
}

/**
 * Publishes a clip to the user's Facebook Page and/or linked Instagram
 * account. The "platform" field selects which one(s): "facebook",
 * "instagram", or "both".
 */
export const metaUpload = functions
  .runWith({ ...RUNTIME_OPTS, timeoutSeconds: 540, memory: "1GB" })
  .https.onRequest((req, res) => {
    corsHandler(req, res, async () => {
      if (req.method !== "POST") {
        res.status(405).json({ error: "Method not allowed" });
        return;
      }

      const idToken = (req.headers.authorization || "").replace("Bearer ", "");
      let uid: string;
      try {
        const decoded = await admin.auth().verifyIdToken(idToken);
        uid = decoded.uid;
      } catch {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      const tokenDoc = await db.collection("meta_tokens").doc(uid).get();
      if (!tokenDoc.exists) {
        res.status(400).json({ error: "Facebook/Instagram no está conectado" });
        return;
      }
      const tokenData = tokenDoc.data()!;

      try {
        const { fields, buffer, filename, mimeType } = await parseMultipart(req);
        const platform = fields.platform || "facebook";
        const caption = fields.title || "Subido con Clipload";

        if (platform === "facebook") {
          const data = await publishToFacebookPage(tokenData.pageId, tokenData.pageAccessToken, buffer, filename, mimeType, caption);
          res.status(200).json({ success: true, facebook: data });
          return;
        }

        if (platform === "instagram") {
          if (!tokenData.igUserId) {
            res.status(400).json({ error: "No hay una cuenta de Instagram vinculada a tu Página" });
            return;
          }
          const data = await publishToInstagram(tokenData.igUserId, tokenData.pageAccessToken, buffer, filename, mimeType, caption);
          res.status(200).json({ success: true, instagram: data });
          return;
        }

        res.status(400).json({ error: "Plataforma no soportada" });
      } catch (e: unknown) {
        console.error("Meta upload error", e);
        const message = e instanceof Error ? e.message : "Error publicando el video";
        res.status(500).json({ error: message });
      }
    });
  });
