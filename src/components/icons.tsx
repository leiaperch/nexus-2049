import type { ReactNode } from "react";

const PATHS = {
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" fill="currentColor" stroke="none" />,
  layers: <path d="m12 3 9 5-9 5-9-5zM3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  crane: <path d="M6 21V4M3 21h6M3 7h18M6 4l12 3M17 7v6M15 13h4v3h-4z" />,
  surelever: <path d="M5 21V12h14v9M5 16.5h14M12 9V2.5M8.5 6 12 2.5 15.5 6" />,
  renover: <path d="M4 21V5h16v16zM4 13h16M12 5v16M7 8.5l2 2" />,
  planter: <path d="M12 21v-9M12 12c0-5 3-8 8-8 0 5-3 8-8 8zM12 15c0-3.500-2.500-6-7-6 0 4 2.500 6 7 6z" />,
  convertir: <path d="M4 9h13l-3.500-3.500M20 15H7l3.500 3.500" />,
  people: <path d="M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c0-3.600 2.700-6 6.500-6s6.500 2.400 6.500 6M16 4.500a3.200 3.200 0 0 1 0 6M18 14.300c2.200.8 3.500 2.900 3.500 5.700" />,
  check: <path d="m5 12.500 4.500 4.500L19 7.500" />,
  lock: <path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3" />,
  target: <path d="M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z" />,
  dossier: <path d="M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="icon">
      {PATHS[name]}
    </svg>
  );
}
