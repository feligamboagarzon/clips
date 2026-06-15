"use client";

import React from "react";
import {
  NETWORK_LABELS,
  PUBLISHABLE_NETWORKS,
  STATUS_LABELS,
  type PostDoc,
} from "@/lib/types";
import { NETWORK_ICON, Trash, Refresh, ExternalLink, AlertCircle, Check, Clock } from "./icons";

interface PostListProps {
  posts: PostDoc[];
  onDelete: (post: PostDoc) => void;
  onRetry: (post: PostDoc) => void;
}

function when(ms: number): string {
  return new Date(ms).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function PostList({ posts, onDelete, onRetry }: PostListProps) {
  if (posts.length === 0) {
    return (
      <div className="empty">
        <strong>Aún no tienes publicaciones</strong>
        <span className="muted" style={{ fontSize: "0.88rem" }}>Crea tu primera publicación con el botón de arriba.</span>
      </div>
    );
  }

  return (
    <div className="posts">
      {posts.map((post) => {
        const enabled = PUBLISHABLE_NETWORKS.filter((n) => post.targets?.[n]);
        const canRetry = post.status === "error" || post.status === "partial";
        return (
          <article key={post.id} className="post-card">
            <div className="post-thumb">
              {post.clip?.downloadURL && (
                <video src={`${post.clip.downloadURL}#t=0.1`} muted preload="metadata" playsInline />
              )}
            </div>

            <div className="post-body">
              <div className="post-title">{post.content?.title || post.clip?.fileName || "Sin título"}</div>
              <div className="post-meta">
                <span className={`badge badge--${post.status}`}>
                  {post.status === "published" && <Check size={12} />}
                  {post.status === "scheduled" && <Clock size={12} />}
                  {(post.status === "error" || post.status === "partial") && <AlertCircle size={12} />}
                  {STATUS_LABELS[post.status]}
                </span>

                {post.status === "scheduled" && post.scheduledAt && (
                  <span className="muted">{when(post.scheduledAt)}</span>
                )}

                {enabled.map((n) => {
                  const Icon = NETWORK_ICON[n];
                  const result = post.results?.[n];
                  return (
                    <span key={n} className="net-tag" title={NETWORK_LABELS[n]}>
                      <Icon size={13} />
                      {result?.ok && result.url ? (
                        <a href={result.url} target="_blank" rel="noreferrer" className="row" style={{ gap: "0.15rem", color: "var(--green)" }}>
                          <ExternalLink size={11} />
                        </a>
                      ) : result?.error ? (
                        <AlertCircle size={11} color="var(--red)" />
                      ) : null}
                    </span>
                  );
                })}
              </div>

              {(post.status === "error" || post.status === "partial") &&
                enabled
                  .map((n) => ({ n, err: post.results?.[n]?.error }))
                  .filter((x) => x.err)
                  .map((x) => (
                    <p key={x.n} style={{ color: "var(--red)", fontSize: "0.74rem", marginTop: "0.3rem" }}>
                      {NETWORK_LABELS[x.n]}: {x.err}
                    </p>
                  ))}

              {post.status === "error" && post.error &&
                !enabled.some((n) => post.results?.[n]?.error) && (
                  <p style={{ color: "var(--red)", fontSize: "0.74rem", marginTop: "0.3rem" }}>{post.error}</p>
                )}
            </div>

            <div className="post-actions">
              {canRetry && (
                <button type="button" className="icon-btn" title="Reintentar" onClick={() => onRetry(post)}>
                  <Refresh size={15} />
                </button>
              )}
              {post.status !== "publishing" && (
                <button type="button" className="icon-btn icon-btn--danger" title="Eliminar" onClick={() => onDelete(post)}>
                  <Trash size={15} />
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
