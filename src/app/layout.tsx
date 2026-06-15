import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Clipload — Edita y publica tus clips",
  description: "Edita tus clips (recorta y añade texto) y publícalos en YouTube, Instagram y Facebook desde un solo lugar.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
