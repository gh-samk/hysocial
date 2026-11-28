import type { Key } from "@hysocial/i18n";
import type { ApiResult } from "./client.ts";
import { MEDIA_TYPES, type MediaType } from "./media.ts";

const DAY_MS = 86_400_000;
export const STATS_DAYS = 30;
export const STATS_RANGES = [7, 30, 90] as const;
export type StatsRange = (typeof STATS_RANGES)[number];
export const BACKUP_LIST_MAX = 14;
export const BACKUP_STALE_MS = 2 * DAY_MS;
const MIB = 1024 * 1024;
const BLOCK = 512;
const MAX_MANIFEST_BYTES = 16 * MIB; // wie packages/archive
const MANIFEST_NAME = "manifest.json";
const ARCHIVE_FORMAT = "hysocial-archive";
const ARCHIVE_VERSION = 1;

/** Aktion, die Re-Auth verlangen kann; `action` wird mit dem Passwort (oder ohne) wiederholt (Muster aus AccountSettings). */
export type ReauthAction = {
  title: string;
  body: string;
  action: (password?: string) => Promise<ApiResult>;
  /** `password` ist das im Dialog eingegebene (sonst undefined). */
  done: (r: ApiResult, password?: string) => void;
  /** Dialog abgebrochen: wartende Zustände der Aktion beenden. */
  cancel: () => void;
};

/** HTTP-Header tragen nur Latin-1, fetch wirft sonst: die API dekodiert per decodeURIComponent. */
export const reauthHeaders = (password?: string): Record<string, string> =>
  password ? { "x-reauth-password": encodeURIComponent(password) } : {};

// ---------- Statistik ----------

export type Day = { day: string; views: number; plays: number };
export type Metric = "views" | "plays";

/** Füllt die (lückenhafte) Tagesreihe der API auf `days` UTC-Tage bis heute auf, älteste zuerst. */
export function fillSeries(rows: readonly Day[], days = STATS_DAYS, now = new Date()): Day[] {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(now.getTime() - (days - 1 - i) * DAY_MS).toISOString().slice(0, 10);
    return byDay.get(day) ?? { day, views: 0, plays: 0 };
  });
}

export const sumSeries = (rows: readonly Day[]) =>
  rows.reduce((a, r) => ({ views: a.views + r.views, plays: a.plays + r.plays }), {
    views: 0,
    plays: 0,
  });

export const TABLE_PAGE = 7;

/** Seite `page` (ab 1, wird auf den gültigen Bereich begrenzt) einer Liste; `pages` mindestens 1. */
export function pageOf<T>(rows: readonly T[], page: number, size = TABLE_PAGE) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const at = Math.min(Math.max(1, page), pages);
  return { rows: rows.slice((at - 1) * size, at * size), page: at, pages, from: (at - 1) * size };
}

/** Anteil am Maximum (0 bis 1) je Wert; alles 0: alles 0. Rundung auf 4 Stellen reicht für Pixel. */
export function shares(values: readonly number[]): number[] {
  const max = Math.max(0, ...values);
  return values.map((v) => (max > 0 ? Math.round((v / max) * 10_000) / 10_000 : 0));
}

/** Tag mit dem höchsten Wert (bei Gleichstand der früheste); null, wenn alles 0 ist. */
export function peakOf(
  rows: readonly Day[],
  metric: Metric,
): { day: string; value: number } | null {
  let best: { day: string; value: number } | null = null;
  for (const r of rows) if (r[metric] > (best?.value ?? 0)) best = { day: r.day, value: r[metric] };
  return best;
}

// ---------- Sicherungen ----------

export type BackupItem = { createdAt: string; sizeBytes: number };

export const backupRows = <T extends BackupItem>(items: readonly T[]): T[] =>
  items.slice(0, BACKUP_LIST_MAX);

/** Neueste Sicherung (Liste: neueste zuerst) älter als zwei Tage; ohne Sicherung gilt der Leerzustand. */
export const isStale = (items: readonly BackupItem[], now = Date.now()) =>
  items[0] !== undefined && now - Date.parse(items[0].createdAt) > BACKUP_STALE_MS;

/** Antwort von POST /api/backup/run auf den Meldungstext (409 busy, sonst Fehler). */
export const backupRunFailure = ({ status, data }: ApiResult): Key =>
  status === 409 && data.error === "busy" ? "backup.runBusy" : "backup.runError";

/** Eintrag aus GET /api/backups: Ort und Kennung (Zeitstempel) ergeben den Pfad zum Herunterladen und Löschen. */
export type BackupRow = {
  id: string;
  location: "server" | "s3";
  createdAt: string;
  sizeBytes: number;
};

/** Gespeichertes Sicherungsziel (ohne Secret, `secretSet` sagt nur, ob eines gespeichert ist). */
export type BackupTargetView = {
  target: "local" | "s3";
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  accessKey: string;
  secretSet: boolean;
};

const REASON_KEYS = {
  dns: "backupLoc.reasonDns",
  auth: "backupLoc.reasonAuth",
  bucket: "backupLoc.reasonBucket",
  forbidden: "backupLoc.reasonForbidden",
  endpoint_invalid: "backupLoc.reasonEndpointInvalid",
  endpoint_private: "backupLoc.reasonEndpointPrivate",
  prefix_invalid: "backupLoc.reasonPrefixInvalid",
  secret_required: "backupLoc.secretRequired",
} as const satisfies Record<string, Key>;

/** Grund einer fehlgeschlagenen Verbindungsprüfung (apps/api/src/backup.ts) als Textschlüssel; unbekannt = "other". */
export const backupReasonKey = (reason: unknown): Key =>
  REASON_KEYS[reason as keyof typeof REASON_KEYS] ?? "backupLoc.reasonOther";

/** Antwort von POST /api/settings/backup/test (200 mit ok/reason, 400 mit error/reason, sonst Netz/Limit) auf Erfolg oder Textschlüssel. */
export function backupTestOutcome({
  status,
  data,
}: ApiResult): { ok: true } | { ok: false; key: Key } {
  if (status === 200 && data.ok === true) return { ok: true };
  if (status === 0) return { ok: false, key: "backupLoc.testNetwork" };
  if (status === 200 || data.error === "invalid" || data.error === "secret_required") {
    const reason =
      status === 200
        ? data.reason
        : (data.reason ?? (data.error === "secret_required" ? data.error : undefined));
    return { ok: false, key: reason ? backupReasonKey(reason) : "backupLoc.fieldsRequired" };
  }
  return { ok: false, key: "backupLoc.testNetwork" };
}

// ---------- Import ----------

export type Failure = {
  key: Key;
  params?: Record<string, string | number>;
  /** Ursache vom Server, in `<code>` gezeigt. */
  detail?: string;
  /** Netz-/Serverfehler: erneut versuchen sinnvoll. */
  retry: boolean;
};

/** Antwort von POST /api/import auf einen Fehlertext (Spezifikation 4.2). `max` ist die formatierte Grenze. */
export function importFailure({ status, data }: ApiResult, max: string): Failure {
  switch (status) {
    case 0:
      return { key: "import.errorNetwork", retry: true };
    case 400:
      return {
        key: "import.errorInvalid",
        detail: typeof data.detail === "string" ? data.detail : undefined,
        retry: false,
      };
    case 413:
      return { key: "import.errorTooLarge", params: { max }, retry: false };
    case 422:
      return { key: "import.errorVersion", retry: false };
    case 507:
      return { key: "import.errorSpace", retry: false };
    case 429: {
      if (data.error === "busy") return { key: "errors.busy", retry: true };
      const minutes = Number(data.minutes ?? 1);
      return minutes === 1
        ? { key: "errors.rateLimitedOne", retry: true }
        : { key: "errors.rateLimited", params: { minutes }, retry: true };
    }
    default:
      return { key: "import.errorGeneric", retry: status >= 500 };
  }
}

export type ManifestInfo = {
  exportedAt: string;
  appVersion: string;
  media: number;
  byType: Record<MediaType, number>;
  collections: number;
  /** Archive aus Versionen ohne Gedanken kennen das Feld nicht: dann 0. */
  notes: number;
  settings: boolean;
};

/** Informative Zusammenfassung des Manifests; der Server prüft beim Import alles noch einmal (Schema, SHA-256). */
export function summarizeManifest(
  json: unknown,
): ManifestInfo | "notArchive" | "version" | "manifest" {
  const m = json as Record<string, unknown> | null;
  if (typeof m !== "object" || m === null || m.format !== ARCHIVE_FORMAT) return "notArchive";
  if (m.version !== ARCHIVE_VERSION) return "version";
  if (
    !Array.isArray(m.media) ||
    !Array.isArray(m.collections) ||
    typeof m.exportedAt !== "string" ||
    typeof m.appVersion !== "string"
  )
    return "manifest";
  const byType = { image: 0, reel: 0, video: 0, podcast: 0 } satisfies Record<MediaType, number>;
  for (const x of m.media as { type?: unknown }[])
    if (MEDIA_TYPES.includes((x?.type ?? "") as MediaType))
      byType[(x as { type: MediaType }).type]++;
  return {
    exportedAt: m.exportedAt,
    appVersion: m.appVersion,
    media: m.media.length,
    byType,
    collections: m.collections.length,
    notes: Array.isArray(m.notes) ? m.notes.length : 0,
    settings: typeof m.settings === "object" && m.settings !== null,
  };
}

/** Erster ustar-Kopf: Name und Größe, wenn Magic und Prüfsumme stimmen; sonst null. Größen in base-256 gibt es für ein Manifest nicht. */
export function tarHead(h: Uint8Array): { name: string; size: number } | null {
  if (h.length < BLOCK) return null;
  const ascii = (from: number, to: number) => String.fromCharCode(...h.subarray(from, to));
  if (ascii(257, 262) !== "ustar") return null;
  const stored = /^[0-7]+/.exec(ascii(148, 156))?.[0];
  let sum = 0;
  for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 0x20 : h[i]!;
  if (stored === undefined || parseInt(stored, 8) !== sum) return null;
  const size = /^[0-7]+/.exec(ascii(124, 135))?.[0];
  if (size === undefined || (h[156] !== 0x30 && h[156] !== 0)) return null;
  const nameBytes = h.subarray(0, 100);
  const end = nameBytes.indexOf(0);
  return {
    name: new TextDecoder().decode(end < 0 ? nameBytes : nameBytes.subarray(0, end)),
    size: parseInt(size, 8),
  };
}

export type Inspect = { ok: true; info: ManifestInfo } | { ok: false; failure: Failure };

/** Liest nur die ersten Bytes per `slice` (Kopf + Manifest, höchstens 16 MB), ohne Upload. `max` ist die formatierte Grenze. */
export async function inspectArchive(file: Blob, maxBytes: number, max: string): Promise<Inspect> {
  const fail = (key: Key, params?: Record<string, string>): Inspect => ({
    ok: false,
    failure: { key, params, retry: false },
  });
  if (file.size === 0) return fail("import.errorEmpty");
  if (file.size > maxBytes) return fail("import.errorTooLarge", { max });
  try {
    const head = tarHead(new Uint8Array(await file.slice(0, BLOCK).arrayBuffer()));
    if (!head) return fail("import.errorNotArchive");
    if (
      head.name !== MANIFEST_NAME ||
      head.size === 0 ||
      head.size > MAX_MANIFEST_BYTES ||
      BLOCK + head.size > file.size
    )
      return fail("import.errorManifest");
    const info = summarizeManifest(JSON.parse(await file.slice(BLOCK, BLOCK + head.size).text()));
    if (typeof info !== "string") return { ok: true, info };
    return fail(
      info === "notArchive"
        ? "import.errorNotArchive"
        : info === "version"
          ? "import.errorVersion"
          : "import.errorManifest",
    );
  } catch {
    return fail("import.errorManifest");
  }
}

export type ImportReport = {
  media: number;
  skipped: number;
  collections: number;
  notes: number;
  settingsApplied: boolean;
  renamed: number;
};

export type UploadHandle = { result: Promise<ApiResult | "aborted">; abort: () => void };

/**
 * Archiv per XHR hochladen (Fortschritt und Abbruch gehen mit fetch nicht).
 * `onSent(sent, total)` bei jedem Fortschritt, `onDone` wenn alles gesendet ist und der Server arbeitet.
 */
export function uploadArchive(
  file: File,
  csrf: string,
  opts: {
    settings: boolean;
    password?: string;
    onSent: (sent: number, total: number) => void;
    onDone: () => void;
  },
): UploadHandle {
  const xhr = new XMLHttpRequest();
  const result = new Promise<ApiResult | "aborted">((resolve) => {
    xhr.open("POST", `/api/import${opts.settings ? "?settings=1" : ""}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("content-type", "application/x-tar");
    xhr.setRequestHeader("x-csrf-token", csrf);
    for (const [k, v] of Object.entries(reauthHeaders(opts.password))) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => opts.onSent(e.loaded, e.lengthComputable ? e.total : file.size);
    xhr.upload.onload = () => opts.onDone();
    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText) as Record<string, unknown>;
      } catch {
        // keine JSON-Antwort: der Status genügt
      }
      resolve({ status: xhr.status, data });
    };
    xhr.onerror = xhr.ontimeout = () => resolve({ status: 0, data: {} });
    xhr.onabort = () => resolve("aborted");
    xhr.send(file);
  });
  return { result, abort: () => xhr.abort() };
}
