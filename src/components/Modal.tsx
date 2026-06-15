"use client";

import React, { useEffect, useRef } from "react";
import { Close } from "./icons";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  headerExtra?: React.ReactNode;
  closeOnBackdrop?: boolean;
  width?: number;
}

// Thin wrapper over the native <dialog> element: top-layer, focus trapping and
// Esc handling come for free. Light-dismiss uses closedby="any" with a JS
// fallback for browsers that don't support it yet (Safari).
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  headerExtra,
  closeOnBackdrop = true,
  width,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (closeOnBackdrop) dialog.setAttribute("closedby", "any");
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, closeOnBackdrop]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const onCloseEvent = () => onClose();
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    dialog.addEventListener("close", onCloseEvent);
    dialog.addEventListener("cancel", onCancel);
    return () => {
      dialog.removeEventListener("close", onCloseEvent);
      dialog.removeEventListener("cancel", onCancel);
    };
  }, [onClose]);

  // Fallback light-dismiss for browsers without `closedby`.
  const onClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (!closeOnBackdrop) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;
    if (e.target !== ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const inside =
      rect.top <= e.clientY &&
      e.clientY <= rect.top + rect.height &&
      rect.left <= e.clientX &&
      e.clientX <= rect.left + rect.width;
    if (!inside) onClose();
  };

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="modal-title"
      onClick={onClick}
      style={width ? { width: `min(${width}px, calc(100vw - 2rem))` } : undefined}
    >
      <div className="modal__header">
        <h2 className="modal__title" id="modal-title">
          {title}
        </h2>
        <div className="row" style={{ gap: "0.5rem" }}>
          {headerExtra}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <Close size={18} />
          </button>
        </div>
      </div>
      <div className="modal__body">{children}</div>
      {footer && <div className="modal__footer">{footer}</div>}
    </dialog>
  );
}
