"use client";

import React, { useState } from "react";
import {
  buildCaption,
  NETWORK_LABELS,
  PUBLISHABLE_NETWORKS,
  type NetworkId,
  type PostContent,
  type PostDoc,
} from "@/lib/types";
import { NETWORK_ICON, Close } from "./icons";

interface PostComposerProps {
  content: PostContent;
  onContentChange: (c: PostContent) => void;
  targets: Record<NetworkId, boolean>;
  onTargetsChange: (t: Record<NetworkId, boolean>) => void;
  connections: Record<NetworkId, boolean>;
  youtubePrivacy: PostDoc["options"]["youtubePrivacy"];
  onPrivacyChange: (p: PostDoc["options"]["youtubePrivacy"]) => void;
}

function normalizeTag(raw: string): string {
  return raw.replace(/[#\s,]+/g, "").slice(0, 40);
}

export function PostComposer({
  content,
  onContentChange,
  targets,
  onTargetsChange,
  connections,
  youtubePrivacy,
  onPrivacyChange,
}: PostComposerProps) {
  const [tagDraft, setTagDraft] = useState("");

  const addTag = (raw: string) => {
    const tag = normalizeTag(raw);
    if (tag && !content.hashtags.includes(tag)) {
      onContentChange({ ...content, hashtags: [...content.hashtags, tag] });
    }
    setTagDraft("");
  };

  const removeTag = (tag: string) =>
    onContentChange({ ...content, hashtags: content.hashtags.filter((t) => t !== tag) });

  const onTagKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === "," || e.key === " ") {
      e.preventDefault();
      addTag(tagDraft);
    } else if (e.key === "Backspace" && tagDraft === "" && content.hashtags.length) {
      removeTag(content.hashtags[content.hashtags.length - 1]);
    }
  };

  const caption = buildCaption(content);

  return (
    <div className="stack">
      <div className="field">
        <label className="label" htmlFor="post-title">Título</label>
        <input
          id="post-title"
          className="input"
          type="text"
          placeholder="Un título que enganche…"
          maxLength={100}
          value={content.title}
          onChange={(e) => onContentChange({ ...content, title: e.target.value })}
        />
        <span className="char-count mono">{content.title.length}/100</span>
      </div>

      <div className="field">
        <label className="label" htmlFor="post-desc">Descripción</label>
        <textarea
          id="post-desc"
          className="textarea"
          placeholder="Cuenta de qué trata tu clip…"
          maxLength={2000}
          value={content.description}
          onChange={(e) => onContentChange({ ...content, description: e.target.value })}
        />
        <span className="char-count mono">{content.description.length}/2000</span>
      </div>

      <div className="field">
        <span className="label">Hashtags</span>
        <div className="chips">
          {content.hashtags.map((tag) => (
            <span key={tag} className="chip">
              #{tag}
              <button type="button" onClick={() => removeTag(tag)} aria-label={`Quitar ${tag}`}>
                <Close size={11} />
              </button>
            </span>
          ))}
          <input
            value={tagDraft}
            placeholder={content.hashtags.length ? "" : "viral, fyp, clip…"}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={onTagKey}
            onBlur={() => tagDraft && addTag(tagDraft)}
            aria-label="Añadir hashtag"
          />
        </div>
        <span className="muted" style={{ fontSize: "0.74rem" }}>Pulsa Enter, espacio o coma para añadir.</span>
      </div>

      <div className="field">
        <span className="label">Publicar en</span>
        <div className="target-grid">
          {PUBLISHABLE_NETWORKS.map((net) => {
            const Icon = NETWORK_ICON[net];
            const connected = connections[net];
            return (
              <label key={net} className="target">
                <input
                  type="checkbox"
                  checked={!!targets[net] && connected}
                  disabled={!connected}
                  onChange={(e) => onTargetsChange({ ...targets, [net]: e.target.checked })}
                />
                <span className="network__icon" style={{ inlineSize: 28, blockSize: 28 }}>
                  <Icon size={16} />
                </span>
                <span>
                  <span className="target__name">{NETWORK_LABELS[net]}</span>
                  <br />
                  <span className="target__hint">{connected ? "Conectado" : "Conecta primero"}</span>
                </span>
              </label>
            );
          })}
        </div>
      </div>

      {targets.youtube && connections.youtube && (
        <div className="field">
          <label className="label" htmlFor="yt-privacy">Privacidad en YouTube</label>
          <select
            id="yt-privacy"
            className="select"
            value={youtubePrivacy}
            onChange={(e) => onPrivacyChange(e.target.value as PostDoc["options"]["youtubePrivacy"])}
          >
            <option value="public">Público</option>
            <option value="unlisted">Oculto (con enlace)</option>
            <option value="private">Privado</option>
          </select>
        </div>
      )}

      <div className="field">
        <span className="label">Vista previa del texto</span>
        <div className="caption-preview">{caption || "El texto de tu publicación aparecerá aquí…"}</div>
      </div>
    </div>
  );
}
