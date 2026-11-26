import type { EditError } from "./media.ts";

/** Farbwelten wie `themes` in packages/db (die API prüft dieselbe Liste); `standard` ist der Rückfall. */
export const THEMES = ["standard", "warm", "kontrast"] as const;
export type Theme = (typeof THEMES)[number];
export const parseTheme = (v: unknown): Theme | undefined => THEMES.find((t) => t === v);

/** Grenze wie PATCH /api/settings/site (apps/api/src/share/profile.ts). */
export const NAME_MAX = 120;

/** Grenzen wie PATCH /api/settings/site (apps/api/src/share/profile.ts). */
export const BIO_MAX = 300;
export const LINK_LABEL_MAX = 40;
export const LINKS_MAX = 2;

export type LinkValue = { url: string; label: string };

/** Inhaltsarten: Schlüssel in /api/settings/site, Symbol, Name und Hilfetext. */
export const TYPE_SWITCHES = [
  ["imagesEnabled", "image", "mosaic.chipImages", "types.imageHelp"],
  ["reelsEnabled", "reel", "mosaic.chipReels", "types.reelHelp"],
  ["videosEnabled", "video", "mosaic.chipVideos", "types.videoHelp"],
  ["podcastsEnabled", "podcast", "mosaic.chipPodcasts", "types.podcastHelp"],
  ["notesEnabled", "note", "mosaic.chipNotes", "types.noteHelp"],
] as const;
export type TypeKey = (typeof TYPE_SWITCHES)[number][0];

export type InstanceValues = {
  title: string;
  language: "de" | "en";
  theme: Theme;
  statsEnabled: boolean;
  autoplay: boolean;
  bio: string;
  links: LinkValue[];
} & Record<TypeKey, boolean>;

/** Der letzte eingeschaltete Schalter bleibt an (die API lehnt "alles aus" ebenfalls ab). */
export const isLastType = (v: InstanceValues, key: TypeKey) =>
  v[key] && TYPE_SWITCHES.every(([k]) => k === key || !v[k]);

/** Art der Adresse wie in der API (http/https mit Host ohne Zugangsdaten, mailto mit Adresse); null = ungültig. */
export function linkKind(raw: string): "web" | "mail" | null {
  const s = raw.trim();
  if (!s || s.length > 500 || /[\s\p{Cc}]/u.test(s)) return null;
  try {
    const u = new URL(s);
    if (u.protocol === "http:" || u.protocol === "https:")
      return u.hostname && !u.username && !u.password ? "web" : null;
    return u.protocol === "mailto:" && u.pathname ? "mail" : null;
  } catch {
    return null;
  }
}

/** Antwort von GET/PATCH /api/settings/site, soweit die Einstellungsseite sie braucht. */
export type SiteDto = {
  title: string;
  language: "de" | "en";
  theme: string;
  statsEnabled: boolean;
  autoplay: boolean;
  bio?: string;
  links?: { url: string; label: string | null }[];
  avatarUrl?: string | null;
} & Record<TypeKey, boolean>;

export const fromSite = (d: SiteDto): InstanceValues => ({
  title: d.title,
  language: d.language,
  theme: parseTheme(d.theme) ?? "standard",
  statsEnabled: d.statsEnabled,
  autoplay: d.autoplay,
  bio: d.bio ?? "",
  links: (d.links ?? []).map((l) => ({ url: l.url, label: l.label ?? "" })),
  imagesEnabled: d.imagesEnabled,
  reelsEnabled: d.reelsEnabled,
  videosEnabled: d.videosEnabled,
  podcastsEnabled: d.podcastsEnabled,
  notesEnabled: d.notesEnabled,
});

export const bioLength = (v: string) => [...v.trim()].length;

export const validateName = (v: string): EditError | null =>
  !v.trim()
    ? { key: "account.errorNameRequired" }
    : v.trim().length > NAME_MAX
      ? { key: "account.errorNameLong", params: { max: NAME_MAX } }
      : null;

/** Links ohne leere Zeilen, Adresse und Beschriftung getrimmt. */
export const cleanLinks = (links: LinkValue[]): LinkValue[] =>
  links
    .map((l) => ({ url: l.url.trim(), label: l.label.trim() }))
    .filter((l) => l.url !== "" || l.label !== "");

/** Nur geänderte Felder (Titel, Bio und Links getrimmt); leer, wenn nichts zu speichern ist. */
export function sitePatch(saved: InstanceValues, now: InstanceValues): Partial<InstanceValues> {
  const next = {
    ...now,
    title: now.title.trim(),
    bio: now.bio.trim(),
    links: cleanLinks(now.links),
  };
  return Object.fromEntries(
    (Object.keys(saved) as (keyof InstanceValues)[])
      .filter((k) => JSON.stringify(saved[k]) !== JSON.stringify(next[k]))
      .map((k) => [k, next[k]]),
  );
}

/** true, wenn Bio oder ein Link nicht speicherbar ist (Bio zu lang, Adresse ungültig, Beschriftung zu lang). */
export const profileInvalid = (v: Pick<InstanceValues, "bio" | "links">) =>
  bioLength(v.bio) > BIO_MAX ||
  cleanLinks(v.links).some((l) => linkKind(l.url) === null || [...l.label].length > LINK_LABEL_MAX);
