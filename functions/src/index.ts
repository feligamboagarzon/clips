import * as crypto from "crypto";
import { Readable } from "stream";
import * as admin from "firebase-admin";
import cors from "cors";
import * as functions from "firebase-functions/v1";
import { google } from "googleapis";
import Busboy from "busboy";

admin.initializeApp();
const db = admin.firestore();

export { metaAuthStart, metaAuthCallback, metaDisconnect, metaUpload } from "./meta";

// PostPeer-based publishing pipeline (unified social posting).
export {
  postpeerConnect,
  postpeerIntegrations,
  postpeerDisconnect,
  publishPost,
} from "./postpeer";

const PROJECT_ID = "clipload-app-1234";
const CLIENT_ID =
  "73326439355-5uanv3pjiv6mocnrpfgl2joc8und0qb9.apps.googleusercontent.com";
const REDIRECT_URI = `https://us-central1-${PROJECT_ID}.cloudfunctions.net/youtubeAuthCallback`;
const APP_URL = `https://${PROJECT_ID}.web.app`;

const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
];

const corsHandler = cors({ origin: true });

const RUNTIME_OPTS: functions.RuntimeOptions = { secrets: ["YOUTUBE_CLIENT_SECRET"] };

function getOAuthClient() {
  return new google.auth.OAuth2(
    CLIENT_ID,
    process.env.YOUTUBE_CLIENT_SECRET,
    REDIRECT_URI
  );
}

/**
 * Starts the YouTube OAuth flow. The client passes a fresh Firebase ID token
 * as a query param; we verify it, stash a state nonce mapped to the uid, and
 * redirect to Google's consent screen.
 */
export const youtubeAuthStart = functions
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
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const url = getOAuthClient().generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      scope: YOUTUBE_SCOPES,
      state,
    });

    res.redirect(url);
  });

/**
 * Google redirects here after the user grants (or denies) access.
 * Exchanges the code for tokens, stores them, and bounces back to the app.
 */
export const youtubeAuthCallback = functions
  .runWith(RUNTIME_OPTS)
  .https.onRequest(async (req, res) => {
    const { code, state, error } = req.query;

    if (error) {
      res.redirect(`${APP_URL}/dashboard?youtube=error`);
      return;
    }

    if (!code || !state) {
      res.status(400).send("Missing code or state");
      return;
    }

    const stateRef = db.collection("oauth_states").doc(state as string);
    const stateDoc = await stateRef.get();
    if (!stateDoc.exists) {
      res.redirect(`${APP_URL}/dashboard?youtube=error`);
      return;
    }
    const { uid } = stateDoc.data() as { uid: string };
    await stateRef.delete();

    try {
      const oauth2Client = getOAuthClient();
      const { tokens } = await oauth2Client.getToken(code as string);
      oauth2Client.setCredentials(tokens);

      const tokenUpdate: Record<string, unknown> = {
        access_token: tokens.access_token,
        expiry_date: tokens.expiry_date,
        scope: tokens.scope,
      };
      if (tokens.refresh_token) {
        tokenUpdate.refresh_token = tokens.refresh_token;
      }
      await db
        .collection("youtube_tokens")
        .doc(uid)
        .set(tokenUpdate, { merge: true });

      let channelTitle = "";
      try {
        const youtube = google.youtube({ version: "v3", auth: oauth2Client });
        const channelRes = await youtube.channels.list({
          part: ["snippet"],
          mine: true,
        });
        channelTitle = channelRes.data.items?.[0]?.snippet?.title ?? "";
      } catch (e) {
        console.error("Failed to fetch channel info", e);
      }

      await db.collection("youtube_connections").doc(uid).set({
        connected: true,
        channelTitle,
        connectedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      res.redirect(`${APP_URL}/dashboard?youtube=connected`);
    } catch (e) {
      console.error("YouTube OAuth callback error", e);
      res.redirect(`${APP_URL}/dashboard?youtube=error`);
    }
  });

/**
 * Disconnects YouTube: deletes stored tokens and marks the connection off.
 */
export const youtubeDisconnect = functions
  .runWith(RUNTIME_OPTS)
  .https.onRequest((req, res) => {
    corsHandler(req, res, async () => {
      const idToken = (req.headers.authorization || "").replace(
        "Bearer ",
        ""
      );
      let uid: string;
      try {
        const decoded = await admin.auth().verifyIdToken(idToken);
        uid = decoded.uid;
      } catch {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      await Promise.all([
        db.collection("youtube_tokens").doc(uid).delete(),
        db
          .collection("youtube_connections")
          .doc(uid)
          .set({ connected: false }, { merge: true }),
      ]);

      res.status(200).json({ success: true });
    });
  });

/**
 * Accepts a multipart upload (field "video" + metadata fields) and publishes
 * it to the connected YouTube channel on behalf of the authenticated user.
 */
export const youtubeUpload = functions
  .runWith({ ...RUNTIME_OPTS, timeoutSeconds: 540, memory: "1GB" })
  .https.onRequest((req, res) => {
    corsHandler(req, res, async () => {
      if (req.method !== "POST") {
        res.status(405).json({ error: "Method not allowed" });
        return;
      }

      const idToken = (req.headers.authorization || "").replace(
        "Bearer ",
        ""
      );
      let uid: string;
      try {
        const decoded = await admin.auth().verifyIdToken(idToken);
        uid = decoded.uid;
      } catch {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      const tokenRef = db.collection("youtube_tokens").doc(uid);
      const tokenDoc = await tokenRef.get();
      if (!tokenDoc.exists || !tokenDoc.data()?.refresh_token) {
        res.status(400).json({ error: "YouTube no está conectado" });
        return;
      }
      const tokenData = tokenDoc.data()!;

      const oauth2Client = getOAuthClient();
      oauth2Client.setCredentials({
        refresh_token: tokenData.refresh_token,
        access_token: tokenData.access_token,
        expiry_date: tokenData.expiry_date,
      });

      const busboy = Busboy({ headers: req.headers });
      const fields: Record<string, string> = {};
      const chunks: Buffer[] = [];
      let hasFile = false;

      busboy.on("field", (name, val) => {
        fields[name] = val;
      });

      busboy.on("file", (_name, file) => {
        hasFile = true;
        file.on("data", (data: Buffer) => chunks.push(data));
      });

      busboy.on("finish", async () => {
        if (!hasFile) {
          res.status(400).json({ error: "No se recibió el archivo de video" });
          return;
        }

        try {
          const youtube = google.youtube({ version: "v3", auth: oauth2Client });
          const buffer = Buffer.concat(chunks);

          const response = await youtube.videos.insert({
            part: ["snippet", "status"],
            requestBody: {
              snippet: {
                title: fields.title?.slice(0, 100) || "Clip subido desde Clipload",
                description: fields.description || "Subido con Clipload",
              },
              status: {
                privacyStatus:
                  (fields.privacyStatus as "public" | "private" | "unlisted") ||
                  "private",
              },
            },
            media: {
              body: Readable.from(buffer),
            },
          });

          const creds = oauth2Client.credentials;
          if (creds.access_token && creds.access_token !== tokenData.access_token) {
            await tokenRef.set(
              { access_token: creds.access_token, expiry_date: creds.expiry_date },
              { merge: true }
            );
          }

          res.status(200).json({ success: true, videoId: response.data.id });
        } catch (e: unknown) {
          console.error("YouTube upload error", e);
          const message = e instanceof Error ? e.message : "Error subiendo a YouTube";
          res.status(500).json({ error: message });
        }
      });

      if (req.rawBody) {
        busboy.end(req.rawBody);
      } else {
        req.pipe(busboy);
      }
    });
  });
