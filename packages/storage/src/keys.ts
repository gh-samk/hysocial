export const VARIANTS = ["original", "thumb", "display", "web", "poster", "cover", "feed"] as const;
export type Variant = (typeof VARIANTS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EXT = /^[a-z0-9]{1,5}$/;
/** Einzige erlaubte Schlüsselform; der Local-Adapter prüft jeden Schlüssel dagegen. */
export const KEY = new RegExp(
  `^media/${UUID.source.slice(1, -1)}/(${VARIANTS.join("|")})\\.[a-z0-9]{1,5}$`,
);

export const isVariant = (v: string): v is Variant => (VARIANTS as readonly string[]).includes(v);

/** Schlüssel nur aus serverseitiger UUID, Varianten-Whitelist und Endung; nie aus Nutzereingabe. */
export function storageKey(mediaId: string, variant: Variant, ext: string): string {
  if (!UUID.test(mediaId)) throw new Error("invalid_media_id");
  if (!isVariant(variant)) throw new Error("invalid_variant");
  if (!EXT.test(ext)) throw new Error("invalid_ext");
  return `media/${mediaId}/${variant}.${ext}`;
}
