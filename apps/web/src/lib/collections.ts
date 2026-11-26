import type { Key } from "@hysocial/i18n";
import type { EditError, MediaItem, Visibility } from "./media.ts";

/** Grenzen wie die API (apps/api/src/collections.ts, share/domain.ts); die Oberfläche darf nie mehr senden als der Server nimmt. */
export const COLLECTION_TITLE_MAX = 200;
export const COLLECTION_DESCRIPTION_MAX = 5000;
export const MAX_ITEMS = 500;
export const MAX_TAGS = 10;
export const TAG_MAX = 40;
const MAX_ORIGINS = 20;
const ORIGIN_MAX = 255;

// ---------- Reihenfolge ----------

/** Tauscht den Eintrag mit dem Nachbarn; am Rand bleibt die Liste dieselbe (gleiche Referenz). */
export function move<T>(
  list: readonly T[],
  index: number,
  dir: -1 | 1,
): { list: T[]; index: number } {
  const to = index + dir;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length)
    return { list: list as T[], index };
  const next = [...list];
  [next[index], next[to]] = [next[to]!, next[index]!];
  return { list: next, index: to };
}

/** Hängt neue Einträge hinten an: ohne Duplikate (nach id) und höchstens `max` insgesamt. */
export function addItems<T extends { id: string }>(
  list: readonly T[],
  picked: readonly T[],
  max = MAX_ITEMS,
): { list: T[]; added: T[] } {
  const seen = new Set(list.map((i) => i.id));
  const added: T[] = [];
  for (const p of picked) {
    if (list.length + added.length >= max) break;
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    added.push(p);
  }
  return { list: [...list, ...added], added };
}

/** Wie collectionShows der API: sieht ein Besucher diesen Beitrag in der Sammlung nicht? Private Sammlungen markieren nichts. */
export function hiddenFromVisitors(
  collection: Visibility,
  item: { visibility: Visibility; status: string },
): boolean {
  if (collection === "private") return false;
  const shown =
    item.visibility === "public" || (collection === "unlisted" && item.visibility === "unlisted");
  return !shown || item.status !== "ready";
}

export type CollectionField = "title" | "description";

export function validateCollection(v: {
  title: string;
  description: string;
}): Partial<Record<CollectionField, EditError>> {
  const out: Partial<Record<CollectionField, EditError>> = {};
  if (!v.title.trim()) out.title = { key: "collection.errorTitleRequired" };
  else if (v.title.trim().length > COLLECTION_TITLE_MAX)
    out.title = { key: "collection.errorTitleLong", params: { max: COLLECTION_TITLE_MAX } };
  if (v.description.trim().length > COLLECTION_DESCRIPTION_MAX)
    out.description = {
      key: "collection.errorDescriptionLong",
      params: { max: COLLECTION_DESCRIPTION_MAX },
    };
  return out;
}

// ---------- Tags (wie normalizeTag/normalizeTags in apps/api/src/share/domain.ts) ----------

const TAG = /^[\p{L}\p{N}-]{1,40}$/u;

/** Exakt die Regel der API: NFC, klein, Leerraum zu "-"; null, wenn das Ergebnis kein gültiger Tag ist. */
export function normalizeTag(raw: string): string | null {
  const t = raw.normalize("NFC").toLowerCase().normalize("NFC").trim().replace(/\s+/gu, "-");
  return TAG.test(t) ? t : null;
}

/** Eingabe zu einem Tag, den die API annimmt: erst unzulässige Zeichen entfernen, dann normalizeTag. */
export function cleanTag(raw: string): { tag: string } | { error: "empty" | "long" } {
  const kept = raw.replace(/[^\p{L}\p{N}\s-]/gu, "");
  const t = normalizeTag(kept);
  if (t) return { tag: t };
  return {
    error: kept.normalize("NFC").trim().replace(/\s+/gu, "-").length > TAG_MAX ? "long" : "empty",
  };
}

export type AddTagsResult = {
  tags: string[];
  added: { tag: string; from: string }[];
  duplicates: string[];
  /** Eingaben, aus denen kein Tag wurde; bleiben im Feld stehen. */
  rest: string;
  error: "empty" | "long" | null;
  full: boolean;
};

/** Übernimmt kommagetrennten Text: gültige Tags (ohne Duplikate, höchstens `max`), ungültige bleiben als Rest. */
export function addTags(current: readonly string[], text: string, max = MAX_TAGS): AddTagsResult {
  const res: AddTagsResult = {
    tags: [...current],
    added: [],
    duplicates: [],
    rest: "",
    error: null,
    full: false,
  };
  const rest: string[] = [];
  for (const piece of text.split(",").map((p) => p.trim())) {
    if (!piece) continue;
    const c = cleanTag(piece);
    if ("error" in c) {
      res.error ??= c.error;
      rest.push(piece);
    } else if (res.tags.includes(c.tag)) res.duplicates.push(c.tag);
    else if (res.tags.length >= max) res.full = true;
    else {
      res.tags.push(c.tag);
      res.added.push({ tag: c.tag, from: piece });
    }
  }
  res.rest = rest.join(", ");
  return res;
}

// ---------- Erlaubte Ursprünge (wie parseEmbedOrigins in apps/api/src/share/domain.ts) ----------

const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
// https://host[:port], optional "*."-Präfix (dann mind. zwei weitere Labels); http nur für localhost.
const ORIGIN = new RegExp(
  `^(?:https://(?:\\*\\.(?=${LABEL}\\.))?${LABEL}(?:\\.${LABEL})*|http://localhost)(?::([0-9]{1,5}))?$`,
);

export type OriginError = {
  line: number;
  value: string;
  key: Extract<Key, `share.origin${string}`>;
};

function originProblem(raw: string): OriginError["key"] | null {
  const v = raw.toLowerCase();
  if (v === "*") return "share.originWildcard";
  if (/[\s;,]/.test(v) || !/^https?:\/\//.test(v)) return "share.originInvalid";
  const m = ORIGIN.exec(v);
  if (m)
    return m[1] !== undefined && (Number(m[1]) < 1 || Number(m[1]) > 65535)
      ? "share.originInvalid"
      : null;
  if (v.startsWith("http://")) return "share.originNotHttps";
  const host = v.slice("https://".length);
  if (/[/?#]/.test(host)) return "share.originPath";
  if (host.includes("*") && !/^\*\.[^*]*$/.test(host)) return "share.originWildcard";
  return "share.originInvalid";
}

/**
 * Eine Adresse je Zeile: gültige (kleingeschrieben, ohne Duplikate) und die Fehler je Zeile.
 * Leere Zeilen zählen nicht; mehr als 20 Adressen oder über 255 Zeichen lehnt auch der Server ab.
 */
export function parseOrigins(text: string): { origins: string[]; errors: OriginError[] } {
  const origins = new Set<string>();
  const errors: OriginError[] = [];
  text.split(/\r\n|\r|\n/).forEach((raw, i) => {
    const value = raw.trim();
    if (!value) return;
    const key =
      value.length > ORIGIN_MAX
        ? "share.originInvalid"
        : (originProblem(value) ??
          (!origins.has(value.toLowerCase()) && origins.size >= MAX_ORIGINS
            ? "share.originInvalid"
            : null));
    if (key) errors.push({ line: i + 1, value, key });
    else origins.add(value.toLowerCase());
  });
  return { origins: [...origins], errors };
}

// ---------- API-Formen (apps/api/src/collections.ts) ----------

export type CollectionRow = {
  id: string;
  publicId: string;
  title: string;
  description: string;
  visibility: Visibility;
  itemCount: number;
  /** Bis zu vier Vorschau-URLs der ersten Beiträge, nur in der Verwaltungsliste. */
  covers?: string[];
  createdAt: string;
  updatedAt: string;
};
export type CollectionItem = Pick<
  MediaItem,
  "id" | "publicId" | "type" | "title" | "previewUrl" | "visibility" | "status"
>;
export type CollectionDetail = CollectionRow & { items: CollectionItem[] };

/** Alle drei Stufen, die eine Sammlung kennt (kein Passwort). */
export const COLLECTION_VISIBILITIES = ["public", "unlisted", "private"] as const;

/** Dieselbe Reihenfolge der Beitrags-IDs? */
export const sameOrder = (a: readonly { id: string }[], b: readonly { id: string }[]) =>
  a.length === b.length && a.every((x, i) => x.id === b[i]!.id);
