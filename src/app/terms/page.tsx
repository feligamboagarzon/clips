import React from "react";
import Link from "next/link";

export const metadata = {
  title: "Términos y Condiciones — Clipload",
  description: "Términos y condiciones de uso de la plataforma Clipload.",
};

export default function TermsPage() {
  return (
    <main className="app-container legal">
      <div style={{ marginBottom: "1.5rem" }}>
        <Link href="/" className="back-link">← Volver al inicio</Link>
      </div>

      <div className="card" style={{ padding: "2.5rem" }}>
        <h1 className="brand-title" style={{ fontSize: "2.2rem", marginBottom: "0.5rem" }}>Términos y Condiciones</h1>
        <p className="muted" style={{ fontSize: "0.88rem", marginBottom: "1.5rem" }}>Última actualización: 14 de junio de 2026</p>

        <section>
          <h2>1. Aceptación de los Términos</h2>
          <p>Al acceder o utilizar los servicios de Clipload, usted acepta estar sujeto a estos Términos y Condiciones y a todas las leyes y regulaciones aplicables. Si no está de acuerdo con alguno de estos términos, tiene prohibido utilizar o acceder a este sitio.</p>
        </section>
        <section>
          <h2>2. Descripción del Servicio</h2>
          <p>Clipload es una plataforma web que permite a los usuarios editar y publicar videos cortos en múltiples redes sociales, incluyendo Instagram, Facebook y YouTube de manera automatizada.</p>
        </section>
        <section>
          <h2>3. Cuentas de Usuario y Conexiones</h2>
          <p>Para utilizar ciertas funciones del servicio, debe conectar sus cuentas de redes sociales utilizando los mecanismos oficiales de autenticación (OAuth/API). Usted es responsable de mantener la seguridad y el acceso a sus respectivas cuentas. Clipload no almacena sus contraseñas.</p>
        </section>
        <section>
          <h2>4. Uso Permitido y Contenido</h2>
          <p>Usted es el único responsable del contenido (videos, descripciones, títulos) que publique a través de Clipload. Se compromete a no publicar contenido que infrinja derechos de autor de terceros, sea ilegal, acosador, difamatorio, obsceno o que viole las políticas de las plataformas de destino.</p>
        </section>
        <section>
          <h2>5. Limitación de Responsabilidad</h2>
          <p>Clipload se proporciona &quot;tal cual&quot;. En ningún caso Clipload o sus desarrolladores serán responsables de cualquier daño directo, indirecto, incidental o consecuente derivado del uso o la imposibilidad de usar el servicio, incluyendo suspensiones o bloqueos de cuentas en las redes sociales de destino.</p>
        </section>
        <section>
          <h2>6. Modificaciones de los Términos</h2>
          <p>Nos reservamos el derecho de revisar y modificar estos Términos y Condiciones en cualquier momento sin previo aviso. Al utilizar este sitio web, usted acepta estar sujeto a la versión actual de estos Términos y Condiciones.</p>
        </section>
      </div>
    </main>
  );
}
