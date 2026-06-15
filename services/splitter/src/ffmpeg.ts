// Thin wrappers around the native ffmpeg / ffprobe binaries (installed in the
// container) for cutting a single segment and probing a file's metadata.

import { spawn } from "child_process";

export interface Probe {
  durationSec: number;
  width: number;
  height: number;
}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args);
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
    proc.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`${cmd} exited with code ${code}\n${stderr.slice(-2000)}`));
    });
  });
}

// Probe duration + dimensions via ffprobe (JSON output).
export async function probe(input: string): Promise<Probe> {
  const out = await run("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height",
    "-show_entries",
    "format=duration",
    "-of",
    "json",
    input,
  ]);
  const data = JSON.parse(out);
  const stream = data.streams?.[0] ?? {};
  return {
    durationSec: parseFloat(data.format?.duration) || 0,
    width: Number(stream.width) || 0,
    height: Number(stream.height) || 0,
  };
}

// Cuts [start, end] out of `input` into `output`.
//   reencode=false (default) → stream copy: near-instant, keyframe-aligned start.
//   reencode=true            → libx264/aac re-encode for frame-accurate cuts
//                              (mirrors the browser processClip settings).
export function cut(
  input: string,
  start: number,
  end: number,
  output: string,
  reencode = false
): Promise<void> {
  const duration = Math.max(0.1, end - start);
  const args = ["-hide_banner", "-nostats", "-y", "-ss", start.toFixed(3), "-i", input, "-t", duration.toFixed(3)];

  if (reencode) {
    args.push(
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k"
    );
  } else {
    args.push("-c", "copy", "-avoid_negative_ts", "make_zero");
  }
  args.push("-movflags", "+faststart", output);

  return run("ffmpeg", args).then(() => undefined);
}
