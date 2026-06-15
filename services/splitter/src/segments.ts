// Pure boundary-fusion logic. No ffmpeg, no I/O — given the detected signals it
// computes the list of clip segments. Kept side-effect free so it can be unit
// tested in isolation (see scripts/test-segments.js).

import type { Segment, SegmentOptions, SegmentResult, Signals } from "./types";

// Merge intervals that overlap or sit within `tol` seconds of each other.
function mergeIntervals(
  intervals: Array<[number, number]>,
  tol: number
): Array<[number, number]> {
  const sorted = intervals
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  for (const [s, e] of sorted) {
    const last = out[out.length - 1];
    if (last && s <= last[1] + tol) {
      last[1] = Math.max(last[1], e);
    } else {
      out.push([s, e]);
    }
  }
  return out;
}

// The regions of [0, duration] NOT covered by the given (merged, sorted) gaps.
function complement(
  gaps: Array<[number, number]>,
  duration: number
): Segment[] {
  const res: Segment[] = [];
  let cursor = 0;
  for (const [s, e] of gaps) {
    if (s > cursor) res.push({ start: cursor, end: Math.min(s, duration) });
    cursor = Math.max(cursor, e);
  }
  if (cursor < duration) res.push({ start: cursor, end: duration });
  return res.filter((seg) => seg.end > seg.start);
}

// Split [0, duration] at the given cut points, merging away any segment shorter
// than minClip (a too-close cut is ignored rather than producing a sliver).
function segmentsFromCuts(
  cuts: number[],
  duration: number,
  minClip: number
): Segment[] {
  const bounds = [0, ...cuts.filter((t) => t > 0 && t < duration), duration].sort(
    (a, b) => a - b
  );
  const segs: Segment[] = [];
  let start = 0;
  for (let i = 1; i < bounds.length; i++) {
    const end = bounds[i];
    const isLast = i === bounds.length - 1;
    if (end - start >= minClip) {
      segs.push({ start, end });
      start = end;
    } else if (isLast) {
      // Trailing sliver: extend the previous segment to the end, or keep it as
      // the single segment if there is no previous one.
      if (segs.length) segs[segs.length - 1].end = end;
      else segs.push({ start, end });
      start = end;
    }
    // otherwise: cut too close, skip it (current segment keeps growing)
  }
  return segs;
}

/**
 * Combined detection strategy:
 *  1. Prefer editorial separators (black/silence gaps). The clips are the
 *     regions between gaps, which also trims the black/silence padding off the
 *     edges for free.
 *  2. If no separators meaningfully split the video, fall back to strong scene
 *     cuts (filtered by minClip so action scenes don't over-segment).
 *  3. If neither yields a split, return the whole source as one clip.
 */
export function computeSegments(
  signals: Signals,
  duration: number,
  opts: SegmentOptions
): SegmentResult {
  if (!(duration > 0)) return { segments: [], strategy: "whole" };

  // 1. Separator-based.
  const gaps = mergeIntervals(
    [...signals.blackIntervals, ...signals.silenceIntervals],
    opts.maxGapMerge
  );
  const separatorClips = complement(gaps, duration).filter(
    (seg) => seg.end - seg.start >= opts.minClip
  );
  if (separatorClips.length >= 2) {
    return { segments: separatorClips, strategy: "separators" };
  }

  // 2. Scene-cut fallback.
  const cuts = signals.sceneCuts
    .filter((c) => c.score >= opts.sceneScoreStrong)
    .map((c) => c.time);
  const sceneClips = segmentsFromCuts(cuts, duration, opts.minClip);
  if (sceneClips.length >= 2) {
    return { segments: sceneClips, strategy: "scene-cuts" };
  }

  // 3. Nothing to split on.
  return { segments: [{ start: 0, end: duration }], strategy: "whole" };
}
