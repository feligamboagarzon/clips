// Shared types + tunable defaults for the auto-split pipeline.

export interface SceneCut {
  time: number; // seconds
  score: number; // 0..1 scene-change score
}

// Raw signals produced by the single ffmpeg analysis pass (detect.ts).
export interface Signals {
  sceneCuts: SceneCut[];
  blackIntervals: Array<[number, number]>; // [start, end] in seconds
  silenceIntervals: Array<[number, number]>; // [start, end] in seconds
}

export interface Segment {
  start: number; // seconds
  end: number; // seconds
}

export interface SegmentResult {
  segments: Segment[];
  // How the boundaries were decided — surfaced for logging/debugging.
  //  "separators" → split on black/silence gaps (editorial separators present)
  //  "scene-cuts" → no separators found, fell back to strong scene cuts
  //  "whole"      → nothing to split on, the source is returned as one clip
  strategy: "separators" | "scene-cuts" | "whole";
}

// ffmpeg detection knobs (filter parameters).
export interface DetectParams {
  sceneThreshold: number; // select='gt(scene,X)'
  blackMinDur: number; // blackdetect d=
  blackPixTh: number; // blackdetect pix_th=
  silenceNoise: string; // silencedetect noise= (e.g. "-30dB")
  silenceMinDur: number; // silencedetect d=
}

// Fusion knobs (pure, in segments.ts).
export interface SegmentOptions {
  minClip: number; // discard/merge clips shorter than this (seconds)
  maxGapMerge: number; // treat separators closer than this as one boundary (seconds)
  sceneScoreStrong: number; // min scene score to act as a boundary in the fallback path
}

export const DEFAULT_DETECT: DetectParams = {
  sceneThreshold: 0.4,
  blackMinDur: 0.05,
  blackPixTh: 0.1,
  silenceNoise: "-30dB",
  silenceMinDur: 0.4,
};

// Note: scene cuts are already pre-filtered at detection time by
// DetectParams.sceneThreshold. sceneScoreStrong only adds further filtering
// when real `lavfi.scene_score` metadata is available; keep it aligned with the
// detection threshold so unscored cuts still pass through.
export const DEFAULT_SEGMENT: SegmentOptions = {
  minClip: 2.0,
  maxGapMerge: 0.4,
  sceneScoreStrong: 0.4,
};
