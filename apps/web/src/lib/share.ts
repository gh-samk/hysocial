import type { MediaType } from "./media.ts";

/** Standardgrößen des iframe (Design-Spezifikation M2 4.6); apps/api/src/share/oembed.ts führt dieselben Maße. */
export const EMBED_SIZE = {
  video: { width: 560, height: 315 },
  reel: { width: 315, height: 560 },
  image: { width: 560, height: 420 },
  podcast: { width: 560, height: 200 },
} as const satisfies Record<MediaType, { width: number; height: number }>;

const escapeAttr = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** iframe-Code für einen Beitrag; src und title werden als Attributwerte escaped, kein allow-Attribut. */
export function embedCode(o: {
  origin: string;
  publicId: string;
  type: MediaType;
  title: string;
}): string {
  const { width, height } = EMBED_SIZE[o.type];
  const attrs = [
    ["src", `${o.origin}/embed/${o.publicId}`],
    ["title", o.title],
    ["width", String(width)],
    ["height", String(height)],
    ["loading", "lazy"],
  ];
  return `<iframe ${attrs.map(([k, v]) => `${k}="${escapeAttr(v!)}"`).join(" ")} allowfullscreen></iframe>`;
}
