import { createHmac } from "node:crypto";
import { isLocale, pickLocale, type Locale } from "@hysocial/i18n";
import type { FeedData, FeedSite } from "./feed.ts";
import { relUrl, type MediaType } from "./media.ts";
import { feedApiUrl, type FeedPage, type MosaicFilter } from "./mosaic.ts";
import type { NoteData, NotePage } from "./notes.ts";
import type { StreamPage } from "./stream.ts";
import {
  listUrl,
  searchApiUrl,
  type PublicCollection,
  type PublicCollectionEntry,
  type PublicDetail,
  type PublicItem,
  type PublicPage,
} from "./public.ts";
import { parseTheme, type Theme } from "./settings.ts";

const API_URL = process.env.API_URL ?? "http://127.0.0.1:3001";
const fallback: Locale = isLocale(process.env.DEFAULT_LOCALE) ? process.env.DEFAULT_LOCALE : "de";

const MAX_LIST_PAGES = 10_000;

export const SOURCE_URL = "https://github.com/gh-samk/hysocial";

type Ctx = { request: Request; url: URL };

/** ?lang= vor Browsersprache vor Instanz-Standard. Kein Cookie: die Wahl merkt sich der Browser in localStorage. */
export function localeOf({ request, url }: Ctx): Locale {
  const q = url.searchParams.get("lang");
  return isLocale(q) ? q : pickLocale(request.headers.get("accept-language"), fallback);
}

/** Serverseitiger API-Aufruf mit Cookie des Besuchers; null bei Netzfehler. */
async function api(
  path: string,
  cookie?: string | null,
  headers: Record<string, string> = {},
): Promise<Response | null> {
  try {
    return await fetch(new URL(path, API_URL), {
      headers: { ...(cookie ? { cookie } : {}), ...headers },
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    return null;
  }
}

export type Me = { name: string; email: string; csrf: string };

/** "none" = nicht angemeldet, "error" = API nicht erreichbar oder 5xx. */
export async function getMe(request: Request): Promise<Me | "none" | "error"> {
  const res = await api("/api/auth/me", request.headers.get("cookie"));
  if (!res) return "error";
  if (res.status >= 500) return "error"; // API-Fehler ist keine abgelaufene Sitzung
  return res.ok ? ((await res.json()) as Me) : "none";
}

export async function setupNeeded(): Promise<boolean> {
  const res = await api("/api/setup-status");
  return res?.ok ? ((await res.json()) as { benoetigtSetup: boolean }).benoetigtSetup : false;
}

export async function resetAvailable(): Promise<boolean> {
  const res = await api("/api/auth/config");
  return res?.ok ? ((await res.json()) as { resetAvailable: boolean }).resetAvailable : false;
}

/** Für /admin: Weiterleitung zum Login ohne Sitzung; bei nicht erreichbarer API wird die Shell mit Fehlerhinweis gezeigt. */
export async function adminGuard(
  ctx: Ctx,
): Promise<{ redirect: string } | { locale: Locale; me: Me | null }> {
  const me = await getMe(ctx.request);
  const locale = localeOf(ctx);
  if (me === "none") {
    const had = /(^|;\s*)(__Host-)?session=/.test(ctx.request.headers.get("cookie") ?? "");
    return { redirect: `/login?lang=${locale}${had ? "&status=expired" : ""}` };
  }
  return { locale, me: me === "error" ? null : me };
}

/** Größtes erlaubtes Upload-Maß; die API erzwingt dasselbe aus MAX_UPLOAD_MB (Standard wie packages/config). */
export const maxUploadBytes = () => (Number(process.env.MAX_UPLOAD_MB) || 4096) * 1024 * 1024;

/** Größtes erlaubtes Importarchiv; die API erzwingt dasselbe aus MAX_IMPORT_MB (Standard wie packages/config). */
export const maxImportBytes = () => (Number(process.env.MAX_IMPORT_MB) || 20_480) * 1024 * 1024;

/** Öffentliche Adresse für Beitragslinks: APP_URL, nie der Host-Header (Plan E11); ohne APP_URL der eigene Ursprung. */
export const appOrigin = (url: URL) => {
  try {
    return new URL(process.env.APP_URL ?? "").origin;
  } catch {
    return url.origin;
  }
};

type Got<T> = { status: number; data: T | null };

async function apiJson<T>(
  path: string,
  cookie?: string | null,
  headers?: Record<string, string>,
): Promise<Got<T>> {
  const res = await api(path, cookie, headers);
  if (!res) return { status: 0, data: null };
  return { status: res.status, data: res.ok ? ((await res.json()) as T) : null };
}

/** Abruf der Verwaltungs-API mit dem Cookie des Besuchers; status 0 = API nicht erreichbar, data nur bei 2xx. */
export const adminGet = <T>(request: Request, path: string) =>
  apiJson<T>(path, request.headers.get("cookie"));

/** Absolute Adresse für Meta-Tags und Sitemap: nur APP_URL (nie der Host-Header); null, wenn sie fehlt oder ungültig ist. */
export const siteOrigin = (): string | null => {
  try {
    return new URL(process.env.APP_URL ?? "").origin;
  } catch {
    return null;
  }
};

/** Nur das Freigabe-Cookie dieses Beitrags geht an die API, nie die Sitzung. */
export function unlockCookieOf(cookieHeader: string | null, publicId: string): string | undefined {
  const names = new Set([`__Host-unlock-${publicId}`, `unlock-${publicId}`]);
  const own = (cookieHeader ?? "")
    .split(";")
    .map((c) => c.trim())
    .filter((c) => names.has(c.split("=")[0]!));
  return own.length ? own.join("; ") : undefined;
}

/**
 * Meldet einen Seitenaufruf an die API (nur Zählung, ohne Warten und ohne Folgen bei Fehlern). Der User-Agent geht
 * nur zur Bot-Prüfung mit und wird nicht gespeichert; das Cookie dient der API zur Besitzer- und Freigabe-Prüfung.
 * Ohne User-Agent wird nicht gezählt. Die API entscheidet über Sichtbarkeit, Besitzer, Bot und den Statistik-Schalter.
 * x-forwarded-for geht mit, damit die API denselben Besucher (IP + User-Agent) innerhalb von 30 Minuten nur einmal
 * zählt; sie bildet daraus einen flüchtigen Schlüssel im Arbeitsspeicher und speichert nichts davon.
 */
export function countView(
  request: Request,
  publicId: string,
  kind: "media" | "note" = "media",
): void {
  const origin = siteOrigin();
  const secret = process.env.SESSION_SECRET;
  const ua = request.headers.get("user-agent");
  if (request.method !== "GET" || !origin || !secret || !ua) return;
  const cookie = request.headers.get("cookie");
  const forwarded = request.headers.get("x-forwarded-for");
  const path = kind === "note" ? "hit-note" : "hit";
  fetch(new URL(`/api/internal/${path}/${encodeURIComponent(publicId)}`, API_URL), {
    method: "POST",
    headers: {
      origin, // die API verlangt bei POST den eigenen Ursprung (CSRF)
      "x-internal": createHmac("sha256", secret).update("stats").digest("hex"),
      "user-agent": ua,
      ...(forwarded ? { "x-forwarded-for": forwarded } : {}),
      ...(cookie ? { cookie } : {}),
    },
    signal: AbortSignal.timeout(3000),
  }).catch(() => {});
}

export const publicList = (type: MediaType, cursor?: string | null) =>
  apiJson<PublicPage>(listUrl(type, cursor));

/** 200 nur, wenn die API den Beitrag zeigt; jeder andere Grund (unbekannt, Passwort, privat) kommt als 404. */
export const publicDetail = (request: Request, publicId: string) =>
  apiJson<PublicDetail>(
    `/api/public/media/${encodeURIComponent(publicId)}`,
    unlockCookieOf(request.headers.get("cookie"), publicId),
  );

const ALL_TTL_MS = 60_000;
let allCache: { at: number; items: PublicItem[] } | null = null;
/** Für Tests: der Sitemap-Cache gilt je Prozess. */
export const clearPublicAllCache = () => {
  allCache = null;
};

/**
 * Alle öffentlichen Beiträge für die Sitemap, seitenweise; null bei Fehler. 60 s im Prozess gemerkt, damit jeder
 * Abruf der Sitemap nicht alle Seiten der API durchläuft. shortcut: je Prozess, ohne Invalidierung beim Veröffentlichen.
 */
export async function publicAll(): Promise<PublicItem[] | null> {
  if (allCache && Date.now() - allCache.at < ALL_TTL_MS) return allCache.items;
  const items = await fetchAll();
  if (items) allCache = { at: Date.now(), items };
  return items;
}

async function fetchAll(): Promise<PublicItem[] | null> {
  const items: PublicItem[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < MAX_LIST_PAGES; i++) {
    const res: Got<PublicPage> = await apiJson<PublicPage>(
      `/api/public/media${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    if (!res.data) return null;
    items.push(...res.data.items);
    cursor = res.data.nextCursor;
    if (!cursor) return items;
  }
  return null; // shortcut: Obergrenze gegen Endlosschleifen (10.000 Seiten à 24), bei mehr Beiträgen die API um größere Seiten erweitern
}

export const publicCollections = () =>
  apiJson<{ items: PublicCollectionEntry[] }>("/api/public/collections");

export const publicCollection = (publicId: string, cursor?: string | null) =>
  apiJson<PublicCollection>(
    `/api/public/collections/${encodeURIComponent(publicId)}${cursor ? `?${new URLSearchParams({ cursor })}` : ""}`,
  );

/** Das Such-Rate-Limit zählt je IP: ohne die Besucher-Adresse teilten sich alle Besucher die des Servers. */
/** Letzter X-Forwarded-For-Eintrag (hängt Caddy an); ohne Header keiner. */
export const visitorIp = (request: Request): Record<string, string> => {
  const ip = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return ip ? { "x-forwarded-for": ip } : {};
};

export const publicSearch = (request: Request, q: string, cursor?: string | null) =>
  apiJson<PublicPage>(searchApiUrl(q, cursor), null, visitorIp(request));

export const publicTag = (tag: string, cursor?: string | null) =>
  apiJson<PublicPage>(
    `/api/public/tags/${encodeURIComponent(tag)}${cursor ? `?${new URLSearchParams({ cursor })}` : ""}`,
  );

export const publicSite = () => apiJson<FeedSite>("/api/public/site");

export type SiteInfo = {
  title?: string;
  theme?: Theme;
  description?: string;
  /** Pfad des Profilbilds (Podcast-Cover der Instanz), ohne Ursprung. */
  coverUrl?: string;
  notesEnabled: boolean;
  /** Instanz-Schalter: Videos im Feed starten stumm von selbst (Standard an). */
  autoplay: boolean;
  /** Nur gesetzt, wenn /api/public/site nicht antwortet: die Schalter sind dann unbekannt, nicht "aus". */
  down?: true;
};

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** Kopf-Daten aus /api/public/site: leere Texte und unbekannte Farbwelt fallen weg (dann gelten Rückfälle). */
export const parseSiteInfo = (
  d: {
    title?: unknown;
    theme?: unknown;
    description?: unknown;
    coverUrl?: unknown;
    notesEnabled?: unknown;
    autoplay?: unknown;
  } | null,
): SiteInfo => {
  const cover = text(d?.coverUrl);
  return {
    title: text(d?.title),
    theme: parseTheme(d?.theme),
    description: text(d?.description),
    coverUrl: cover && relUrl(cover),
    notesEnabled: d?.notesEnabled === true,
    autoplay: d?.autoplay !== false,
  };
};

const siteInfos = new WeakMap<Request, Promise<SiteInfo>>();

/** Titel und Farbwelt der Instanz; ein Abruf je Seitenaufruf (Layouts und Seite teilen ihn). API-Ausfall: leer, mit `down`. */
export function siteInfo(request: Request): Promise<SiteInfo> {
  let p = siteInfos.get(request);
  if (!p) {
    p = apiJson<Parameters<typeof parseSiteInfo>[0]>("/api/public/site").then((r) => ({
      ...parseSiteInfo(r.data),
      ...(r.data === null && { down: true as const }),
    }));
    siteInfos.set(request, p);
  }
  return p;
}

/** Feed-Einträge (public + ready, höchstens 50); status 404 bei unbekannter oder nicht öffentlicher Sammlung. */
export const publicFeedItems = (params: { type?: MediaType; collection?: string }) =>
  apiJson<FeedData>(`/api/public/feed-items?${new URLSearchParams(params)}`);

/** Eine Seite des gemischten Feeds für das Mosaik (Medien, bei aktivem Bereich auch Gedanken). */
export const publicFeedPage = (filter: MosaicFilter, cursor?: string | null) =>
  apiJson<FeedPage>(feedApiUrl(filter, cursor));

/**
 * Eine Seite des Feeds; mit `start` (nur ohne Cursor) beginnt sie in der API bei diesem Beitrag (`?around=`, ein Abruf).
 * Bewusst begrenzt: neuere Beiträge davor fehlen, Rückwärts-Blättern geht nur bis zum Startbeitrag; /feed ohne start zeigt alles.
 * Unbekannt oder nicht sichtbar: normale erste Seite.
 */
export const publicStream = (
  filter: MosaicFilter,
  cursor?: string | null,
  start?: string | null,
): Promise<Got<StreamPage>> =>
  apiJson<StreamPage>(feedApiUrl(filter, cursor, cursor ? null : start));

/**
 * Daten einer Feed-Seite (/feed, /reels, /videos, /images) samt Status: ungültiger Cursor 400, API-Ausfall 503, dann noindex.
 * ?start= ist nie indexierbar (jede Kachel verlinkt darauf), daher ebenfalls noindex per Kopfzeile.
 */
export async function loadFeed(
  page: { url: URL; response: { status?: number; headers: Headers } },
  filter: MosaicFilter,
) {
  const param = page.url.searchParams.get("start") ?? "";
  const start = /^[\w-]{1,64}$/.test(param) ? param : null;
  const res = await publicStream(filter, page.url.searchParams.get("cursor"), start);
  if (!res.data) page.response.status = res.status === 400 ? 400 : 503;
  if (!res.data || start) page.response.headers.set("x-robots-tag", "noindex");
  return { res, start };
}

const cursorQuery = (cursor?: string | null) =>
  cursor ? `?${new URLSearchParams({ cursor })}` : "";

/** Öffentliche Gedanken (404, wenn der Bereich aus ist). */
export const publicNotes = (cursor?: string | null) =>
  apiJson<NotePage>(`/api/public/notes${cursorQuery(cursor)}`);

/** Alle Gedanken des Besitzers (Verwaltungs-API, mit Cookie). */
export const adminNotes = (request: Request, cursor?: string | null) =>
  adminGet<NotePage>(request, `/api/notes${cursorQuery(cursor)}`);

/** 200 nur für öffentliche und Link-Gedanken bei aktivem Bereich; alles andere kommt als 404. */
export const publicNote = (publicId: string) =>
  apiJson<NoteData & { visibility: "public" | "unlisted" }>(
    `/api/public/notes/${encodeURIComponent(publicId)}`,
  );

/** Neueste öffentliche Gedanken für RSS und Sitemap (404, wenn der Bereich aus ist). */
export const publicNoteItems = () =>
  apiJson<{ items: (NoteData & { updatedAt: string })[] }>("/api/public/note-items");
