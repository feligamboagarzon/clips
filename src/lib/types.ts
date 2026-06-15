// Shared domain types for the clip → edit → post → publish pipeline.

export type NetworkId = "youtube" | "instagram" | "facebook" | "tiktok";

// PostPeer connects (and publishes to) every one of these, TikTok included.
export const PUBLISHABLE_NETWORKS: NetworkId[] = ["youtube", "instagram", "facebook", "tiktok"];

export interface TextOverlay {
  text: string;
  color: string; // hex
  bg: "none" | "shadow"; // "shadow" draws a translucent box behind the text
  size: "sm" | "md" | "lg";
  // Normalized position of the text block's CENTER within the frame (0..1).
  // The user drags the overlay anywhere; both the preview and the burned-in
  // render read these coordinates.
  x: number;
  y: number;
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
  error?: string | null; // top-level failure message (whole-post errors)
}

// ---- Auto-split (compilation → many draft clips) ----

export type SplitJobStatus = "queued" | "processing" | "done" | "error";
export type SplitJobPhase = "downloading" | "analyzing" | "cutting" | "done";

// A splitJobs/{id} document: the lifecycle of one compilation being cut into
// individual clips by the Cloud Run splitter service.
export interface SplitJob {
  id: string;
  uid: string;
  status: SplitJobStatus;
  phase?: SplitJobPhase;
  progress: number; // 0..100
  sourceName: string; // original file name (used to title the drafts)
  sourcePath: string; // users/{uid}/sources/{id}.mp4
  sourceDuration?: number;
  detectedCount?: number; // how many clips were detected
  createdPostIds?: string[]; // draft post ids created so far
  strategy?: string; // "separators" | "scene-cuts" | "whole"
  error?: string | null;
  createdAt: number; // ms epoch
  updatedAt: number;
}

export const SPLIT_PHASE_LABELS: Record<SplitJobPhase, string> = {
  downloading: "Preparando el video…",
  analyzing: "Analizando y detectando clips…",
  cutting: "Cortando y creando borradores…",
  done: "Listo",
};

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
      x: 0.5,
      y: 0.82,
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
