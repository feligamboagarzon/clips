"use client";

import React, { useCallback, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  defaultEdit,
  PUBLISHABLE_NETWORKS,
  type ClipEdit,
  type NetworkId,
  type PostContent,
  type PostDoc,
} from "@/lib/types";
import { needsProcessing, processClip } from "@/lib/ffmpeg";
import { newPostId, publishNow, savePost, uploadClip } from "@/lib/posts";
import { Modal } from "./Modal";
import { Stepper } from "./Stepper";
import { Dropzone } from "./Dropzone";
import { ClipEditor } from "./ClipEditor";
import { PostComposer } from "./PostComposer";
import { PublishStep, type PublishMode, nowLocalPlus } from "./PublishStep";
import { ChevronLeft, ChevronRight, Bolt, Clock } from "./icons";

const STEPS = ["Subir", "Editar", "Post", "Publicar"];

interface StudioProps {
  open: boolean;
  onClose: () => void;
  user: User;
  connections: Record<NetworkId, boolean>;
}

interface LoadedClip {
  file: File;
  url: string;
  duration: number;
  width: number;
  height: number;
}

function loadVideoMeta(file: File): Promise<LoadedClip> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.src = url;
    v.onloadedmetadata = () =>
      resolve({
        file,
        url,
        duration: v.duration || 0,
        width: v.videoWidth || 720,
        height: v.videoHeight || 1280,
      });
    v.onerror = () => resolve({ file, url, duration: 0, width: 720, height: 1280 });
  });
}

export function Studio({ open, onClose, user, connections }: StudioProps) {
  const [step, setStep] = useState(0);
  const [clip, setClip] = useState<LoadedClip | null>(null);
  const [edit, setEdit] = useState<ClipEdit>(defaultEdit(0));
  const [content, setContent] = useState<PostContent>({ title: "", description: "", hashtags: [] });
  const [targets, setTargets] = useState<Record<NetworkId, boolean>>({
    youtube: false,
    instagram: false,
    facebook: false,
    tiktok: false,
  });
  const [youtubePrivacy, setYoutubePrivacy] = useState<PostDoc["options"]["youtubePrivacy"]>("public");
  const [mode, setMode] = useState<PublishMode>("now");
  const [scheduledLocal, setScheduledLocal] = useState(nowLocalPlus(30));

  const [busy, setBusy] = useState<{ label: string; progress: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const clipRef = useRef<LoadedClip | null>(null);

  const reset = useCallback(() => {
    if (clipRef.current?.url) URL.revokeObjectURL(clipRef.current.url);
    clipRef.current = null;
    setStep(0);
    setClip(null);
    setEdit(defaultEdit(0));
    setContent({ title: "", description: "", hashtags: [] });
    setTargets({ youtube: false, instagram: false, facebook: false, tiktok: false });
    setYoutubePrivacy("public");
    setMode("now");
    setScheduledLocal(nowLocalPlus(30));
    setBusy(null);
    setError(null);
  }, []);

  const close = useCallback(() => {
    if (busy) return;
    reset();
    onClose();
  }, [busy, reset, onClose]);

  const onFile = async (file: File) => {
    const loaded = await loadVideoMeta(file);
    if (clipRef.current?.url) URL.revokeObjectURL(clipRef.current.url);
    clipRef.current = loaded;
    setClip(loaded);
    setEdit(defaultEdit(loaded.duration));
    setContent((c) => (c.title ? c : { ...c, title: file.name.replace(/\.[^/.]+$/, "") }));
    setStep(1);
  };

  const activeTargets = PUBLISHABLE_NETWORKS.filter((n) => targets[n] && connections[n]);

  const canPublish =
    activeTargets.length > 0 && (mode === "now" || !!scheduledLocal);

  const finalize = async () => {
    if (!clip || !canPublish) return;
    setError(null);
    // The "is it in the future" check happens here (not during render) to keep
    // render pure; a stale datetime just surfaces a friendly error.
    if (mode === "schedule" && new Date(scheduledLocal).getTime() <= Date.now() + 60_000) {
      setError("Elige una fecha y hora al menos un minuto en el futuro.");
      return;
    }
    try {
      // 1. Process the clip in the browser (or reuse the original if untouched).
      let blob: Blob = clip.file;
      let durationSec = clip.duration;
      if (needsProcessing(edit, clip.duration)) {
        setBusy({ label: "Procesando video…", progress: 0 });
        const result = await processClip(
          clip.file,
          edit,
          { width: clip.width, height: clip.height },
          (r) => setBusy({ label: "Procesando video…", progress: Math.round(r * 100) })
        );
        blob = result.blob;
        durationSec = result.durationSec;
      }

      // 2. Upload to Storage.
      setBusy({ label: "Subiendo clip…", progress: 0 });
      const postId = newPostId();
      const { storagePath, downloadURL } = await uploadClip(user.uid, postId, blob, (r) =>
        setBusy({ label: "Subiendo clip…", progress: Math.round(r * 100) })
      );

      // 3. Save the post document.
      setBusy({ label: mode === "now" ? "Guardando…" : "Programando…", progress: 100 });
      const scheduledAt = mode === "schedule" ? new Date(scheduledLocal).getTime() : null;
      await savePost({
        uid: user.uid,
        id: postId,
        clip: {
          storagePath,
          downloadURL,
          durationSec,
          width: clip.width,
          height: clip.height,
          sizeBytes: blob.size,
          fileName: clip.file.name,
        },
        edit,
        content,
        targets,
        youtubePrivacy,
        scheduledAt,
      });

      // 4. Hand the post to PostPeer. The function uploads the clip to PostPeer
      //    and either publishes immediately or schedules it (based on
      //    scheduledAt), writing per-network results back to the doc.
      setBusy({ label: mode === "now" ? "Publicando…" : "Programando en PostPeer…", progress: 100 });
      await publishNow(user, postId);

      reset();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo salió mal. Inténtalo de nuevo.");
      setBusy(null);
    }
  };

  const goNext = () => setStep((s) => Math.min(STEPS.length - 1, s + 1));
  const goBack = () => setStep((s) => Math.max(0, s - 1));

  const footer = (
    <>
      {step > 0 && (
        <button type="button" className="btn btn--ghost" onClick={goBack} disabled={!!busy}>
          <ChevronLeft size={16} /> Atrás
        </button>
      )}
      <div className="grow" />
      {step > 0 && step < STEPS.length - 1 && (
        <button type="button" className="btn btn--primary" onClick={goNext} disabled={!clip}>
          Continuar <ChevronRight size={16} />
        </button>
      )}
      {step === STEPS.length - 1 && (
        <button type="button" className="btn btn--primary" onClick={finalize} disabled={!canPublish || !!busy}>
          {mode === "now" ? <Bolt size={16} /> : <Clock size={16} />}
          {mode === "now" ? "Publicar ahora" : "Programar"}
        </button>
      )}
    </>
  );

  return (
    <Modal
      open={open}
      onClose={close}
      title="Nueva publicación"
      width={760}
      closeOnBackdrop={!busy}
      footer={step === 0 ? undefined : footer}
    >
      <Stepper steps={STEPS} current={step} />

      {error && (
        <div className="alert alert--error" style={{ marginBottom: "1rem" }}>
          {error}
        </div>
      )}

      {busy ? (
        <div className="stack" style={{ alignItems: "center", padding: "2rem 0" }}>
          <div className="spinner" style={{ inlineSize: 28, blockSize: 28 }} />
          <strong>{busy.label}</strong>
          <div className="progress" style={{ maxWidth: 320 }}>
            <div className="progress__fill" style={{ inlineSize: `${busy.progress}%` }} />
          </div>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            No cierres esta ventana.
          </span>
        </div>
      ) : (
        <>
          {step === 0 && <Dropzone onFile={onFile} />}
          {step === 1 && clip && (
            <ClipEditor url={clip.url} duration={clip.duration} edit={edit} onChange={setEdit} />
          )}
          {step === 2 && (
            <PostComposer
              content={content}
              onContentChange={setContent}
              targets={targets}
              onTargetsChange={setTargets}
              connections={connections}
              youtubePrivacy={youtubePrivacy}
              onPrivacyChange={setYoutubePrivacy}
            />
          )}
          {step === 3 && (
            <PublishStep
              mode={mode}
              onModeChange={setMode}
              scheduledLocal={scheduledLocal}
              onScheduledChange={setScheduledLocal}
              activeTargets={activeTargets}
            />
          )}
        </>
      )}
    </Modal>
  );
}
