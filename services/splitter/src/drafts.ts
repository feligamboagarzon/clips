// Creates draft post documents — one per detected clip — in the same `posts`
// collection the web app reads (see src/lib/posts.ts fromSnapshot). The shape
// must match PostDoc exactly so the existing dashboard renders them unchanged.

import * as admin from "firebase-admin";

export interface ClipMetaInput {
  storagePath: string;
  downloadURL: string;
  durationSec: number;
  width: number;
  height: number;
  sizeBytes: number;
  fileName: string;
}

// Mirror of defaultEdit() in src/lib/types.ts — kept in sync manually since the
// service is a separate package.
function defaultEdit(duration: number) {
  return {
    trimStart: 0,
    trimEnd: duration,
    volume: 1,
    overlay: {
      text: "",
      color: "#ffffff",
      bg: "shadow",
      size: "md",
      x: 0.5,
      y: 0.82,
    },
  };
}

export function newPostId(): string {
  return admin.firestore().collection("posts").doc().id;
}

export async function createDraft(
  uid: string,
  postId: string,
  clip: ClipMetaInput,
  title: string
): Promise<void> {
  await admin
    .firestore()
    .collection("posts")
    .doc(postId)
    .set({
      uid,
      clip,
      edit: defaultEdit(clip.durationSec),
      content: { title, description: "", hashtags: [] },
      targets: { youtube: false, instagram: false, facebook: false, tiktok: false },
      options: { youtubePrivacy: "public" },
      status: "draft",
      scheduledAt: null,
      results: {},
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
}
