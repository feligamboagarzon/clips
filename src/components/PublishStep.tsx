"use client";

import React from "react";
import { NETWORK_LABELS, type NetworkId } from "@/lib/types";
import { Bolt, Clock } from "./icons";

export type PublishMode = "now" | "schedule";

interface PublishStepProps {
  mode: PublishMode;
  onModeChange: (m: PublishMode) => void;
  scheduledLocal: string; // datetime-local string
  onScheduledChange: (v: string) => void;
  activeTargets: NetworkId[];
}

// Local datetime string (YYYY-MM-DDTHH:mm) for the min attribute, ~2 min ahead.
export function nowLocalPlus(minutes: number): string {
  const d = new Date(Date.now() + minutes * 60_000);
  d.setSeconds(0, 0);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function PublishStep({ mode, onModeChange, scheduledLocal, onScheduledChange, activeTargets }: PublishStepProps) {
  return (
    <div className="stack">
      <div className="target-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <button
          type="button"
          className={`target ${mode === "now" ? "" : ""}`}
          style={mode === "now" ? { borderColor: "var(--accent)", background: "color-mix(in oklab, var(--accent) 10%, transparent)" } : undefined}
          onClick={() => onModeChange("now")}
          aria-pressed={mode === "now"}
        >
          <span className="network__icon" style={{ inlineSize: 30, blockSize: 30, color: "var(--accent)" }}>
            <Bolt size={16} />
          </span>
          <span>
            <span className="target__name">Publicar ahora</span>
            <br />
            <span className="target__hint">Sube de inmediato</span>
          </span>
        </button>

        <button
          type="button"
          className="target"
          style={mode === "schedule" ? { borderColor: "var(--accent)", background: "color-mix(in oklab, var(--accent) 10%, transparent)" } : undefined}
          onClick={() => onModeChange("schedule")}
          aria-pressed={mode === "schedule"}
        >
          <span className="network__icon" style={{ inlineSize: 30, blockSize: 30, color: "var(--cyan)" }}>
            <Clock size={16} />
          </span>
          <span>
            <span className="target__name">Programar</span>
            <br />
            <span className="target__hint">Elige fecha y hora</span>
          </span>
        </button>
      </div>

      {mode === "schedule" && (
        <div className="field">
          <label className="label" htmlFor="schedule-at">Fecha y hora</label>
          <input
            id="schedule-at"
            className="input"
            type="datetime-local"
            min={nowLocalPlus(2)}
            value={scheduledLocal}
            onChange={(e) => onScheduledChange(e.target.value)}
          />
        </div>
      )}

      <div className="alert">
        {activeTargets.length === 0 ? (
          <span>Selecciona al menos una red en el paso anterior.</span>
        ) : (
          <span>
            Se publicará en <strong>{activeTargets.map((t) => NETWORK_LABELS[t]).join(", ")}</strong>
            {mode === "schedule" ? " en la fecha programada." : " ahora mismo."}
          </span>
        )}
      </div>
    </div>
  );
}
