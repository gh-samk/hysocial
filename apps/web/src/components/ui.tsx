import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Key } from "@hysocial/i18n";
import { charsLeftAnnounce, type EditError } from "../lib/media.ts";
import { summaryEntries } from "../lib/useForm.ts";

export type T = (key: Key, params?: Record<string, string | number>) => string;

const ICONS = {
  danger:
    "M12 8v5m0 3.5h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  warning:
    "M12 9v4m0 3.5h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  success: "M5 12.5 10 17.5 19 7",
  power: "M7 6a7.75 7.75 0 1 0 10 0M12 4l0 8",
  info: "M12 11v5m0-8.5h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
  up: "M12 19V5m0 0-6 6m6-6 6 6",
  down: "M12 5v14m0 0-6-6m6 6 6-6",
  close: "M6 6l12 12M18 6 6 18",
  add: "M12 5v14M5 12h14",
  search: "m21 21-4.3-4.3M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15Z",
  rss: "M5 19m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M4 4a16 16 0 0 1 16 16M4 11a9 9 0 0 1 9 9",
  minus: "M5 12h14",
  // Tabler Icons (MIT, outline), unverändert; Pfade mehrerer Striche sind aneinandergehängt.
  home: "M5 12l-2 0l9 -9l9 9l-2 0M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6",
  play: "M7 4v16l13 -8z",
  note: "M3 20l1.3 -3.9c-2.324 -3.437 -1.426 -7.872 2.1 -10.374c3.526 -2.501 8.59 -2.296 11.845 .48c3.255 2.777 3.695 7.266 1.029 10.501c-2.666 3.235 -7.615 4.215 -11.574 2.293l-4.7 1",
  menu: "M4 6l16 0M4 12l16 0M4 18l16 0",
  grid: "M4 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM14 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM4 14m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM14 14m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z",
  image:
    "M15 8h.01M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-12M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3",
  reel: "M4 4m0 2a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2zM8 4l0 16M16 4l0 16M4 8l4 0M4 16l4 0M4 12l16 0M16 8l4 0M16 16l4 0",
  video:
    "M15 10l4.553 -2.276a1 1 0 0 1 1.447 .894v6.764a1 1 0 0 1 -1.447 .894l-4.553 -2.276v-4zM3 6m0 2a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2z",
  podcast:
    "M9 2m0 3a3 3 0 0 1 3 -3h0a3 3 0 0 1 3 3v5a3 3 0 0 1 -3 3h0a3 3 0 0 1 -3 -3zM5 10a7 7 0 0 0 14 0M8 21l8 0M12 17l0 4",
  headphones:
    "M4 13m0 2a2 2 0 0 1 2 -2h1a2 2 0 0 1 2 2v3a2 2 0 0 1 -2 2h-1a2 2 0 0 1 -2 -2zM15 13m0 2a2 2 0 0 1 2 -2h1a2 2 0 0 1 2 2v3a2 2 0 0 1 -2 2h-1a2 2 0 0 1 -2 -2zM4 15v-3a8 8 0 0 1 16 0v3",
  pause:
    "M6 5m0 1a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1zM14 5m0 1a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1z",
  stop: "M5 5m0 2a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2z",
  back15:
    "M8 20h2a1 1 0 0 0 1 -1v-1a1 1 0 0 0 -1 -1h-2v-3h3M15 18a6 6 0 1 0 0 -12h-11M5 14v6M7 9l-3 -3l3 -3",
  fwd30:
    "M5.007 16.478a6 6 0 0 1 3.993 -10.478h11M15 15.5v3a1.5 1.5 0 0 0 3 0v-3a1.5 1.5 0 0 0 -3 0zM17 9l3 -3l-3 -3M9 14h1.5a1.5 1.5 0 0 1 0 3h-.5h.5a1.5 1.5 0 0 1 0 3h-1.5",
  replay: "M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4",
  vol: "M15 8a5 5 0 0 1 0 8M17.7 5a9 9 0 0 1 0 14M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5",
  volOff:
    "M15 8a5 5 0 0 1 1.912 4.934m-1.377 2.602a5 5 0 0 1 -.535 .464M17.7 5a9 9 0 0 1 2.362 11.086m-1.676 2.299a9 9 0 0 1 -.686 .615M9.069 5.054l.431 -.554a.8 .8 0 0 1 1.5 .5v2m0 4v8a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l1.294 -1.664M3 3l18 18",
  chevronUp: "M6 15l6 -6l6 6",
  chevronDown: "M6 9l6 6l6 -6",
  arrowUp: "M12 5l0 14M18 11l-6 -6M6 11l6 -6",
  back: "M5 12l14 0M5 12l6 6M5 12l6 -6",
  share: "M13 4v4c-6.575 1.028 -9.02 6.788 -10 12c-.037 .206 5.384 -5.962 10 -6v4l8 -7l-8 -7z",
  mail: "M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10zM3 7l9 6l9 -6",
  phone:
    "M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5 -2.5l5 2v4a2 2 0 0 1 -2 2a16 16 0 0 1 -15 -15a2 2 0 0 1 2 -2",
  messages:
    "M21 14l-3 -3h-7a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1h9a1 1 0 0 1 1 1v10M14 15v2a1 1 0 0 1 -1 1h-7l-3 3v-10a1 1 0 0 1 1 -1h2",
  brandWhatsapp:
    "M3 21l1.65 -3.8a9 9 0 1 1 3.4 2.9l-5.05 .9M9 10a.5 .5 0 0 0 1 0v-1a.5 .5 0 0 0 -1 0v1a5 5 0 0 0 5 5h1a.5 .5 0 0 0 0 -1h-1a.5 .5 0 0 0 0 1",
  brandTelegram: "M15 10l-4 4l6 6l4 -16l-18 7l4 2l2 6l3 -4",
  brandDiscord:
    "M8 12a1 1 0 1 0 2 0a1 1 0 0 0 -2 0M14 12a1 1 0 1 0 2 0a1 1 0 0 0 -2 0M8.5 17c0 1 -1.356 3 -1.832 3c-1.429 0 -2.698 -1.667 -3.333 -3c-.635 -1.667 -.476 -5.833 1.428 -11.5c1.388 -1.015 2.782 -1.34 4.237 -1.5l.976 2.5c1.947 -.333 3.894 -.333 5.841 0l.976 -2.5c1.455 .16 2.849 .485 4.237 1.5c1.904 5.667 2.063 9.833 1.428 11.5c-.635 1.333 -1.904 3 -3.333 3c-.476 0 -1.832 -2 -1.832 -3M7.5 16c3.5 1 5.5 1 9 0",
  world:
    "M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18",
  user: "M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2",
  settings:
    "M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065zM9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0",
  chevronRight: "M9 6l6 6l-6 6",
  chevronLeft: "M15 6l-6 6l6 6",
  table:
    "M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2zM3 10h18M10 3v18",
  arrowRight: "M5 12l14 0M15 16l4 -4M15 8l4 4",
  dashboard:
    "M5 4h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1M5 16h4a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1M15 12h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1M15 4h4a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1",
  logout:
    "M14 8v-2a2 2 0 0 0 -2 -2h-7a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2 -2v-2M9 12h12l-3 -3M18 15l3 -3",
  login:
    "M9 8v-2a2 2 0 0 1 2 -2h7a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-7a2 2 0 0 1 -2 -2v-2M3 12h13l-3 -3M13 15l3 -3",
  sun: "M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7",
  moon: "M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z",
  desktop:
    "M3 5a1 1 0 0 1 1 -1h16a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-10zM7 20h10M9 16v4M15 16v4",
  eyeOff:
    "M10.585 10.587a2 2 0 0 0 2.829 2.828M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87M3 3l18 18",
  folders:
    "M9 3h3l2 2h5a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2M17 16v2a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2h2",
  github:
    "M9 19c-4.3 1.4 -4.3 -2.5 -6 -3m12 5v-3.5c0 -1 .1 -1.4 -.5 -2c2.8 -.3 5.5 -1.4 5.5 -6a4.6 4.6 0 0 0 -1.3 -3.2a4.2 4.2 0 0 0 -.1 -3.2s-1.1 -.3 -3.5 1.3a12.3 12.3 0 0 0 -6.2 0c-2.4 -1.6 -3.5 -1.3 -3.5 -1.3a4.2 4.2 0 0 0 -.1 3.2a4.6 4.6 0 0 0 -1.3 3.2c0 4.6 2.7 5.7 5.5 6c-.6 .6 -.6 1.2 -.5 2v3.5",
  maximize: "M16 4h4v4M14 10l6 -6M8 20h-4v-4M4 20l6 -6",
  minimize: "M18 10h-4v-4M20 4l-6 6M6 14h4v4M10 14l-6 6",
  eye: "M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6",
  code: "M7 8l-4 4l4 4M17 8l4 4l-4 4M14 4l-4 16",
  copy: "M7 7m0 2.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667zM4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1",
  pencil: "M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4M13.5 6.5l4 4",
  circleX: "M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M10 10l4 4m0 -4l-4 4",
  circleCheck: "M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M9 12l2 2l4 -4",
  shieldCheck:
    "M11.46 20.846a12 12 0 0 1 -7.96 -14.846a12 12 0 0 0 8.5 -3a12 12 0 0 0 8.5 3a12 12 0 0 1 -.09 7.06M15 19l2 2l4 -4",
  fingerprint:
    "M18.9 7a8 8 0 0 1 1.1 5v1a6 6 0 0 0 .8 3M8 11a4 4 0 0 1 8 0v1a10 10 0 0 0 2 6M12 11v2a14 14 0 0 0 2.5 8M8 15a18 18 0 0 0 1.8 6M4.9 19a22 22 0 0 1 -.9 -7v-1a8 8 0 0 1 12 -6.95",
  key: "M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.172a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.172a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0zM15 9h.01",
  lifebuoy:
    "M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M15 15l3.35 3.35M9 15l-3.35 3.35M5.65 5.65l3.35 3.35M18.35 5.65l-3.35 3.35",
  robot:
    "M6 4m0 2a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2zM12 2v2M9 12v9M15 12v9M5 16l4 -2M15 14l4 2M9 18h6M10 8v.01M14 8v.01",
  hourglass:
    "M6.5 17h11M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1zM6 4v2a6 6 0 1 0 12 0v-2a1 1 0 0 0 -1 -1h-10a1 1 0 0 0 -1 1z",
  trash:
    "M4 7l16 0M10 11l0 6M14 11l0 6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3",
  worldUpload:
    "M21 12a9 9 0 1 0 -9 9M3.6 9h16.8M3.6 15h8.4M11.578 3a17 17 0 0 0 0 18M12.5 3c1.719 2.755 2.5 5.876 2.5 9M18 21v-7m3 3l-3 -3l-3 3",
  externalLink: "M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6M11 13l9 -9M15 4h5v5",
  link: "M9 15l6 -6M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463",
  lock: "M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6zM11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0M8 11v-4a4 4 0 1 1 8 0v4",
  stack: "M12 4l-8 4l8 4l8 -4l-8 -4M4 12l8 4l8 -4M4 16l8 4l8 -4",
  photoUp:
    "M15 8h.01M12.5 21h-6.5a3 3 0 0 1 -3 -3v-12a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v6.5M3 16l5 -5c.928 -.893 2.072 -.893 3 0l3.5 3.5M14 14l1 -1c.679 -.653 1.473 -.829 2.214 -.526M19 22v-6M22 19l-3 -3l-3 3",
  folderPlus:
    "M12 19h-7a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2h4l3 3h7a2 2 0 0 1 2 2v3.5M16 19h6M19 16v6",
  camera:
    "M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0",
  check: "M5 12l5 5l10 -10",
  download: "M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2M7 11l5 5l5 -5M12 4l0 12",
  upload: "M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2M7 9l5 -5l5 5M12 4l0 12",
  calendar:
    "M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12zM16 3v4M8 3v4M4 11h16M11 15h1M12 15v3",
  clock: "M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M12 7v5l3 3",
  database:
    "M12 6m-8 0a8 3 0 1 0 16 0a8 3 0 1 0 -16 0M4 6v6a8 3 0 0 0 16 0v-6M4 12v6a8 3 0 0 0 16 0v-6",
  server:
    "M3 4m0 3a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v2a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3zM3 12m0 3a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v2a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3zM7 8l0 .01M7 16l0 .01",
  cloud:
    "M6.657 18c-2.572 0 -4.657 -2.007 -4.657 -4.483c0 -2.475 2.085 -4.482 4.657 -4.482c.393 -1.762 1.794 -3.2 3.675 -3.773c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.913 0 3.464 1.56 3.464 3.486c0 1.927 -1.551 3.487 -3.465 3.487h-11.878",
  history: "M12 8l0 4l2 2M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5",
  alertCircle: "M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M12 8v4M12 16h.01",
  stats:
    "M3 13a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM15 9a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM9 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM4 20h14",
  floppy:
    "M6 4h10l4 4v10a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2M12 14m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M14 4l0 4l-6 0l0 -4",
  tag: "M7.5 7.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3z",
};

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 20,
  filled,
}: {
  name: IconName;
  size?: number;
  /** Gefüllte Fläche (Abspielen, Pause), sonst nur Strich. */
  filled?: boolean;
}) {
  return (
    <svg
      className={filled ? "icon icon-fill" : "icon"}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Hinweis-Block: Fehler role=alert, Erfolg/Info role=status; Farbe nie allein (Icon + Text). */
export function Notice({
  kind,
  children,
  id,
  icon,
}: {
  kind: "danger" | "success" | "warning" | "info";
  children: ReactNode;
  id?: string;
  /** Eigenes Symbol statt dem der Art, z. B. "power" für "ausgeschaltet" (rot, aber kein Fehler). */
  icon?: IconName;
}) {
  return (
    <div
      id={id}
      className={kind === "info" ? "notice" : `notice notice-${kind}`}
      role={kind === "danger" && !icon ? "alert" : kind === "warning" ? undefined : "status"}
    >
      <Icon name={icon ?? kind} />
      <div>{children}</div>
    </div>
  );
}

/** Meldung, die beim Erscheinen den Fokus bekommt (Ergebnis einer Aktion, Spezifikation 8). */
export function Say({
  kind,
  children,
}: {
  kind: "danger" | "success" | "warning" | "info";
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div ref={ref} tabIndex={-1} className="say">
      <Notice kind={kind}>{children}</Notice>
    </div>
  );
}

/** Pill: Symbol und Text, Farbe trägt nie allein (m5-spec 6.4). */
export function Pill({
  kind,
  icon,
  children,
}: {
  kind?: "ok" | "warn" | "bad" | "acc";
  icon: keyof typeof ICONS;
  children: ReactNode;
}) {
  return (
    <span className={kind ? `pill ${kind}` : "pill"}>
      <Icon name={icon} size={16} />
      {children}
    </span>
  );
}

/** Icon-Knopf: Name immer als aria-label und Tooltip (data-tip), nie nur Farbe oder Symbol. */
export function IconBtn({
  icon,
  label,
  danger,
  pressed,
  ...rest
}: {
  icon: keyof typeof ICONS;
  label: string;
  danger?: boolean;
  pressed?: boolean;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className" | "aria-label">) {
  return (
    <button
      type="button"
      {...rest}
      className={danger ? "iconbtn danger" : "iconbtn"}
      aria-label={label}
      aria-pressed={pressed}
      data-tip={label}
    >
      <Icon name={icon} size={24} />
    </button>
  );
}

export function IconLink({
  icon,
  label,
  href,
  disabled,
}: {
  icon: keyof typeof ICONS;
  label: string;
  href: string;
  /** Der Platz bleibt stehen (P11), der Knopf ist nur nicht bedienbar. */
  disabled?: boolean;
}) {
  return disabled ? (
    <button type="button" className="iconbtn" aria-label={label} data-tip={label} disabled>
      <Icon name={icon} size={24} />
    </button>
  ) : (
    <a className="iconbtn" href={href} aria-label={label} data-tip={label}>
      <Icon name={icon} size={24} />
    </a>
  );
}

/** Kurzmeldung unten (role=status), verschwindet von selbst; Auslöser: say(text). */
export function useToast(ms = 3200) {
  const [text, setText] = useState("");
  useEffect(() => {
    if (!text) return;
    const id = window.setTimeout(() => setText(""), ms);
    return () => window.clearTimeout(id);
  }, [text, ms]);
  const node = (
    <div className="toast" role="status" aria-live="polite" hidden={!text}>
      {text}
    </div>
  );
  return [node, setText] as const;
}

export function Spinner() {
  return (
    <>
      <span className="spinner" aria-hidden="true" />
      <span className="dots" aria-hidden="true">
        …
      </span>
    </>
  );
}

type ButtonProps = {
  kind?: "primary" | "secondary";
  busy?: boolean;
  busyLabel?: string;
  block?: boolean;
  children: ReactNode;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className">;

/** Bei busy: gleiche Breite, Text wechselt, Klick gesperrt (aria-busy statt disabled, Fokus bleibt). */
export function Button({
  kind = "primary",
  busy,
  busyLabel,
  block,
  children,
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      className={`btn btn-${kind}${block ? " btn-block" : ""}`}
      aria-busy={busy || undefined}
      onClick={(e) => (busy ? e.preventDefault() : onClick?.(e))}
    >
      {busy && <Spinner />}
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}

/** Passwortfeld mit Augen-Symbol (aria-pressed, Tooltip); der Name des Knopfs nennt das Feld. */
export function PasswordInput({
  t,
  id,
  label,
  value,
  onChange,
  onBlur,
  describedBy,
  invalid,
  autoComplete,
  required,
}: {
  t: T;
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  describedBy?: string;
  invalid?: boolean;
  autoComplete?: string;
  required?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const name = `${shown ? t("app.hidePassword") : t("app.showPassword")}: ${label}`;
  return (
    <div className="pwfield">
      <input
        id={id}
        name={id}
        type={shown ? "text" : "password"}
        value={value}
        required={required}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
      <button
        type="button"
        className="iconbtn"
        aria-pressed={shown}
        aria-label={name}
        data-tip={name}
        onClick={() => setShown(!shown)}
      >
        <Icon name={shown ? "eyeOff" : "eye"} size={24} />
      </button>
    </div>
  );
}

type FieldProps = {
  t: T;
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  error?: Key;
  help?: string;
  type?: "text" | "email" | "password";
  autoComplete?: string;
  required?: boolean;
  readOnly?: boolean;
  inputMode?: "text" | "email";
  code?: boolean;
  /** Anmeldekarten: eine feste Zeile unter dem Feld für Hilfe oder Fehler (die Kartenhöhe springt nie), ohne "(Pflichtfeld)" im Label. */
  reserve?: boolean;
};

export function Field({
  t,
  id,
  label,
  value,
  onChange,
  onBlur,
  error,
  help,
  type = "text",
  autoComplete,
  required,
  readOnly,
  inputMode,
  code,
  reserve,
}: FieldProps) {
  const isPassword = type === "password";
  const describedBy = reserve
    ? `${id}-${error ? "error" : "help"}`
    : [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required && !reserve && <span className="req"> ({t("app.required")})</span>}
      </label>
      {isPassword ? (
        <PasswordInput
          t={t}
          id={id}
          label={label}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          describedBy={describedBy}
          invalid={!!error}
          autoComplete={autoComplete}
          required={required}
        />
      ) : (
        <input
          id={id}
          name={id}
          type={type}
          value={value}
          readOnly={readOnly}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          autoComplete={autoComplete}
          inputMode={inputMode}
          {...(code ? { autoCapitalize: "characters", autoCorrect: "off", spellCheck: false } : {})}
          className={code ? "mono" : undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
        />
      )}
      {reserve ? (
        error ? (
          <p id={`${id}-error`} className="field-error" aria-live="polite">
            <Icon name="danger" />
            <span>{t(error)}</span>
          </p>
        ) : (
          <p id={`${id}-help`} className="help">
            {help}
          </p>
        )
      ) : (
        <>
          {help && (
            <p id={`${id}-help`} className="help">
              {help}
            </p>
          )}
          {error && (
            <p id={`${id}-error`} className="field-error" aria-live="polite">
              <Icon name="danger" />
              <span>{t(error)}</span>
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** Fehlerzusammenfassung ab zwei Fehlern, mit Ankerlinks auf die Felder. */
export function ErrorSummary({
  t,
  errors,
  labels,
}: {
  t: T;
  errors: Record<string, Key | undefined>;
  labels: Record<string, string>;
}) {
  const list = summaryEntries(errors, labels);
  if (!list.length) return null;
  return (
    <Notice kind="danger">
      <p>{t("errors.summary", { count: list.length })}</p>
      <ul>
        {list.map(([id, label, key]) => (
          <li key={id}>
            <a href={`#${id}`}>{`${label}: ${t(key)}`}</a>
          </li>
        ))}
      </ul>
    </Notice>
  );
}

/** Fehlertext unter einem Feld (id-error, passend zu aria-describedby). */
export function FieldError({ id, text }: { id: string; text: string | null }) {
  if (!text) return null;
  return (
    <p id={`${id}-error`} className="field-error" aria-live="polite">
      <Icon name="danger" />
      <span>{text}</span>
    </p>
  );
}

type TextFieldProps = {
  t: T;
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  error?: EditError;
  /** Hilfetext (enthält die Grenze); der Zähler "Noch n Zeichen" kommt ab 80 % dazu. */
  help: string;
  /** Sichtbarer Zähler rechts in der Hilfezeile (statt der Grenze im Hilfetext). */
  count?: string;
  max: number;
  /** Mehrzeilig, wenn gesetzt. */
  rows?: number;
  required?: boolean;
  readOnly?: boolean;
};

/** Text- oder Mehrzeilenfeld mit Hilfetext, Zeichenzähler (Ansage in Zehnerschritten) und Fehler am Feld. */
export function TextField({
  t,
  id,
  label,
  value,
  onChange,
  onBlur,
  error,
  help,
  count,
  max,
  rows,
  required,
  readOnly,
}: TextFieldProps) {
  const len = [...value].length;
  const left = len >= max * 0.8 ? max - len : null;
  const shared = {
    id,
    name: id,
    value,
    readOnly,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": `${id}-help${error ? ` ${id}-error` : ""}`,
    onBlur,
  };
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required && <span className="req"> ({t("app.required")})</span>}
      </label>
      {rows ? (
        <textarea {...shared} rows={rows} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input {...shared} type="text" onChange={(e) => onChange(e.target.value)} />
      )}
      <div className={count ? "help-row" : undefined}>
        <p id={`${id}-help`} className="help">
          {help}
          {left !== null && !count && ` ${t("media.charsLeft", { count: left })}`}
        </p>
        {count && <p className="help help-count">{count}</p>}
      </div>
      <FieldError id={id} text={error ? t(error.key, error.params) : null} />
      <span className="visually-hidden" aria-live="polite">
        {left !== null && t("media.charsLeft", { count: charsLeftAnnounce(left) })}
      </span>
    </div>
  );
}

/** Schalter-Zeile im Apple-Stil (role=switch, runde Kapsel); Name und Hilfe sind über aria-labelledby/-describedby verbunden. */
export function SwitchRow({
  id,
  icon,
  label,
  help,
  note,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  icon?: keyof typeof ICONS;
  label: string;
  help?: string;
  /** Grund, warum der Schalter gesperrt ist (immer sichtbar, nicht nur als Tooltip). */
  note?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="swrow">
      <div className="sw-l">
        {icon && <Icon name={icon} size={24} />}
        <div className="sw-t">
          <span id={`${id}-l`}>{label}</span>
          {help && (
            <span id={`${id}-h`} className="help">
              {help}
            </span>
          )}
          {note && (
            <span id={`${id}-n`} className="help">
              {note}
            </span>
          )}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        className="swt"
        aria-checked={checked}
        aria-labelledby={`${id}-l`}
        aria-describedby={
          [help && `${id}-h`, note && `${id}-n`].filter(Boolean).join(" ") || undefined
        }
        aria-disabled={disabled || undefined}
        onClick={() => !disabled && onChange(!checked)}
      />
    </div>
  );
}
