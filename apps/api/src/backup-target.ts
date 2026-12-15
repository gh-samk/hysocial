import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { unlink } from "node:fs/promises";
import { lookup as dnsLookup } from "node:dns";
import { lookup } from "node:dns/promises";
import { isIP, type LookupFunction } from "node:net";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import type { Env } from "@hysocial/config";
import {
  BACKUP_DUE_MS,
  BACKUP_NAME,
  BackupBusyError,
  backupDue,
  backupTime,
  backupTarget,
  expired,
  runBackup,
  writeStatus,
  type Db,
} from "@hysocial/db";
import { s3Client, s3Objects, type ObjectStore } from "@hysocial/storage";

export type TargetEnv = Pick<Env, "DATA_DIR" | "CONFIG_KEY"> &
  Partial<Pick<Env, "BACKUP_S3_ALLOW_PRIVATE">>;
export type S3Settings = {
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  accessKey: string;
  secret: string;
};
/** Erzeugt den S3-Zugriff; Tests ersetzen ihn durch einen Speicher im Arbeitsspeicher. */
export type StoreFactory = (c: S3Settings, quick: boolean, allowPrivate?: boolean) => ObjectStore;
export const createStore: StoreFactory = (c, quick, allowPrivate = false) =>
  s3Objects(s3Client(c, quick, allowPrivate ? undefined : guardedLookup), c.bucket);

export type FailReason = "dns" | "auth" | "bucket" | "forbidden" | "other";
export class BackupTargetError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "BackupTargetError";
  }
}

// ---------- Geheimnis (AES-256-GCM, Schlüssel aus CONFIG_KEY) ----------

/** `info` bindet den Schlüssel an den Zweck (Standard: das S3-Secret des Sicherungsziels). */
const key = (configKey: string, info: string) =>
  Buffer.from(hkdfSync("sha256", configKey, info, "aes-256-gcm", 32));
export const BACKUP_INFO = "hysocial-backup-secret";

export function sealSecret(configKey: string, plain: string, info = BACKUP_INFO): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(configKey, info), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64url")}`;
}

/** null bei fremdem Format, falschem Schlüssel oder manipuliertem Text. */
export function openSecret(configKey: string, sealed: string, info = BACKUP_INFO): string | null {
  if (!sealed.startsWith("v1:")) return null;
  try {
    const raw = Buffer.from(sealed.slice(3), "base64url");
    const d = createDecipheriv("aes-256-gcm", key(configKey, info), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// ---------- Einstellung ----------

export type TargetRow = typeof backupTarget.$inferSelect;

export const loadTarget = (db: Db): TargetRow =>
  db.select().from(backupTarget).where(eq(backupTarget.id, 1)).get() ?? {
    id: 1,
    target: "local",
    endpoint: "",
    region: "us-east-1",
    bucket: "",
    prefix: "",
    accessKey: "",
    secretEnc: "",
    updatedAt: new Date(0),
  };

/** Antwortform: das Geheimnis verlässt den Server nie, nur ob eines gespeichert ist. */
export const targetView = (t: TargetRow) => ({
  target: t.target,
  endpoint: t.endpoint,
  region: t.region,
  bucket: t.bucket,
  prefix: t.prefix,
  accessKey: t.accessKey,
  secretSet: t.secretEnc !== "",
});

/** Vollständige gespeicherte S3-Angaben samt entschlüsseltem Geheimnis, sonst null. */
export function storedS3(env: Pick<TargetEnv, "CONFIG_KEY">, t: TargetRow): S3Settings | null {
  const secret = t.secretEnc ? openSecret(env.CONFIG_KEY, t.secretEnc) : null;
  return secret && t.endpoint && t.bucket && t.accessKey
    ? {
        endpoint: t.endpoint,
        region: t.region,
        bucket: t.bucket,
        prefix: t.prefix,
        accessKey: t.accessKey,
        secret,
      }
    : null;
}

/** Präfix ohne führenden Schrägstrich, mit einem abschließenden (außer leer); null bei Ungültigem. */
export function normalizePrefix(p: string): string | null {
  const s = p.trim().replace(/^\/+/, "").replace(/\/+$/, "");
  if (s === "") return "";
  return s.length <= 200 &&
    /^[A-Za-z0-9._\-/]+$/.test(s) &&
    !s.includes("//") &&
    !/(^|\/)\.\.?(\/|$)/.test(s)
    ? `${s}/`
    : null;
}

// ---------- Endpunkt (SSRF) ----------

export function isPrivateIp(ip: string): boolean {
  // IPv4-mapped in Hex-Schreibweise (so normalisiert URL "::ffff:127.0.0.1"): zurück auf Punktschreibweise
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
  if (mapped) {
    const n = (parseInt(mapped[1]!, 16) << 16) | parseInt(mapped[2]!, 16);
    return isPrivateIp(`${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`);
  }
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/i.exec(ip);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const x = ip.toLowerCase();
  return x === "::" || x === "::1" || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith("ff");
}

/** Verbindungsauflösung des S3-Zugriffs: lehnt private Adressen genau dann ab, wenn verbunden wird (Rebinding nach checkEndpoint). */
export const guardedLookup: LookupFunction = (host, options, cb) =>
  dnsLookup(host, options, (err, address, family) => {
    const list = Array.isArray(address) ? address.map((a) => a.address) : [address];
    if (!err && list.some((a) => isPrivateIp(a)))
      return cb(Object.assign(new Error("endpoint_private"), { code: "EPRIVATE" }), "", 4);
    cb(err, address as never, family as never);
  });

export type EndpointCheck =
  | { ok: true; endpoint: string }
  | { ok: false; error: "endpoint_invalid" | "endpoint_private" | "dns" };

/**
 * Nur http(s) ohne Zugangsdaten, Query und Fragment. Private, Loopback- und Link-Local-Adressen (auch über den
 * DNS-Namen) nur mit allowPrivate. Die frühe Auflösung liefert die Fehlermeldung; verbindlich ist guardedLookup beim Verbinden.
 */
export async function checkEndpoint(
  raw: string,
  allowPrivate: boolean,
  resolve: (host: string) => Promise<string[]> = async (h) =>
    (await lookup(h, { all: true })).map((a) => a.address),
): Promise<EndpointCheck> {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { ok: false, error: "endpoint_invalid" };
  }
  if (
    (u.protocol !== "http:" && u.protocol !== "https:") ||
    !u.hostname ||
    u.username ||
    u.password ||
    u.search ||
    u.hash
  )
    return { ok: false, error: "endpoint_invalid" };
  const host = u.hostname.replace(/^\[|\]$/g, "");
  let addrs: string[];
  if (isIP(host)) addrs = [host];
  else {
    try {
      addrs = await resolve(host);
    } catch {
      return { ok: false, error: "dns" };
    }
  }
  if (!allowPrivate && addrs.some(isPrivateIp)) return { ok: false, error: "endpoint_private" };
  return { ok: true, endpoint: u.origin + u.pathname.replace(/\/+$/, "") };
}

// ---------- Fehlerzuordnung und Test ----------

type SdkError = {
  name?: string;
  code?: string;
  cause?: { code?: string };
  $metadata?: { httpStatusCode?: number };
};

/** Nur eine Kategorie, nie die Meldung des Anbieters (sie kann Schlüssel oder Pfade enthalten). */
export function classify(e: unknown): FailReason {
  const x = (e ?? {}) as SdkError;
  const code = x.code ?? x.cause?.code ?? "";
  const status = x.$metadata?.httpStatusCode;
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "dns";
  if (x.name === "NoSuchBucket") return "bucket";
  if (
    status === 401 ||
    [
      "InvalidAccessKeyId",
      "SignatureDoesNotMatch",
      "InvalidToken",
      "ExpiredToken",
      "AuthorizationHeaderMalformed",
    ].includes(x.name ?? "")
  )
    return "auth";
  if (x.name === "AccessDenied" || status === 403) return "forbidden";
  return "other";
}

/** Schreib-, Lese- und Löschprobe mit einem Probeobjekt; räumt es auch bei Teilfehlern wieder weg. */
export async function testStore(
  store: ObjectStore,
  prefix: string,
): Promise<{ ok: true } | { ok: false; reason: FailReason }> {
  const probeKey = `${prefix}hysocial-test-${randomBytes(6).toString("hex")}.tmp`;
  const body = Buffer.from("hysocial");
  try {
    await store.put(probeKey, body, body.length);
    const got = await store.get(probeKey);
    if (!got) return { ok: false, reason: "other" };
    const chunks: Buffer[] = [];
    for await (const c of got.stream) chunks.push(Buffer.from(c));
    if (!Buffer.concat(chunks).equals(body)) return { ok: false, reason: "other" };
    await store.delete(probeKey);
    return { ok: true };
  } catch (e) {
    await store.delete(probeKey).catch(() => undefined);
    return { ok: false, reason: classify(e) };
  }
}

// ---------- Sicherungen auf S3 ----------

const nameOf = (prefix: string, key: string) => {
  const name = key.startsWith(prefix) ? key.slice(prefix.length) : "";
  return BACKUP_NAME.test(name) ? name : null; // fremde Objekte (auch tiefere Pfade) bleiben unberührt
};

export async function listS3(store: ObjectStore, prefix: string) {
  return (await store.list(prefix)).flatMap((o) => {
    const name = nameOf(prefix, o.key);
    return name ? [{ name, sizeBytes: o.size }] : [];
  });
}

export const stampOf = (name: string) => name.slice("hysocial-".length, -".db".length);
export const nameFromStamp = (stamp: string) => {
  const name = `hysocial-${stamp}.db`;
  return BACKUP_NAME.test(name) ? name : null;
};

export type BackupResult = {
  name: string;
  createdAt: string;
  sizeBytes: number;
  location: "server" | "s3";
};

/**
 * Eine Sicherung an das eingestellte Ziel. Server: wie bisher. S3: erst lokal in tmp/backup-s3 (gleiche Prüfung wie
 * sonst), dann hochladen, lokale Kopie löschen, Aufbewahrung auf S3 anwenden. Fehler setzen status.json mit einem
 * Code (s3_<Grund>), nie mit einer Meldung. BackupBusyError bleibt unverändert.
 */
export async function runConfiguredBackup(
  env: TargetEnv,
  db: Db,
  keep: number,
  make: StoreFactory = createStore,
  now = new Date(),
): Promise<BackupResult> {
  const dir = join(env.DATA_DIR, "backups");
  const t = loadTarget(db);
  if (t.target === "local") return { ...runBackup(db, dir, keep, now), location: "server" };

  const fail = (code: string): never => {
    writeStatus(dir, { lastRunAt: now.toISOString(), ok: false, error: code });
    throw new BackupTargetError(code);
  };
  const cfg = storedS3(env, t);
  if (!cfg) return fail("s3_config");
  const ep = await checkEndpoint(cfg.endpoint, env.BACKUP_S3_ALLOW_PRIVATE === true);
  if (!ep.ok) return fail(`s3_${ep.error}`);

  const staging = join(env.DATA_DIR, "tmp", "backup-s3");
  let local: ReturnType<typeof runBackup>;
  try {
    local = runBackup(db, staging, 0, now);
  } catch (e) {
    if (e instanceof BackupBusyError) throw e;
    return fail(
      typeof (e as { code?: unknown }).code === "string" ? (e as { code: string }).code : "local",
    );
  }
  const file = join(staging, local.name);
  // Der Fehler eines nie gelesenen Stroms (Speicher scheitert vorher, Datei danach gelöscht) darf den Prozess nicht beenden.
  const body = createReadStream(file).on("error", () => undefined);
  try {
    const store = make(
      { ...cfg, endpoint: ep.endpoint },
      false,
      env.BACKUP_S3_ALLOW_PRIVATE === true,
    );
    await store.put(cfg.prefix + local.name, body, local.sizeBytes);
    try {
      for (const old of expired(
        (await listS3(store, cfg.prefix)).map((o) => o.name),
        keep,
      ))
        await store.delete(cfg.prefix + old);
    } catch {
      // Aufbewahrung ist best effort: die neue Sicherung liegt, der nächste Lauf räumt auf
    }
    writeStatus(dir, { lastRunAt: now.toISOString(), ok: true });
    return {
      name: local.name,
      createdAt: local.createdAt,
      sizeBytes: local.sizeBytes,
      location: "s3",
    };
  } catch (e) {
    return fail(`s3_${classify(e)}`);
  } finally {
    body.destroy(); // ein Speicher, der den Strom nie liest, darf keinen späteren Lesefehler auslösen
    await unlink(file).catch(() => undefined);
  }
}

/** Für den Worker: nur wenn die neueste Sicherung des Ziels älter als 23 h ist (oder fehlt). Fehler siehe runConfiguredBackup. */
export async function runScheduledBackup(
  env: TargetEnv,
  db: Db,
  keep: number,
  make: StoreFactory = createStore,
  now = new Date(),
): Promise<BackupResult | null> {
  const t = loadTarget(db);
  if (t.target === "local")
    return backupDue(join(env.DATA_DIR, "backups"), now)
      ? runConfiguredBackup(env, db, keep, make, now)
      : null;
  const cfg = storedS3(env, t);
  let newest: Date | undefined;
  if (cfg) {
    const ep = await checkEndpoint(cfg.endpoint, env.BACKUP_S3_ALLOW_PRIVATE === true);
    // Unerreichbar: dann ist ein Lauf fällig (er meldet den Fehler im Status).
    if (ep.ok)
      try {
        newest = (
          await listS3(
            make({ ...cfg, endpoint: ep.endpoint }, true, env.BACKUP_S3_ALLOW_PRIVATE === true),
            cfg.prefix,
          )
        )
          .map((o) => backupTime(o.name)!)
          .sort((a, b) => b.getTime() - a.getTime())[0];
      } catch {
        newest = undefined;
      }
  }
  return !newest || now.getTime() - newest.getTime() >= BACKUP_DUE_MS
    ? runConfiguredBackup(env, db, keep, make, now)
    : null;
}
