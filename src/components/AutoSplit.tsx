"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { SPLIT_PHASE_LABELS, type SplitJob } from "@/lib/types";
import {
  createSplitJob,
  newJobId,
  startSplit,
  subscribeJob,
  uploadSource,
} from "@/lib/split";
import { Modal } from "./Modal";
import { Dropzone } from "./Dropzone";
import { Scissors, Check, AlertCircle } from "./icons";

interface AutoSplitProps {
  open: boolean;
  onClose: () => void;
  user: User;
}

type Phase = "idle" | "uploading" | "processing" | "done" | "error";

export function AutoSplit({ open, onClose, user }: AutoSplitProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [uploadPct, setUploadPct] = useState(0);
  const [job, setJob] = useState<SplitJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);

  const cleanup = useCallback(() => {
    unsubRef.current?.();
    unsubRef.current = null;
  }, []);

  const reset = useCallback(() => {
    cleanup();
    setPhase("idle");
    setUploadPct(0);
    setJob(null);
    setError(null);
  }, [cleanup]);

  useEffect(() => () => cleanup(), [cleanup]);

  const busy = phase === "uploading" || phase === "processing";

  const close = () => {
    if (busy) return; // don't let the user close mid-job
    reset();
    onClose();
  };

  // Drive the UI from the job document (the source of truth for progress).
  useEffect(() => {
    if (!job) return;
    if (job.status === "done") setPhase("done");
    else if (job.status === "error") {
      setError(job.error || "Error al procesar la compilación.");
      setPhase("error");
    } else if (phase !== "uploading") {
      setPhase("processing");
    }
  }, [job, phase]);

  const onFile = async (file: File) => {
    setError(null);
    setUploadPct(0);
    setPhase("uploading");
    try {
      const jobId = newJobId();
      const { storagePath } = await uploadSource(user.uid, jobId, file, (r) =>
        setUploadPct(Math.round(r * 100))
      );
      await createSplitJob(user.uid, jobId, {
        sourcePath: storagePath,
        sourceName: file.name,
      });
      // Watch progress first, then hold the request open while it processes.
      unsubRef.current = subscribeJob(jobId, setJob);
      setPhase("processing");
      await startSplit(user, jobId);
      // The terminal state arrives via the subscription above.
    } catch (e) {
      // A transport error after the job already finished is harmless.
      setPhase((p) => {
        if (p === "done") return p;
        setError(e instanceof Error ? e.message : "Algo salió mal. Inténtalo de nuevo.");
        return "error";
      });
    }
  };

  const count = job?.detectedCount ?? job?.createdPostIds?.length ?? 0;
  const phaseLabel = job?.phase ? SPLIT_PHASE_LABELS[job.phase] : "Procesando…";

  const footer =
    phase === "done" || phase === "error" ? (
      <>
        {phase === "error" && (
          <button type="button" className="btn btn--ghost" onClick={reset}>
            Probar con otro video
          </button>
        )}
        <div className="grow" />
        <button type="button" className="btn btn--primary" onClick={close}>
          {phase === "done" ? "Ver borradores" : "Cerrar"}
        </button>
      </>
    ) : undefined;

  return (
    <Modal
      open={open}
      onClose={close}
      title="Auto-cortar compilación"
      width={620}
      closeOnBackdrop={!busy}
      footer={footer}
    >
      {phase === "idle" && (
        <div className="stack" style={{ gap: "1rem" }}>
          <p className="muted" style={{ fontSize: "0.9rem", lineHeight: 1.5 }}>
            Sube un video largo (una compilación de varios clips, p. ej. “mejores
            momentos”). Lo analizamos en el servidor, detectamos dónde empieza y
            termina cada clip, y creamos un <strong>borrador por clip</strong> que
            podrás editar y publicar.
          </p>
          <Dropzone onFile={onFile} />
        </div>
      )}

      {phase === "uploading" && (
        <div className="stack" style={{ alignItems: "center", padding: "1.5rem 0" }}>
          <div className="spinner" style={{ inlineSize: 28, blockSize: 28 }} />
          <strong>Subiendo compilación…</strong>
          <div className="progress" style={{ maxWidth: 360 }}>
            <div className="progress__fill" style={{ inlineSize: `${uploadPct}%` }} />
          </div>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            {uploadPct}% · No cierres esta ventana.
          </span>
        </div>
      )}

      {phase === "processing" && (
        <div className="stack" style={{ alignItems: "center", padding: "1.5rem 0" }}>
          <div className="spinner" style={{ inlineSize: 28, blockSize: 28 }} />
          <strong>{phaseLabel}</strong>
          <div className="progress" style={{ maxWidth: 360 }}>
            <div className="progress__fill" style={{ inlineSize: `${job?.progress ?? 0}%` }} />
          </div>
          {count > 0 && (
            <span className="muted" style={{ fontSize: "0.82rem" }}>
              {count} clip{count === 1 ? "" : "s"} detectado{count === 1 ? "" : "s"}
            </span>
          )}
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            Esto puede tardar varios minutos. No cierres esta ventana.
          </span>
        </div>
      )}

      {phase === "done" && (
        <div className="stack" style={{ alignItems: "center", padding: "1.5rem 0", gap: "0.6rem" }}>
          <span
            aria-hidden="true"
            style={{
              display: "grid",
              placeItems: "center",
              inlineSize: 48,
              blockSize: 48,
              borderRadius: "999px",
              color: "var(--green)",
              background: "color-mix(in oklab, var(--green) 16%, transparent)",
            }}
          >
            <Check size={26} />
          </span>
          <strong>
            {count} borrador{count === 1 ? "" : "es"} creado{count === 1 ? "" : "s"}
          </strong>
          <span className="muted" style={{ fontSize: "0.85rem", textAlign: "center" }}>
            Ya aparecen en “Publicaciones”. Abre cada uno para editarlo y publicarlo.
          </span>
        </div>
      )}

      {phase === "error" && (
        <div className="stack" style={{ gap: "1rem", padding: "0.5rem 0" }}>
          <div className="alert alert--error row" style={{ gap: "0.5rem", alignItems: "flex-start" }}>
            <AlertCircle size={18} />
            <span>{error || "No se pudo procesar la compilación."}</span>
          </div>
        </div>
      )}
    </Modal>
  );
}

// Re-exported so the dashboard can label its launch button consistently.
export { Scissors as AutoSplitIcon };
