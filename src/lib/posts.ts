"use client";

import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
} from "firebase/firestore";
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from "firebase/storage";
import type { User } from "firebase/auth";
import { db, storage, FUNCTIONS_BASE_URL } from "./firebase";
import type { ClipEdit, ClipMeta, NetworkId, PostContent, PostDoc } from "./types";

const POSTS = "posts";

export function newPostId(): string {
  return doc(collection(db, POSTS)).id;
}

// Uploads the processed clip to Storage under the user's namespace and returns
// its path + a download URL.
export function uploadClip(
  uid: string,
  postId: string,
  blob: Blob,
  onProgress?: (ratio: number) => void
): Promise<{ storagePath: string; downloadURL: string }> {
  const storagePath = `users/${uid}/clips/${postId}.mp4`;
  const task = uploadBytesResumable(ref(storage, storagePath), blob, {
    contentType: "video/mp4",
  });

  return new Promise((resolve, reject) => {
    task.on(
      "state_changed",
      (snap) => onProgress?.(snap.bytesTransferred / snap.totalBytes),
      reject,
      async () => {
        const downloadURL = await getDownloadURL(task.snapshot.ref);
        resolve({ storagePath, downloadURL });
      }
    );
  });
}

export interface SavePostInput {
  uid: string;
  id: string;
  clip: ClipMeta;
  edit: ClipEdit;
  content: PostContent;
  targets: Record<NetworkId, boolean>;
  youtubePrivacy: PostDoc["options"]["youtubePrivacy"];
  scheduledAt: number | null; // ms epoch or null
}

// Creates (or overwrites) the post document. status is derived from whether a
// schedule was requested; actual publishing is performed by Cloud Functions.
export async function savePost(input: SavePostInput): Promise<void> {
  const ref = doc(db, POSTS, input.id);
  await setDoc(ref, {
    uid: input.uid,
    clip: input.clip,
    edit: input.edit,
    content: input.content,
    targets: input.targets,
    options: { youtubePrivacy: input.youtubePrivacy },
    status: input.scheduledAt ? "scheduled" : "draft",
    scheduledAt: input.scheduledAt ? Timestamp.fromMillis(input.scheduledAt) : null,
    results: {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updatePost(id: string, patch: DocumentData): Promise<void> {
  await updateDoc(doc(db, POSTS, id), { ...patch, updatedAt: serverTimestamp() });
}

export async function deletePost(post: Pick<PostDoc, "id" | "clip">): Promise<void> {
  await deleteDoc(doc(db, POSTS, post.id));
  if (post.clip?.storagePath) {
    await deleteObject(ref(storage, post.clip.storagePath)).catch(() => {});
  }
}

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === "number") return value;
  return Date.now();
}

function fromSnapshot(id: string, data: DocumentData): PostDoc {
  return {
    id,
    uid: data.uid,
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
    clip: data.clip,
    edit: data.edit,
    content: data.content,
    targets: data.targets,
    options: data.options ?? { youtubePrivacy: "public" },
    status: data.status ?? "draft",
    scheduledAt: data.scheduledAt instanceof Timestamp ? data.scheduledAt.toMillis() : null,
    results: data.results ?? {},
    error: data.error ?? null,
  };
}

// Subscribes to the signed-in user's posts, newest first.
export function subscribePosts(uid: string, cb: (posts: PostDoc[]) => void): () => void {
  const q = query(collection(db, POSTS), where("uid", "==", uid), orderBy("createdAt", "desc"));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => fromSnapshot(d.id, d.data())));
  });
}

// Triggers immediate publishing on the backend. The Cloud Function reads the
// clip from Storage and the metadata from Firestore using the verified uid.
export async function publishNow(user: User, postId: string): Promise<void> {
  const idToken = await user.getIdToken();
  const res = await fetch(`${FUNCTIONS_BASE_URL}/publishPost`, {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ postId }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "No se pudo publicar el post");
  }
}

// Re-queues a post for immediate publishing (used by retry).
export async function requeueNow(id: string): Promise<void> {
  await updatePost(id, { status: "draft", scheduledAt: null });
}
