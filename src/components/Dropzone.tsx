"use client";

import React, { useRef, useState } from "react";
import { Upload } from "./icons";

interface DropzoneProps {
  onFile: (file: File) => void;
  compact?: boolean;
}

// Accepts a single video file via click or drag-and-drop.
export function Dropzone({ onFile, compact }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(false);

  const handle = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = Array.from(files).find((f) => f.type.startsWith("video/"));
    if (!file) {
      alert("Por favor selecciona un archivo de video válido (MP4 o MOV).");
      return;
    }
    onFile(file);
  };

  return (
    <div
      className={`dropzone ${active ? "dropzone--active" : ""}`}
      style={compact ? { padding: "1.5rem" } : undefined}
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        setActive(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => {
        e.preventDefault();
        setActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setActive(false);
        handle(e.dataTransfer.files);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/*"
        hidden
        onChange={(e) => handle(e.target.files)}
      />
      <span className="dropzone__icon">
        <Upload size={compact ? 20 : 26} />
      </span>
      <h3 className="dropzone__title">{compact ? "Cambiar video" : "Arrastra tu clip aquí"}</h3>
      <p className="dropzone__hint">
        {compact ? "MP4 o MOV" : "o haz clic para seleccionar un archivo MP4 o MOV"}
      </p>
    </div>
  );
}
