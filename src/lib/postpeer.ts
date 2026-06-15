"use client";

import type { User } from "firebase/auth";
import { FUNCTIONS_BASE_URL } from "./firebase";
import type { NetworkId } from "./types";

// A connected social account, as reported by PostPeer (proxied through our
// Cloud Function so the API key never reaches the browser).
export interface PostPeerIntegration {
  id: string; // PostPeer integration id (used to disconnect)
  platform: NetworkId;
  accountId: string; // referenced when creating a post
  username?: string | null;
  displayName?: string | null;
}

// Reads the user's connected accounts from PostPeer.
export async function fetchIntegrations(user: User): Promise<PostPeerIntegration[]> {
  const idToken = await user.getIdToken();
  const res = await fetch(`${FUNCTIONS_BASE_URL}/postpeerIntegrations`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "No se pudieron cargar las cuentas conectadas");
  }
  const data = await res.json();
  return (data.integrations || []) as PostPeerIntegration[];
}

// Redirects the browser into PostPeer's OAuth flow for the given platform. The
// Cloud Function looks up (or creates) the user's PostPeer profile, asks
// PostPeer for the authorize URL and 302s the browser to it.
export async function startConnect(user: User, platform: NetworkId): Promise<void> {
  const idToken = await user.getIdToken();
  window.location.href =
    `${FUNCTIONS_BASE_URL}/postpeerConnect?platform=${encodeURIComponent(platform)}` +
    `&token=${encodeURIComponent(idToken)}`;
}

// Disconnects a connected account by its PostPeer integration id.
export async function disconnectIntegration(user: User, integrationId: string): Promise<void> {
  const idToken = await user.getIdToken();
  const res = await fetch(`${FUNCTIONS_BASE_URL}/postpeerDisconnect`, {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ integrationId }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "No se pudo desconectar la cuenta");
  }
}
