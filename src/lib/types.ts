// Shared domain types for the clip → edit → post → publish pipeline.

export type NetworkId = "youtube" | "instagram" | "facebook" | "tiktok";

export const PUBLISHABLE_NETWORKS: NetworkId[] = ["youtube", "instagram", "facebook"];

export interface TextOverlay {
  text: string;
  color: string; // hex
  bg: "none" | "shadow"; // "shadow" draws a translucent box behind the text
  size: "sm" | "md" | "lg";
  position: "top" | "center" | "bottom";
}

export interface ClipEdit {
  trimStart: number; // seconds
  trimEnd: number; // seconds
  overlay: TextOverlay;
  volume: number; // 0..2, 1 = original
}

export interface ClipMeta {
  storagePath: string;
  downloadURL: string;
  durationSec: number;
  width: number;
  height: number;
  sizeBytes: number;
  fileName: string;
}

export interface PostContent {
  title: string;
  description: string;
  hashtags: string[]; // stored without the leading '#'
}

export type PostStatus =
  | "draft"
  | "scheduled"
  | "publishing"
  | "published"
  | "partial"
  | "error";

export interface NetworkResult {
  ok: boolean;
  id?: string;
  url?: string;
  error?: string;
  at?: number; // ms epoch
}

export interface PostDoc {
  id: string;
  uid: string;
  createdAt: number; // ms epoch (converted from Firestore Timestamp on read)
  updatedAt: number;
  clip: ClipMeta;
  edit: ClipEdit;
  content: PostContent;
  targets: Record<NetworkId, boolean>;
  options: { youtubePrivacy: "public" | "unlisted" | "private" };
  status: PostStatus;
  scheduledAt: number | null; // ms epoch, null for immediate/draft
  results: Partial<Record<NetworkId, NetworkResult>>;
}

export const NETWORK_LABELS: Record<NetworkId, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
};

export const STATUS_LABELS: Record<PostStatus, string> = {
  draft: "Borrador",
  scheduled: "Programado",
  publishing: "Publicando",
  published: "Publicado",
  partial: "Parcial",
  error: "Error",
};

export function defaultEdit(duration: number): ClipEdit {
  return {
    trimStart: 0,
    trimEnd: duration,
    volume: 1,
    overlay: {
      text: "",
      color: "#ffffff",
      bg: "shadow",
      size: "md",
      position: "bottom",
    },
  };
}

// Builds the caption/description a given network should receive, combining the
// post body with hashtags. Kept on the client to power the live preview; the
// backend builds the same string independently when publishing.
export function buildCaption(content: PostContent): string {
  const tags = content.hashtags.map((h) => `#${h}`).join(" ");
  return [content.title, content.description, tags]
    .map((s) => s.trim())
    .filter(Boolean)
    .join("\n\n");
}
