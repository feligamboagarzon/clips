import React from "react";
import type { NetworkId } from "@/lib/types";

type P = React.SVGProps<SVGSVGElement> & { size?: number };

function Base({ size = 18, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const Logo = ({ size = 18 }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M9 8.5v7l6-3.5-6-3.5z" fill="currentColor" />
    <rect x="3" y="4" width="18" height="16" rx="4" stroke="currentColor" strokeWidth="2" opacity="0.5" />
  </svg>
);

export const Plus = (p: P) => <Base {...p}><path d="M12 5v14M5 12h14" /></Base>;
export const Upload = (p: P) => <Base {...p}><path d="M12 16V4m0 0L8 8m4-4l4 4M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" /></Base>;
export const Scissors = (p: P) => <Base {...p}><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4L8.12 15.88M14.47 14.48L20 20M8.12 8.12L12 12" /></Base>;
export const TypeIcon = (p: P) => <Base {...p}><path d="M4 7V5h16v2M9 19h6M12 5v14" /></Base>;
export const Play = (p: P) => <Base {...p} fill="currentColor" stroke="none"><path d="M7 4l13 8-13 8V4z" /></Base>;
export const Pause = (p: P) => <Base {...p} fill="currentColor" stroke="none"><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></Base>;
export const Trash = (p: P) => <Base {...p}><path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m2 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6" /></Base>;
export const Edit = (p: P) => <Base {...p}><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.12 2.12 0 013 3L12 15l-4 1 1-4 9.5-9.5z" /></Base>;
export const Close = (p: P) => <Base {...p}><path d="M18 6L6 18M6 6l12 12" /></Base>;
export const Check = (p: P) => <Base {...p}><path d="M20 6L9 17l-5-5" /></Base>;
export const Clock = (p: P) => <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Base>;
export const Calendar = (p: P) => <Base {...p}><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></Base>;
export const ChevronRight = (p: P) => <Base {...p}><path d="M9 6l6 6-6 6" /></Base>;
export const ChevronLeft = (p: P) => <Base {...p}><path d="M15 6l-6 6 6 6" /></Base>;
export const ExternalLink = (p: P) => <Base {...p}><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3" /></Base>;
export const AlertCircle = (p: P) => <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></Base>;
export const Download = (p: P) => <Base {...p}><path d="M12 4v12m0 0l-4-4m4 4l4-4M4 20h16" /></Base>;
export const Bolt = (p: P) => <Base {...p} fill="currentColor" stroke="none"><path d="M13 2L4.5 13.5H11l-1 8.5L19.5 10H13l0-8z" /></Base>;
export const Refresh = (p: P) => <Base {...p}><path d="M21 12a9 9 0 11-3-6.7L21 8M21 3v5h-5" /></Base>;
export const LogOut = (p: P) => <Base {...p}><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" /></Base>;

export const Youtube = (p: P) => (
  <Base {...p} strokeWidth={1.6}>
    <rect x="2" y="5" width="20" height="14" rx="4" />
    <path d="M10 9l5 3-5 3V9z" fill="currentColor" stroke="none" />
  </Base>
);
export const Instagram = (p: P) => (
  <Base {...p} strokeWidth={1.8}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="3.5" />
    <circle cx="17" cy="7" r="1" fill="currentColor" stroke="none" />
  </Base>
);
export const Facebook = (p: P) => (
  <Base {...p} strokeWidth={1.8}>
    <path d="M14 8.5h2.5V5.5H14c-1.7 0-3 1.3-3 3V11H9v3h2v6h3v-6h2.3l.7-3H14V8.7c0-.1.1-.2.2-.2z" fill="currentColor" stroke="none" />
  </Base>
);
export const Tiktok = (p: P) => (
  <Base {...p} strokeWidth={1.8}>
    <path d="M14 4c.4 2.3 1.8 3.7 4 4v3c-1.5 0-2.9-.5-4-1.3V15a5 5 0 11-5-5c.3 0 .7 0 1 .1v3.1A2 2 0 1014 15V4z" fill="currentColor" stroke="none" />
  </Base>
);

export const NETWORK_ICON: Record<NetworkId, (p: P) => React.JSX.Element> = {
  youtube: Youtube,
  instagram: Instagram,
  facebook: Facebook,
  tiktok: Tiktok,
};
