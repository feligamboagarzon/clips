"use client";

import React, { useState } from "react";
import { signInWithPopup } from "firebase/auth";
import { useRouter } from "next/navigation";
import { auth, googleProvider } from "@/lib/firebase";
import { Logo } from "@/components/icons";

export default function Home() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const signIn = async () => {
    try {
      setLoading(true);
      await signInWithPopup(auth, googleProvider);
      router.push("/dashboard");
    } catch (error) {
      console.error("Error signing in with Google:", error);
      alert("Hubo un error al iniciar sesión.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login">
      <div className="login-card">
        <span className="brand__mark"><Logo size={26} /></span>
        <h1 className="brand-title">Clipload</h1>
        <p className="brand-subtitle">
          Edita tus clips y publícalos en YouTube, Instagram y Facebook desde un solo lugar.
        </p>

        <button onClick={signIn} disabled={loading} className="btn btn--primary btn--block">
          {loading ? (
            <>
              <span className="spinner" /> Iniciando sesión…
            </>
          ) : (
            <>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="currentColor" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="currentColor" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="currentColor" />
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="currentColor" />
              </svg>
              Continuar con Google
            </>
          )}
        </button>

        <p className="muted" style={{ fontSize: "0.78rem", marginTop: "1rem", marginBottom: "1.5rem" }}>
          Al ingresar, aceptas nuestras políticas de uso.
        </p>

        <div style={{ display: "flex", gap: "0.6rem", borderTop: "1px solid var(--line)", paddingTop: "1.25rem" }}>
          <a href="/terms" className="btn btn--sm" style={{ fontSize: "0.74rem", flex: 1 }}>
            Términos de Servicio
          </a>
          <a href="/privacy" className="btn btn--sm" style={{ fontSize: "0.74rem", flex: 1 }}>
            Política de Privacidad
          </a>
        </div>
      </div>
    </main>
  );
}
