import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { Db } from "./index.ts";

// Nur Dateien in genau diesem Format gehören uns: Rotation und Liste fassen nichts anderes an.
// Millisekunden sind optional: ältere Sicherungen (ohne) bleiben les- und rotierbar.
export const BACKUP_NAME = /^hysocial-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})?Z\.db$/;
const LOCK = "backup.lock";
const STALE_LOCK_MS = 3600_000;
export const BACKUP_DUE_MS = 23 * 3600_000;

export type BackupStatus = {
  lastRunAt: string;
  ok: boolean;
  /** Nur ein Fehlercode (z. B. SQLITE_FULL), nie eine Meldung mit Inhalt. */
  error?: string;
};
export type BackupItem = { createdAt: string; sizeBytes: number };
export class BackupBusyError extends Error {
  constructor() {
    super("backup_busy");
    this.name = "BackupBusyError";
  }
}

export const backupName = (now: Date) => `hysocial-${now.toISOString().replace(/[-:.]/g, "")}.db`;

/** Zeitpunkt aus dem Dateinamen; null bei fremden Namen. */
export function backupTime(name: string): Date | null {
  const m = BACKUP_NAME.exec(name);
  return m
    ? new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!, +(m[7] ?? 0)))
    : null;
}

/** Älteste zuerst nach Zeitpunkt; Namen beider Formate lassen sich als Text nicht ordnen. */
const byTime = (a: string, b: string) => backupTime(a)!.getTime() - backupTime(b)!.getTime();

/** Namen, die bei `keep` aufbewahrten Sicherungen zu löschen sind (neueste bleiben; keep 0 = Rotation aus). */
export function expired(names: string[], keep: number): string[] {
  if (keep < 1) return [];
  return names
    .filter((n) => BACKUP_NAME.test(n))
    .sort(byTime)
    .reverse()
    .slice(keep);
}

const names = (dir: string) => {
  try {
    return readdirSync(dir).filter((n) => BACKUP_NAME.test(n));
  } catch {
    return [];
  }
};

/** Wie listBackups, aber mit Dateiname (für Download und Löschen über die Kennung; nie nach außen geben). */
export function listBackupFiles(dir: string): (BackupItem & { name: string })[] {
  return names(dir)
    .sort(byTime)
    .reverse()
    .flatMap((n) => {
      try {
        return [
          {
            name: n,
            createdAt: backupTime(n)!.toISOString(),
            sizeBytes: statSync(join(dir, n)).size,
          },
        ];
      } catch {
        return []; // zwischen Listing und stat rotiert
      }
    });
}

/** Vorhandene Sicherungen, neueste zuerst; ohne Dateinamen, damit nichts davon nach außen gelangt. */
export const listBackups = (dir: string): BackupItem[] =>
  listBackupFiles(dir).map(({ createdAt, sizeBytes }) => ({ createdAt, sizeBytes }));

export function readStatus(dir: string): BackupStatus | null {
  try {
    return JSON.parse(readFileSync(join(dir, "status.json"), "utf8")) as BackupStatus;
  } catch {
    return null;
  }
}

/** Fällig, wenn es keine Sicherung gibt oder die neueste älter als 23 h ist. */
export function backupDue(dir: string, now = new Date()) {
  const newest = names(dir).sort(byTime).at(-1);
  return !newest || now.getTime() - backupTime(newest)!.getTime() >= BACKUP_DUE_MS;
}

export function writeStatus(dir: string, s: BackupStatus) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = join(dir, `status.json.${process.pid}.tmp`);
  writeFileSync(tmp, JSON.stringify(s), { mode: 0o600 });
  renameSync(tmp, join(dir, "status.json"));
}

function lock(dir: string) {
  const file = join(dir, LOCK);
  for (let i = 0; i < 2; i++) {
    try {
      writeFileSync(file, String(process.pid), { flag: "wx", mode: 0o600 });
      return () => unlinkSync(file);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      // Lauf abgestürzt: eine alte Sperre blockiert nicht ewig.
      try {
        if (Date.now() - statSync(file).mtimeMs > STALE_LOCK_MS) unlinkSync(file);
        else break;
      } catch {
        /* Sperre inzwischen weg: nächster Versuch */
      }
    }
  }
  throw new BackupBusyError();
}

/**
 * Sicherung per VACUUM INTO (WAL-konsistent, blockiert Leser nicht), Integritätsprüfung, Rechte 0600, Rotation,
 * status.json. `dir` kommt immer aus der Konfiguration, nie aus Nutzereingaben. Läuft synchron.
 * shortcut: bei sehr großer DB blockiert der Lauf seinen Prozess; dann Aufruf in den Worker verlagern.
 */
export function runBackup(db: Pick<Db, "$client">, dir: string, keep: number, now = new Date()) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const unlock = lock(dir);
  const name = backupName(now);
  const partial = join(dir, `${name}.${process.pid}.partial`);
  try {
    closeSync(openSync(partial, "wx", 0o600)); // von Anfang an 0600; VACUUM INTO füllt die leere Datei
    db.$client.prepare("VACUUM INTO ?").run(partial);
    const copy = new Database(partial, { readonly: true });
    try {
      const rows = copy.pragma("integrity_check") as { integrity_check: string }[];
      if (rows.length !== 1 || rows[0]!.integrity_check !== "ok") throw new Error("integrity");
    } finally {
      copy.close();
    }
    renameSync(partial, join(dir, name));
    for (const old of expired(names(dir), keep)) unlinkSync(join(dir, old));
    writeStatus(dir, { lastRunAt: now.toISOString(), ok: true });
    return {
      createdAt: backupTime(name)!.toISOString(),
      sizeBytes: statSync(join(dir, name)).size,
      name,
    };
  } catch (e) {
    try {
      unlinkSync(partial);
    } catch {
      /* nie angelegt */
    }
    const code = (e as { code?: unknown }).code;
    writeStatus(dir, {
      lastRunAt: now.toISOString(),
      ok: false,
      error: typeof code === "string" ? code : e instanceof Error ? e.name : "unknown",
    });
    throw e;
  } finally {
    unlock();
  }
}
