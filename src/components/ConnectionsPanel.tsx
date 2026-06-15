"use client";

import React from "react";
import { NETWORK_LABELS, type NetworkId } from "@/lib/types";
import { NETWORK_ICON } from "./icons";

export interface NetworkState {
  id: NetworkId;
  connected: boolean;
  connecting: boolean;
  subtitle?: string | null;
  soon?: boolean;
}

interface ConnectionsPanelProps {
  networks: NetworkState[];
  onConnect: (id: NetworkId) => void;
  onDisconnect: (id: NetworkId) => void;
}

export function ConnectionsPanel({ networks, onConnect, onDisconnect }: ConnectionsPanelProps) {
  return (
    <div className="networks">
      {networks.map((n) => {
        const Icon = NETWORK_ICON[n.id];
        const cls = `network ${n.connected ? "network--connected" : ""} ${n.soon ? "network--soon" : ""}`.trim();

        if (n.soon) {
          return (
            <div key={n.id} className={cls}>
              <span className="network__id">
                <span className="network__icon"><Icon size={17} /></span>
                <span className="network__name">{NETWORK_LABELS[n.id]}</span>
              </span>
              <span className="network__action">Próximamente</span>
            </div>
          );
        }

        if (n.connected) {
          return (
            <div key={n.id} className={cls}>
              <span className="network__id">
                <span className="network__icon"><Icon size={17} /></span>
                <span style={{ minWidth: 0 }}>
                  <span className="network__name">{NETWORK_LABELS[n.id]}</span>
                  {n.subtitle && <span className="network__sub" style={{ display: "block" }}>{n.subtitle}</span>}
                </span>
              </span>
              <button type="button" className="network__action" style={{ background: "none", border: 0, cursor: "pointer" }} onClick={() => onDisconnect(n.id)}>
                Desconectar
              </button>
            </div>
          );
        }

        return (
          <button key={n.id} type="button" className={cls} disabled={n.connecting} onClick={() => onConnect(n.id)}>
            <span className="network__id">
              <span className="network__icon"><Icon size={17} /></span>
              <span className="network__name">{NETWORK_LABELS[n.id]}</span>
            </span>
            <span className="network__action row" style={{ gap: "0.4rem" }}>
              <span className={`dot ${n.connecting ? "dot--busy" : ""}`} />
              {n.connecting ? "Conectando…" : "Conectar"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
