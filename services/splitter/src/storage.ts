// Firebase Storage helpers via the admin SDK (bypasses security rules).
// Download URLs are built with a download token (same shape the client SDK
// produces) to avoid depending on IAM SignBlob for signed URLs.

import { randomUUID } from "crypto";
import * as admin from "firebase-admin";

const BUCKET =
  process.env.STORAGE_BUCKET || "clipload-app-1234.firebasestorage.app";

function bucket() {
  return admin.storage().bucket(BUCKET);
}

export async function downloadSource(
  storagePath: string,
  localPath: string
): Promise<void> {
  await bucket().file(storagePath).download({ destination: localPath });
}

export interface UploadedClip {
  storagePath: string;
  downloadURL: string;
  sizeBytes: number;
}

export async function uploadClip(
  localPath: string,
  destPath: string
): Promise<UploadedClip> {
  const token = randomUUID();
  await bucket().upload(localPath, {
    destination: destPath,
    metadata: {
      contentType: "video/mp4",
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });
  const [meta] = await bucket().file(destPath).getMetadata();
  const downloadURL = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(
    destPath
  )}?alt=media&token=${token}`;
  return { storagePath: destPath, downloadURL, sizeBytes: Number(meta.size) || 0 };
}

export async function deleteFile(storagePath: string): Promise<void> {
  await bucket()
    .file(storagePath)
    .delete({ ignoreNotFound: true })
    .catch(() => undefined);
}
