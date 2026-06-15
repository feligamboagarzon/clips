// Single ffmpeg analysis pass: detect black frames, audio silence and scene
// cuts in one decode, then parse the signals out of ffmpeg's stderr.

import { spawn } from "child_process";
import type { DetectParams, Signals } from "./types";

// Builds the ffmpeg args for the combined analysis pass.
//
//   blackdetect → black_start/black_end lines
//   select(scene)+metadata=print → pts_time (+ lavfi.scene_score) for cut frames
//   silencedetect → silence_start/silence_end lines
//
// blackdetect sits before select so it sees every frame; select only thins out
// what reaches metadata=print. Output is muxed to null — we only want the logs.
export function buildDetectArgs(input: string, p: DetectParams): string[] {
  const vf =
    `blackdetect=d=${p.blackMinDur}:pix_th=${p.blackPixTh},` +
    `select='gt(scene,${p.sceneThreshold})',metadata=print`;
  const af = `silencedetect=noise=${p.silenceNoise}:d=${p.silenceMinDur}`;
  return [
    "-hide_banner",
    "-nostats",
    "-i",
    input,
    "-vf",
    vf,
    "-af",
    af,
    "-f",
    "null",
    "-",
  ];
}

// Parses the analysis pass stderr into structured signals. `fallbackScore` is
// used for selected scene frames when ffmpeg didn't emit lavfi.scene_score
// (they already exceeded the detection threshold, so they're real cuts).
export function parseSignals(stderr: string, fallbackScore: number): Signals {
  const sceneCuts: Signals["sceneCuts"] = [];
  const blackIntervals: Array<[number, number]> = [];
  const silenceIntervals: Array<[number, number]> = [];

  let pendingSceneTime: number | null = null;
  let pendingSceneScored = false;
  let pendingSilenceStart: number | null = null;

  for (const line of stderr.split(/\r?\n/)) {
    // Scene: metadata=print emits "... pts_time:T" then optionally
    // "lavfi.scene_score=S" on the next line.
    const pts = line.match(/pts_time:\s*([0-9.]+)/);
    if (pts) {
      // Flush a previous unscored cut before starting a new one.
      if (pendingSceneTime != null && !pendingSceneScored) {
        sceneCuts.push({ time: pendingSceneTime, score: fallbackScore });
      }
      pendingSceneTime = parseFloat(pts[1]);
      pendingSceneScored = false;
    }
    const score = line.match(/lavfi\.scene_score=\s*([0-9.]+)/);
    if (score && pendingSceneTime != null) {
      sceneCuts.push({ time: pendingSceneTime, score: parseFloat(score[1]) });
      pendingSceneTime = null;
      pendingSceneScored = true;
    }

    // Black: "black_start:X black_end:Y black_duration:Z" on one line.
    const black = line.match(/black_start:\s*([0-9.]+)\s+black_end:\s*([0-9.]+)/);
    if (black) blackIntervals.push([parseFloat(black[1]), parseFloat(black[2])]);

    // Silence: start and end on separate lines.
    const silStart = line.match(/silence_start:\s*(-?[0-9.]+)/);
    if (silStart) pendingSilenceStart = Math.max(0, parseFloat(silStart[1]));
    const silEnd = line.match(/silence_end:\s*(-?[0-9.]+)/);
    if (silEnd && pendingSilenceStart != null) {
      silenceIntervals.push([pendingSilenceStart, parseFloat(silEnd[1])]);
      pendingSilenceStart = null;
    }
  }

  // Flush a trailing unscored scene frame.
  if (pendingSceneTime != null && !pendingSceneScored) {
    sceneCuts.push({ time: pendingSceneTime, score: fallbackScore });
  }

  return { sceneCuts, blackIntervals, silenceIntervals };
}

// Runs the analysis pass and returns parsed signals. Rejects on ffmpeg failure.
export function detectSignals(
  input: string,
  params: DetectParams
): Promise<Signals> {
  return new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", buildDetectArgs(input, params));
    let stderr = "";
    proc.stderr.on("data", (d: Buffer) => {
      stderr += d.toString();
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve(parseSignals(stderr, params.sceneThreshold));
      else reject(new Error(`ffmpeg analysis exited with code ${code}\n${stderr.slice(-2000)}`));
    });
  });
}
