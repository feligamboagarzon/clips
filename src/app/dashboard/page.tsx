"use client";

import React, { Suspense, useEffect, useState } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { useRouter, useSearchParams } from "next/navigation";
import { auth, db, FUNCTIONS_BASE_URL } from "@/lib/firebase";
import { deletePost, publishNow, requeueNow, subscribePosts } from "@/lib/posts";
import type { NetworkId, PostDoc } from "@/lib/types";
import { ConnectionsPanel, type NetworkState } from "@/components/ConnectionsPanel";
import { PostList } from "@/components/PostList";
import { Studio } from "@/components/Studio";
import { Logo, Plus, LogOut } from "@/components/icons";

function DashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const [connections, setConnections] = useState<Record<NetworkId, boolean>>({
    youtube: false,
    instagram: false,
    facebook: false,
    tiktok: false,
  });
  const [youtubeChannel, setYoutubeChannel] = useState<string | null>(null);
  const [facebookPage, setFacebookPage] = useState<string | null>(null);
  const [instagramUser, setInstagramUser] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<NetworkId | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const [posts, setPosts] = useState<PostDoc[]>([]);
  const [studioOpen, setStudioOpen] = useState(false);

  // Auth guard.
  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      if (!u) router.push("/");
      else setUser(u);
      setLoading(false);
    });
  }, [router]);

  // YouTube connection status (written by Cloud Functions).
  useEffect(() => {
    if (!user) return;
    return onSnapshot(doc(db, "youtube_connections", user.uid), (snap) => {
      const d = snap.data();
      setConnections((p) => ({ ...p, youtube: !!d?.connected }));
      setYoutubeChannel(d?.connected ? d.channelTitle || null : null);
    });
  }, [user]);

  // Facebook / Instagram connection status.
  useEffect(() => {
    if (!user) return;
    return onSnapshot(doc(db, "meta_connections", user.uid), (snap) => {
      const d = snap.data();
      setConnections((p) => ({ ...p, facebook: !!d?.facebookConnected, instagram: !!d?.instagramConnected }));
      setFacebookPage(d?.facebookConnected ? d.facebookPageName || null : null);
      setInstagramUser(d?.instagramConnected ? d.instagramUsername || null : null);
    });
  }, [user]);

  // Posts subscription.
  useEffect(() => {
    if (!user) return;
    return subscribePosts(user.uid, setPosts);
  }, [user]);

  // OAuth return banner.
  useEffect(() => {
    const yt = searchParams.get("youtube");
    const meta = searchParams.get("meta");
    if (yt === "connected" || meta === "connected") setNotice({ kind: "success", text: "Cuenta conectada correctamente." });
    else if (yt === "error" || meta === "error") setNotice({ kind: "error", text: "No se pudo conectar la cuenta. Inténtalo de nuevo." });
    if (yt || meta) router.replace("/dashboard");
  }, [searchParams, router]);

  const handleConnect = async (id: NetworkId) => {
    if (!user || id === "tiktok") return;
    setConnecting(id);
    try {
      const token = await user.getIdToken();
      const fn = id === "youtube" ? "youtubeAuthStart" : "metaAuthStart";
      window.location.href = `${FUNCTIONS_BASE_URL}/${fn}?token=${encodeURIComponent(token)}`;
    } catch {
      setConnecting(null);
      setNotice({ kind: "error", text: "No se pudo iniciar la conexión." });
    }
  };

  const handleDisconnect = async (id: NetworkId) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const fn = id === "youtube" ? "youtubeDisconnect" : "metaDisconnect";
      await fetch(`${FUNCTIONS_BASE_URL}/${fn}`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    } catch {
      setNotice({ kind: "error", text: "No se pudo desconectar." });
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

  const networks: NetworkState[] = [
    { id: "youtube", connected: connections.youtube, connecting: connecting === "youtube", subtitle: youtubeChannel },
    { id: "instagram", connected: connections.instagram, connecting: connecting === "instagram", subtitle: instagramUser ? `@${instagramUser}` : null },
    { id: "facebook", connected: connections.facebook, connecting: connecting === "facebook", subtitle: facebookPage },
    { id: "tiktok", connected: false, connecting: false, soon: true },
  ];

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
            <button className="btn btn--primary btn--sm" onClick={() => setStudioOpen(true)}>
              <Plus size={16} /> Nueva publicación
            </button>
          </div>
          <PostList posts={posts} onDelete={handleDelete} onRetry={handleRetry} />
        </section>
      </div>

      <Studio open={studioOpen} onClose={() => setStudioOpen(false)} user={user} connections={connections} />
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
