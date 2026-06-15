"use client";

import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";
import type { ClipEdit, TextOverlay } from "./types";

// Self-hosted single-thread core (see public/ffmpeg). Single-thread avoids the
// SharedArrayBuffer/COOP-COEP requirement, which would otherwise break the
// Firebase Auth sign-in popup.
const CORE_BASE = "/ffmpeg";

let instance: FFmpeg | null = null;
let loadPromise: Promise<FFmpeg> | null = null;

export async function getFFmpeg(): Promise<FFmpeg> {
  if (instance?.loaded) return instance;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const ff = new FFmpeg();
    await ff.load({
      coreURL: await toBlobURL(`${CORE_BASE}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${CORE_BASE}/ffmpeg-core.wasm`, "application/wasm"),
    });
    instance = ff;
    return ff;
  })();

  return loadPromise;
}

// Whether ffmpeg actually needs to re-encode. If nothing changed we can skip
// the (slow) processing entirely and publish the original file.
export function needsProcessing(edit: ClipEdit, duration: number): boolean {
  const trimmed = edit.trimStart > 0.05 || edit.trimEnd < duration - 0.05;
  return trimmed || edit.overlay.text.trim() !== "" || Math.abs(edit.volume - 1) > 0.01;
}

const SIZE_RATIO: Record<TextOverlay["size"], number> = {
  sm: 0.045,
  md: 0.06,
  lg: 0.08,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function longestLineWidth(ctx: CanvasRenderingContext2D, lines: string[]): number {
  return lines.reduce((max, l) => Math.max(max, ctx.measureText(l).width), 0);
}

// Renders the text overlay to a transparent PNG matching the video's real
// resolution, so the burned-in result lines up with the editor preview.
async function renderOverlayPng(
  width: number,
  height: number,
  overlay: TextOverlay
): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo crear el canvas para el texto");

  const fontSize = Math.round(height * SIZE_RATIO[overlay.size]);
  ctx.font = `700 ${fontSize}px Outfit, Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Word-wrap to ~84% of the frame width (matches the preview's max width).
  const maxWidth = width * 0.84;
  const words = overlay.text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);

  const lineHeight = fontSize * 1.25;
  const blockHeight = lines.length * lineHeight;

  // The overlay is freely positioned: x/y are the normalized center of the
  // text block. Clamp so the block stays fully inside the frame, mirroring the
  // drag clamping in the editor preview.
  const halfW = Math.min(maxWidth, longestLineWidth(ctx, lines)) / 2;
  const cx = clamp(overlay.x * width, halfW + width * 0.02, width - halfW - width * 0.02);
  const cy = clamp(overlay.y * height, blockHeight / 2 + height * 0.02, height - blockHeight / 2 - height * 0.02);
  const startY = cy - blockHeight / 2 + lineHeight / 2;

  lines.forEach((text, i) => {
    const y = startY + i * lineHeight;

    if (overlay.bg === "shadow") {
      const padX = fontSize * 0.4;
      const padY = fontSize * 0.18;
      const w = Math.min(maxWidth, ctx.measureText(text).width) + padX * 2;
      const h = lineHeight + padY;
      const r = h * 0.22;
      roundRect(ctx, cx - w / 2, y - h / 2, w, h, r);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fill();
    }

    // Soft drop shadow for legibility regardless of background style.
    ctx.shadowColor = "rgba(0,0,0,0.85)";
    ctx.shadowBlur = fontSize * 0.18;
    ctx.shadowOffsetY = Math.max(1, fontSize * 0.04);
    ctx.fillStyle = overlay.color;
    ctx.fillText(text, cx, y);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  });

  const blob: Blob = await new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob falló"))), "image/png")
  );
  return new Uint8Array(await blob.arrayBuffer());
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export interface ProcessResult {
  blob: Blob;
  durationSec: number;
}

// Applies trim + text overlay + volume to the clip entirely in the browser and
// returns the processed MP4 as a Blob.
export async function processClip(
  file: File,
  edit: ClipEdit,
  dims: { width: number; height: number },
  onProgress?: (ratio: number) => void
): Promise<ProcessResult> {
  const ff = await getFFmpeg();
  const duration = Math.max(0.1, edit.trimEnd - edit.trimStart);
  const hasOverlay = edit.overlay.text.trim() !== "";
  const hasVolume = Math.abs(edit.volume - 1) > 0.01;

  const progressHandler = ({ progress }: { progress: number }) => {
    if (onProgress) onProgress(Math.max(0, Math.min(1, progress)));
  };
  ff.on("progress", progressHandler);

  try {
    await ff.writeFile("input.mp4", await fetchFile(file));
    if (hasOverlay) {
      await ff.writeFile(
        "overlay.png",
        await renderOverlayPng(dims.width, dims.height, edit.overlay)
      );
    }

    // Input seeking (-ss before -i) is fast and frame-accurate enough when
    // re-encoding. -t bounds the output duration.
    const args: string[] = ["-ss", edit.trimStart.toFixed(3), "-i", "input.mp4"];
    if (hasOverlay) args.push("-i", "overlay.png");

    const filters: string[] = [];
    let videoMap = "0:v";
    if (hasOverlay) {
      filters.push("[0:v][1:v]overlay=0:0:format=auto[v]");
      videoMap = "[v]";
    }
    let audioMap = "0:a?";
    if (hasVolume) {
      filters.push(`[0:a]volume=${edit.volume.toFixed(2)}[a]`);
      audioMap = "[a]";
    }
    if (filters.length) args.push("-filter_complex", filters.join(";"));

    args.push(
      "-map",
      videoMap,
      "-map",
      audioMap,
      "-t",
      duration.toFixed(3),
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      "output.mp4"
    );

    await ff.exec(args);

    const data = await ff.readFile("output.mp4");
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    const blob = new Blob([bytes as unknown as BlobPart], { type: "video/mp4" });
    return { blob, durationSec: duration };
  } finally {
    ff.off("progress", progressHandler);
    await ff.deleteFile("input.mp4").catch(() => {});
    if (hasOverlay) await ff.deleteFile("overlay.png").catch(() => {});
    await ff.deleteFile("output.mp4").catch(() => {});
  }
}
