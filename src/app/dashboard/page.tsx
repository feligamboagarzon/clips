"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { useRouter, useSearchParams } from "next/navigation";
import { auth } from "@/lib/firebase";
import { deletePost, publishNow, requeueNow, subscribePosts } from "@/lib/posts";
import {
  disconnectIntegration,
  fetchIntegrations,
  startConnect,
  type PostPeerIntegration,
} from "@/lib/postpeer";
import { PUBLISHABLE_NETWORKS, type NetworkId, type PostDoc } from "@/lib/types";
import { ConnectionsPanel, type NetworkState } from "@/components/ConnectionsPanel";
import { PostList } from "@/components/PostList";
import { Studio } from "@/components/Studio";
import { AutoSplit } from "@/components/AutoSplit";
import { Logo, Plus, LogOut, Scissors } from "@/components/icons";

function DashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const [integrations, setIntegrations] = useState<PostPeerIntegration[]>([]);
  const [connecting, setConnecting] = useState<NetworkId | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const [posts, setPosts] = useState<PostDoc[]>([]);
  const [studioOpen, setStudioOpen] = useState(false);
  const [autoSplitOpen, setAutoSplitOpen] = useState(false);

  // Auth guard.
  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      if (!u) router.push("/");
      else setUser(u);
      setLoading(false);
    });
  }, [router]);

  // Load connected accounts from PostPeer (proxied via Cloud Functions).
  const refreshIntegrations = useCallback(async (u: User) => {
    try {
      setIntegrations(await fetchIntegrations(u));
    } catch (e) {
      console.error("Failed to load PostPeer integrations", e);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    refreshIntegrations(user);
    // Re-check when the tab regains focus (e.g. returning from the OAuth tab).
    const onFocus = () => refreshIntegrations(user);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [user, refreshIntegrations]);

  // Posts subscription.
  useEffect(() => {
    if (!user) return;
    return subscribePosts(user.uid, setPosts);
  }, [user]);

  // Connection-return banner (PostPeer bounces back with ?connected=...).
  useEffect(() => {
    const c = searchParams.get("connected");
    if (c === "1") setNotice({ kind: "success", text: "Cuenta conectada correctamente." });
    else if (c === "0") setNotice({ kind: "error", text: "No se pudo conectar la cuenta. Inténtalo de nuevo." });
    if (c) router.replace("/dashboard");
  }, [searchParams, router]);

  // Map PostPeer integrations to the per-network connection flags + labels.
  const connections: Record<NetworkId, boolean> = {
    youtube: false,
    instagram: false,
    facebook: false,
    tiktok: false,
  };
  const subtitles: Partial<Record<NetworkId, string | null>> = {};
  for (const it of integrations) {
    connections[it.platform] = true;
    subtitles[it.platform] = it.displayName || (it.username ? `@${it.username}` : null);
  }

  const handleConnect = async (id: NetworkId) => {
    if (!user) return;
    setConnecting(id);
    try {
      await startConnect(user, id); // navigates away
    } catch {
      setConnecting(null);
      setNotice({ kind: "error", text: "No se pudo iniciar la conexión." });
    }
  };

  const handleDisconnect = async (id: NetworkId) => {
    if (!user) return;
    const it = integrations.find((i) => i.platform === id);
    if (!it) return;
    try {
      await disconnectIntegration(user, it.id);
      await refreshIntegrations(user);
    } catch (e) {
      setNotice({ kind: "error", text: e instanceof Error ? e.message : "No se pudo desconectar." });
    }
  };

  const handleDelete = async (post: PostDoc) => {
    if (!confirm("¿Eliminar esta publicación?")) return;
    await deletePost(post).catch(() => setNotice({ kind: "error", text: "No se pudo eliminar." }));
  };

  const handleRetry = async (post: PostDoc) => {
    if (!user) return;
    try {
      await requeueNow(post.id);
      await publishNow(user, post.id);
    } catch (e) {
      setNotice({ kind: "error", text: e instanceof Error ? e.message : "No se pudo reintentar." });
    }
  };

  if (loading) {
    return (
      <div className="center-screen">
        <div className="spinner" /> Cargando…
      </div>
    );
  }
  if (!user) return null;

  const networks: NetworkState[] = PUBLISHABLE_NETWORKS.map((id) => ({
    id,
    connected: connections[id],
    connecting: connecting === id,
    subtitle: subtitles[id] ?? null,
  }));

  const initial = (user.displayName || user.email || "U").charAt(0).toUpperCase();

  return (
    <div className="container" style={{ paddingBottom: "4rem" }}>
      <header className="topnav">
        <span className="brand">
          <span className="brand__mark"><Logo size={18} /></span>
          Clipload
        </span>
        <div className="row" style={{ gap: "0.6rem" }}>
          <span className="user-chip">
            <span className="user-chip__name">{user.displayName || user.email}</span>
            {user.photoURL ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="avatar" src={user.photoURL} alt="" referrerPolicy="no-referrer" />
            ) : (
              <span className="avatar">{initial}</span>
            )}
          </span>
          <button className="icon-btn" title="Cerrar sesión" onClick={() => signOut(auth).then(() => router.push("/"))}>
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {notice && (
        <div className={`alert alert--${notice.kind}`} style={{ marginBottom: "1.25rem" }} onClick={() => setNotice(null)}>
          {notice.text}
        </div>
      )}

      <div className="stack">
        <section className="card">
          <div className="section-head">
            <h2 className="section-title">Mis canales</h2>
          </div>
          <ConnectionsPanel networks={networks} onConnect={handleConnect} onDisconnect={handleDisconnect} />
        </section>

        <section className="card">
          <div className="section-head">
            <h2 className="section-title">Publicaciones</h2>
            <div className="row" style={{ gap: "0.5rem" }}>
              <button className="btn btn--sm" onClick={() => setAutoSplitOpen(true)}>
                <Scissors size={16} /> Auto-cortar compilación
              </button>
              <button className="btn btn--primary btn--sm" onClick={() => setStudioOpen(true)}>
                <Plus size={16} /> Nueva publicación
              </button>
            </div>
          </div>
          <PostList posts={posts} onDelete={handleDelete} onRetry={handleRetry} />
        </section>
      </div>

      <Studio open={studioOpen} onClose={() => setStudioOpen(false)} user={user} connections={connections} />
      <AutoSplit open={autoSplitOpen} onClose={() => setAutoSplitOpen(false)} user={user} />
    </div>
  );
}

export default function Dashboard() {
  return (
    <Suspense fallback={<div className="center-screen"><div className="spinner" /> Cargando…</div>}>
      <DashboardContent />
    </Suspense>
  );
}
