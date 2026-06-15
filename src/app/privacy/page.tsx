import React from "react";
import Link from "next/link";

export const metadata = {
  title: "Política de Privacidad — Clipload",
  description: "Política de privacidad y tratamiento de datos de Clipload.",
};

export default function PrivacyPage() {
  return (
    <main className="app-container legal">
      <div style={{ marginBottom: "1.5rem" }}>
        <Link href="/" className="back-link">← Volver al inicio</Link>
      </div>

      <div className="card" style={{ padding: "2.5rem" }}>
        <h1 className="brand-title" style={{ fontSize: "2.2rem", marginBottom: "0.5rem" }}>Política de Privacidad</h1>
        <p className="muted" style={{ fontSize: "0.88rem", marginBottom: "1.5rem" }}>Última actualización: 14 de junio de 2026</p>

        <section>
          <h2>1. Información que Recopilamos</h2>
          <p>Recopilamos información para proporcionar y mejorar nuestros servicios. Esto incluye:</p>
          <ul style={{ listStyle: "disc", marginInlineStart: "1.5rem", marginTop: "0.5rem", display: "flex", flexDirection: "column", gap: "0.35rem" }}>
            <li><strong>Datos de Cuenta:</strong> su correo electrónico y nombre proporcionados al iniciar sesión con Google.</li>
            <li><strong>Tokens de Autenticación:</strong> claves de acceso (OAuth) necesarias para publicar en sus cuentas autorizadas de Instagram, Facebook y YouTube.</li>
            <li><strong>Contenido subido:</strong> archivos de video y metadatos de las publicaciones para realizar la subida a las plataformas seleccionadas.</li>
          </ul>
        </section>
        <section>
          <h2>2. Cómo Utilizamos la Información</h2>
          <p>Utilizamos la información recopilada únicamente para autenticar su identidad, mantener su sesión, publicar los videos que usted decida en las redes que conecte, y reportarle el estado de cada publicación.</p>
        </section>
        <section>
          <h2>3. Seguridad de los Datos</h2>
          <p>Implementamos medidas de seguridad técnicas y organizativas para proteger sus datos personales y tokens de acceso. Nunca vendemos sus datos personales a terceros. Sus tokens de acceso se almacenan de forma segura y sólo el backend puede leerlos.</p>
        </section>
        <section>
          <h2>4. Integraciones con Terceros</h2>
          <p>Nuestra plataforma interactúa con los servicios de Google (YouTube API) y Meta (Instagram Graph API, Facebook Graph API). El uso de estos servicios está sujeto a las políticas de privacidad de cada empresa.</p>
        </section>
        <section>
          <h2>5. Retención y Eliminación de Datos</h2>
          <p>Conservamos sus datos de acceso y tokens únicamente mientras su cuenta esté activa. Usted puede desconectar cualquier red social o eliminar sus publicaciones en cualquier momento desde el panel de control.</p>
        </section>
        <section>
          <h2>6. Cambios a esta Política</h2>
          <p>Podemos actualizar esta Política de Privacidad periódicamente. Le notificaremos cualquier cambio publicando la nueva versión en esta página.</p>
        </section>
      </div>
    </main>
  );
}
