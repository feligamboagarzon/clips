"use client";

import React, { useEffect, useRef, useState } from "react";
import type { ClipEdit, TextOverlay } from "@/lib/types";
import { Play, Pause } from "./icons";

interface ClipEditorProps {
  url: string;
  duration: number;
  edit: ClipEdit;
  onChange: (edit: ClipEdit) => void;
}

const COLORS = ["#ffffff", "#facc15", "#22d3ee", "#4ade80", "#f472b6", "#a78bfa"];

function fmt(t: number): string {
  if (!isFinite(t)) return "0:00";
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function ClipEditor({ url, duration, edit, onChange }: ClipEditorProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const phoneRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dragging, setDragging] = useState(false);

  const patch = (p: Partial<ClipEdit>) => onChange({ ...edit, ...p });
  const patchOverlay = (p: Partial<TextOverlay>) => onChange({ ...edit, overlay: { ...edit.overlay, ...p } });

  // Free-drag the text overlay anywhere within the frame. Pointer capture keeps
  // the drag alive even when the cursor leaves the small text box.
  const onOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const rect = phoneRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const clamp = (v: number) => Math.max(0.06, Math.min(0.94, v));
    patchOverlay({ x: clamp(x), y: clamp(y) });
  };
  const onOverlayPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    setDragging(false);
  };

  useEffect(() => {
    const v = videoRef.current;
    if (v) v.volume = Math.min(1, edit.volume);
  }, [edit.volume]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (playing) {
      v.pause();
    } else {
      if (v.currentTime < edit.trimStart || v.currentTime >= edit.trimEnd) v.currentTime = edit.trimStart;
      v.play().catch(() => {});
    }
  };

  const onTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    setTime(v.currentTime);
    if (v.currentTime >= edit.trimEnd) {
      v.currentTime = edit.trimStart;
      if (playing) v.play().catch(() => {});
    }
  };

  const scrub = (value: number) => {
    const v = videoRef.current;
    if (v) {
      v.currentTime = value;
      setTime(value);
    }
  };

  const ov = edit.overlay;
  const hasText = ov.text.trim() !== "";

  return (
    <div className="editor">
      {/* Preview */}
      <div>
        <div className="phone" ref={phoneRef}>
          <video
            ref={videoRef}
            src={url}
            className="phone__video"
            playsInline
            onTimeUpdate={onTimeUpdate}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          />
          {hasText && (
            <div
              className={`overlay-text overlay-text--${ov.size} ${
                ov.bg === "shadow" ? "overlay-text--shadow" : "overlay-text--plain"
              } ${dragging ? "overlay-text--dragging" : ""}`}
              style={{ color: ov.color, left: `${ov.x * 100}%`, top: `${ov.y * 100}%` }}
              onPointerDown={onOverlayPointerDown}
              onPointerMove={onOverlayPointerMove}
              onPointerUp={onOverlayPointerUp}
              onPointerCancel={onOverlayPointerUp}
              role="button"
              tabIndex={0}
              aria-label="Arrastra para mover el texto"
            >
              <span>{ov.text}</span>
            </div>
          )}
        </div>

        <div className="player-bar">
          <button type="button" className="play-btn" onClick={togglePlay} aria-label={playing ? "Pausar" : "Reproducir"}>
            {playing ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <input
            className="range"
            type="range"
            min={0}
            max={duration || 0}
            step={0.05}
            value={time}
            onChange={(e) => scrub(parseFloat(e.target.value))}
            aria-label="Línea de tiempo"
          />
          <span className="mono muted" style={{ fontSize: "0.78rem", minWidth: "3.2ch" }}>
            {fmt(time)}
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="editor__controls">
        {/* Trim */}
        <div className="field">
          <span className="label">Recortar</span>
          <div className="input-row">
            <label className="row" style={{ gap: "0.4rem" }}>
              <span className="muted" style={{ fontSize: "0.78rem" }}>Inicio</span>
              <input
                className="input"
                type="number"
                min={0}
                max={Math.max(0, edit.trimEnd - 0.1)}
                step={0.1}
                value={Number(edit.trimStart.toFixed(1))}
                onChange={(e) => patch({ trimStart: Math.max(0, Math.min(parseFloat(e.target.value) || 0, edit.trimEnd - 0.1)) })}
              />
            </label>
            <label className="row" style={{ gap: "0.4rem" }}>
              <span className="muted" style={{ fontSize: "0.78rem" }}>Fin</span>
              <input
                className="input"
                type="number"
                min={edit.trimStart + 0.1}
                max={duration}
                step={0.1}
                value={Number(edit.trimEnd.toFixed(1))}
                onChange={(e) => patch({ trimEnd: Math.min(duration, Math.max(parseFloat(e.target.value) || duration, edit.trimStart + 0.1)) })}
              />
            </label>
          </div>
          <div className="input-row">
            <button type="button" className="btn btn--sm" onClick={() => patch({ trimStart: Math.min(Number(time.toFixed(1)), edit.trimEnd - 0.1) })}>
              Fijar inicio aquí
            </button>
            <button type="button" className="btn btn--sm" onClick={() => patch({ trimEnd: Math.max(Number(time.toFixed(1)), edit.trimStart + 0.1) })}>
              Fijar fin aquí
            </button>
          </div>
          <span className="muted" style={{ fontSize: "0.76rem" }}>
            Duración final: <span className="mono">{(edit.trimEnd - edit.trimStart).toFixed(1)}s</span> de {duration.toFixed(1)}s
          </span>
        </div>

        {/* Text */}
        <div className="field">
          <span className="label">Texto sobre el video</span>
          <input
            className="input"
            type="text"
            placeholder="Escribe un texto (opcional)…"
            maxLength={120}
            value={ov.text}
            onChange={(e) => patchOverlay({ text: e.target.value })}
          />
          {hasText && (
            <span className="muted" style={{ fontSize: "0.74rem" }}>
              Arrastra el texto en la vista previa para colocarlo donde quieras.
            </span>
          )}
        </div>

        {hasText && (
          <>
            <div className="input-row">
              <div className="field">
                <span className="label">Tamaño</span>
                <div className="segmented">
                  {(["sm", "md", "lg"] as const).map((sz) => (
                    <button key={sz} type="button" aria-pressed={ov.size === sz} onClick={() => patchOverlay({ size: sz })}>
                      {sz === "sm" ? "S" : sz === "md" ? "M" : "L"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <span className="label">Centrar</span>
                <div className="segmented">
                  <button type="button" onClick={() => patchOverlay({ x: 0.5 })}>Horizontal</button>
                  <button type="button" onClick={() => patchOverlay({ x: 0.5, y: 0.5 })}>Todo</button>
                </div>
              </div>
            </div>

            <div className="input-row" style={{ alignItems: "flex-start" }}>
              <div className="field">
                <span className="label">Color</span>
                <div className="swatches">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="swatch"
                      aria-pressed={ov.color === c}
                      aria-label={`Color ${c}`}
                      style={{ background: c }}
                      onClick={() => patchOverlay({ color: c })}
                    />
                  ))}
                </div>
              </div>
              <div className="field">
                <span className="label">Fondo</span>
                <div className="segmented">
                  <button type="button" aria-pressed={ov.bg === "shadow"} onClick={() => patchOverlay({ bg: "shadow" })}>
                    Caja
                  </button>
                  <button type="button" aria-pressed={ov.bg === "none"} onClick={() => patchOverlay({ bg: "none" })}>
                    Solo sombra
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Volume */}
        <div className="field">
          <span className="label between">
            <span>Volumen</span>
            <span className="mono muted">{Math.round(edit.volume * 100)}%</span>
          </span>
          <input
            className="range"
            type="range"
            min={0}
            max={2}
            step={0.05}
            value={edit.volume}
            onChange={(e) => patch({ volume: parseFloat(e.target.value) })}
            aria-label="Volumen"
          />
        </div>
      </div>
    </div>
  );
}
