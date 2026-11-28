import type { Key } from "@hysocial/i18n";

export const MEDIA_TYPES = ["image", "reel", "video", "podcast"] as const;
export const VISIBILITIES = ["public", "unlisted", "password", "private"] as const;
export const STATUSES = ["uploading", "processing", "ready", "failed"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];
export type Visibility = (typeof VISIBILITIES)[number];
export type MediaStatus = (typeof STATUSES)[number];

/** Antwort von GET /api/media (adminView in apps/api/src/media/routes.ts); Datumsfelder kommen als ISO-Text. */
export type MediaItem = {
  id: string;
  publicId: string;
  type: MediaType;
  title: string | null;
  description: string | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  sizeBytes: number | null;
  visibility: Visibility;
  hasPassword: boolean;
  status: MediaStatus;
  error: string | null;
  previewUrl: string | null;
  createdAt: string;
  publishedAt: string | null;
  season: number | null;
  episode: number | null;
  explicit: boolean;
  /** Titelbild von Video und Reel: "custom" = eigenes Bild, sonst automatisch aus dem Video. */
  posterSource: "auto" | "custom";
  createdVia: "user" | "ai";
  /** Herkunft samt Schlüsselname (auch nach Widerruf); tokenName fehlt, wenn kein Schlüssel verknüpft ist. */
  createdBy: { via: "user" | "ai"; tokenName?: string | null };
  /** KI-Entwurf: von einem Agenten angelegt und noch privat. */
  draft: boolean;
  /** Nur in der Einzelabfrage (GET /api/media/:id), nicht in der Liste. */
  tags?: string[];
};
/** draftCount: alle KI-Entwürfe der Instanz (nicht nur die geladene Seite), nur in der Verwaltungsliste. */
/** Einträge je Seite der Verwaltungsliste (die API liefert genau so viele). */
export const ADMIN_PAGE = 20;
export type MediaPage = {
  items: MediaItem[];
  nextCursor: string | null;
  draftCount?: number;
  /** Treffer insgesamt (alle Seiten), nur von der Verwaltungsliste. */
  total?: number;
};
export type MediaFile = {
  variant: string;
  mime: string;
  width: number | null;
  height: number | null;
  url: string;
};

/** Grenzen der Oberfläche; der Server erlaubt mehr (200 / 5000), die Oberfläche ist strenger. */
export const TITLE_MAX = 120;
export const DESCRIPTION_MAX = 2000;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 256;
export const POLL_MS = 5000;

const STATUS_KEYS = {
  uploading: "media.statusUploading",
  processing: "media.statusProcessing",
  ready: "media.statusReady",
  failed: "media.statusFailed",
} as const satisfies Record<MediaStatus, Key>;
export const statusKey = (s: MediaStatus): Key => STATUS_KEYS[s];

const VISIBILITY_KEYS = {
  public: "visibility.public",
  unlisted: "visibility.unlisted",
  password: "visibility.password",
  private: "visibility.private",
} as const satisfies Record<Visibility, Key>;
export const visibilityKey = (v: Visibility): Key => VISIBILITY_KEYS[v];

const VISIBILITY_HELP_KEYS = {
  public: "visibility.publicHelp",
  unlisted: "visibility.unlistedHelp",
  password: "visibility.passwordHelp",
  private: "visibility.privateHelp",
} as const satisfies Record<Visibility, Key>;
export const visibilityHelpKey = (v: Visibility): Key => VISIBILITY_HELP_KEYS[v];

const TYPE_KEYS = {
  image: "media.typeImage",
  reel: "media.typeReel",
  video: "media.typeVideo",
  podcast: "media.typePodcast",
} as const satisfies Record<MediaType, Key>;
export const typeKey = (t: MediaType): Key => TYPE_KEYS[t];

/** Fehlertext zu media.error (Codes des Workers); ohne Code der allgemeine Hinweis. */
export function errorKey(error: string | null): Key {
  if (error === null) return "media.statusFailedHint";
  if (error === "unsupported") return "media.errorUnsupported";
  if (error === "corrupt") return "media.errorCorrupt";
  return "media.errorProcessing";
}

/** Bei fremdem Format oder beschädigter Datei hilft ein erneuter Lauf nicht. */
export const canRetryProcessing = (error: string | null) =>
  error !== "unsupported" && error !== "corrupt";

export const ratioVar = (t: MediaType) => `var(--ratio-${t})`;

/** Nachladen nur, solange etwas noch nicht fertig verarbeitet ist. */
export const shouldPoll = (items: Pick<MediaItem, "status">[]) =>
  items.some((i) => i.status === "uploading" || i.status === "processing");

/** Datei-URLs der API sind absolut (APP_URL); im Browser reicht der Pfad, damit Cookies sicher mitgehen. */
export function relUrl(url: string): string {
  const u = new URL(url, "http://x");
  return u.pathname + u.search;
}

/** Datei-URL für die Embed-Seite: `e=1` sagt der Datei-Route, dass hier nicht gezählt wird. */
export function embedUrl(url: string): string {
  const u = new URL(url, "http://x");
  u.searchParams.set("e", "1");
  return u.pathname + u.search;
}

/**
 * Erste Seite frisch laden, ohne weiter geladene Seiten zu verlieren: Einträge der frischen Seite ersetzen
 * gleiche IDs; ältere, schon geladene Einträge bleiben, gelöschte der ersten Seite verschwinden.
 */
export function mergeFirstPage(current: MediaPage, fresh: MediaPage): MediaPage {
  const last = fresh.items[fresh.items.length - 1];
  if (!last || fresh.nextCursor === null) return fresh;
  const freshIds = new Set(fresh.items.map((i) => i.id));
  const older = current.items.filter(
    (i) => !freshIds.has(i.id) && Date.parse(i.createdAt) <= Date.parse(last.createdAt),
  );
  return {
    items: [...fresh.items, ...older],
    nextCursor: older.length ? current.nextCursor : fresh.nextCursor,
  };
}

const RANK: Record<Visibility, number> = { public: 0, unlisted: 1, password: 2, private: 3 };
/** Hinweis "gilt sofort" nur beim Wechsel zu einer restriktiveren Stufe. */
export const isRestrictive = (from: Visibility, to: Visibility) => RANK[to] > RANK[from];

export type EditValues = {
  title: string;
  description: string;
  visibility: Visibility;
  password: string;
  tags: string[];
  /** Zahlfelder als Text; leer = nicht gesetzt. */
  season: string;
  episode: string;
  explicit: boolean;
};
export type EditSaved = Pick<MediaItem, "visibility" | "hasPassword">;
export type EditField = "title" | "description" | "password" | "season" | "episode";
export type EditError = { key: Key; params?: Record<string, number> };

/** Passwortregel zur Sichtbarkeit: nur bei "password"; bereits gesetztes Passwort darf leer bleiben (behalten). */
export function passwordProblem(v: EditValues, saved: EditSaved): Key | null {
  if (v.visibility !== "password") return null;
  if (v.password === "")
    return saved.visibility === "password" && saved.hasPassword
      ? null
      : "visibility.passwordRequired";
  if (v.password.length < PASSWORD_MIN) return "visibility.passwordShort";
  if (v.password.length > PASSWORD_MAX) return "errors.passwordLong";
  return null;
}

export const EPISODE_MAX = 9999;
/** Staffel/Folge: leer ist erlaubt, sonst eine ganze Zahl 1–9999 (wie PATCH /api/media/:id). */
export const numberValid = (s: string) =>
  s.trim() === "" || (/^\d{1,4}$/.test(s.trim()) && Number(s) >= 1 && Number(s) <= EPISODE_MAX);

export function validateEdit(
  v: EditValues,
  saved: EditSaved,
): Partial<Record<EditField, EditError>> {
  const out: Partial<Record<EditField, EditError>> = {};
  if (v.title.trim().length > TITLE_MAX)
    out.title = { key: "media.errorTitleLong", params: { max: TITLE_MAX } };
  if (v.description.trim().length > DESCRIPTION_MAX)
    out.description = { key: "media.errorDescriptionLong", params: { max: DESCRIPTION_MAX } };
  const pw = passwordProblem(v, saved);
  if (pw) out.password = { key: pw };
  if (!numberValid(v.season)) out.season = { key: "episode.errorNumber" };
  if (!numberValid(v.episode)) out.episode = { key: "episode.errorNumber" };
  return out;
}

const toNumber = (s: string) => (s.trim() === "" ? null : Number(s));

/**
 * Körper für PATCH /api/media/:id; ein Passwort geht nur mit Stufe "password" und nur, wenn eines eingegeben wurde.
 * Staffel, Folge und Explicit nur bei Podcast (andere Typen lehnt der Server ab).
 */
export function buildPatch(v: EditValues, type: MediaType) {
  return {
    title: v.title,
    description: v.description,
    visibility: v.visibility,
    tags: v.tags,
    ...(v.visibility === "password" && v.password ? { password: v.password } : {}),
    ...(type === "podcast"
      ? { season: toNumber(v.season), episode: toNumber(v.episode), explicit: v.explicit }
      : {}),
  };
}

type EditBase = Pick<
  MediaItem,
  "title" | "description" | "visibility" | "season" | "episode" | "explicit" | "tags"
>;

/** Formularwerte, die zum gespeicherten Stand gehören. */
export const editValuesOf = (item: EditBase): EditValues => ({
  title: item.title ?? "",
  description: item.description ?? "",
  visibility: item.visibility,
  password: "",
  tags: item.tags ?? [],
  season: item.season?.toString() ?? "",
  episode: item.episode?.toString() ?? "",
  explicit: item.explicit,
});

/** Der Server liefert Tags alphabetisch, die Eingabe hat ihre eigene Reihenfolge: nur der Inhalt zählt. */
const sameTags = (a: string[], b: string[]) =>
  [...a].sort().join("\n") === [...b].sort().join("\n");

export const editDirty = (v: EditValues, item: EditBase) => {
  const base = editValuesOf(item);
  return (
    v.password !== "" ||
    !sameTags(v.tags, base.tags) ||
    (["title", "description", "visibility", "season", "episode", "explicit"] as const).some(
      (k) => v[k] !== base[k],
    )
  );
};

/** Ansage des Zeichenzählers nur in Zehnerschritten (unter 10 genau), damit Screenreader nicht pro Taste sprechen. */
export const charsLeftAnnounce = (left: number) =>
  left > 10 ? Math.floor(left / 10) * 10 : Math.max(0, left);

/** Auswahl "Status" der Beitragsliste: eine Sichtbarkeit oder ein Verarbeitungszustand (die API kennt beides getrennt). */
export const LIST_STATUSES = [...VISIBILITIES, "processing", "failed"] as const;
export type ListStatus = (typeof LIST_STATUSES)[number];
export const listStatusKey = (s: ListStatus): Key =>
  s === "processing" || s === "failed" ? statusKey(s) : visibilityKey(s);

export type ListFilter = { type: MediaType | ""; status: ListStatus | ""; q: string; ai: boolean };
export const NO_FILTER: ListFilter = { type: "", status: "", q: "", ai: false };
export const isFiltered = (f: ListFilter) =>
  f.type !== "" || f.status !== "" || f.q.trim() !== "" || f.ai;

/** Abfrage für GET /api/media. */
export function listUrl(f: ListFilter, cursor?: string | null): string {
  const p = new URLSearchParams();
  if (f.type) p.set("type", f.type);
  if (f.status === "processing" || f.status === "failed") p.set("status", f.status);
  else if (f.status) p.set("visibility", f.status);
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.ai) p.set("created_via", "ai");
  if (cursor) p.set("cursor", cursor);
  return `/api/media?${p}`;
}
