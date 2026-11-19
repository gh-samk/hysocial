import { existsSync, mkdtempSync, readdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  backupDue,
  backupName,
  backupTime,
  expired,
  listBackups,
  openDb,
  owner,
  readStatus,
  runBackup,
  BackupBusyError,
} from "./index.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "hy-backup-"));
const at = (s: string) => new Date(`2026-01-0${s}:00:00Z`);

describe("Namen und Rotation", () => {
  it("Dateiname mit UTC-Zeit, rückwärts lesbar", () => {
    const d = new Date("2026-03-04T05:06:07.890Z");
    expect(backupName(d)).toBe("hysocial-20260304T050607890Z.db");
    expect(backupTime(backupName(d))?.toISOString()).toBe("2026-03-04T05:06:07.890Z");
    expect(backupTime("hysocial-20260304T050607Z.db")?.toISOString()).toBe(
      "2026-03-04T05:06:07.000Z",
    ); // altes Muster
    expect(backupTime("fremd.db")).toBeNull();
  });
  it("expired: behält die neuesten N, ignoriert fremde Namen, keep 0 = nichts", () => {
    const n = [
      "hysocial-20260101T000000Z.db",
      "hysocial-20260103T000000Z.db",
      "hysocial-20260102T000000Z.db",
    ];
    expect(expired([...n, "notizen.txt", "status.json"], 2)).toEqual([n[0]]);
    expect(expired(n, 0)).toEqual([]);
    // altes und neues Muster mischen sich nach Zeit, nicht nach Text
    const mixed = [
      "hysocial-20260101T000000Z.db",
      "hysocial-20260101T000000500Z.db",
      "hysocial-20260101T000001Z.db",
    ];
    expect(expired(mixed, 1)).toEqual([mixed[1], mixed[0]]);
    expect(expired(n, 1)).toHaveLength(2);
  });
});

describe("runBackup", () => {
  const file = () => openDb(join(tmp(), "src.db"));

  it("liefert eine lesbare, integre Kopie mit Rechten 0600 und status.json", () => {
    const db = file();
    db.$client
      .prepare("insert into owner (id, name, email, created_at) values ('o1','Sam','s@x.de',1)")
      .run();
    const dir = tmp();
    const b = runBackup(db, dir, 7, at("1T01"));
    expect(b.name).toBe("hysocial-20260101T010000000Z.db");
    expect(statSync(join(dir, b.name)).mode & 0o777).toBe(0o600);
    expect(readdirSync(dir).some((n) => n.endsWith(".partial"))).toBe(false);
    expect(existsSync(join(dir, "backup.lock"))).toBe(false);
    const copy = openDb(join(dir, b.name));
    expect(copy.select().from(owner).all()).toHaveLength(1);
    expect(readStatus(dir)).toEqual({ lastRunAt: "2026-01-01T01:00:00.000Z", ok: true });
    expect(listBackups(dir)).toEqual([
      { createdAt: "2026-01-01T01:00:00.000Z", sizeBytes: b.sizeBytes },
    ]);
  });

  it("zwei Läufe in derselben Sekunde überschreiben sich nicht", () => {
    const db = file();
    const dir = tmp();
    const t = at("1T01").getTime();
    runBackup(db, dir, 7, new Date(t));
    runBackup(db, dir, 7, new Date(t + 5));
    expect(listBackups(dir)).toHaveLength(2);
  });

  it("Rotation löscht nur eigene Dateien und nie die neueste", () => {
    const db = file();
    const dir = tmp();
    writeFileSync(join(dir, "meine-notiz.db"), "x");
    for (const h of ["1T01", "1T02", "1T03"]) runBackup(db, dir, 2, at(h));
    expect(readdirSync(dir).sort()).toEqual([
      "hysocial-20260101T020000000Z.db",
      "hysocial-20260101T030000000Z.db",
      "meine-notiz.db",
      "status.json",
    ]);
  });

  it("parallele Läufe: die Sperre lässt nur einen durch, danach geht es wieder", () => {
    const db = file();
    const dir = tmp();
    writeFileSync(join(dir, "backup.lock"), "999");
    expect(() => runBackup(db, dir, 7)).toThrow(BackupBusyError);
    expect(readStatus(dir)).toBeNull(); // Busy ist kein Fehlerlauf
    const old = new Date(Date.now() - 2 * 3600_000);
    utimesSync(join(dir, "backup.lock"), old, old);
    expect(runBackup(db, dir, 7).sizeBytes).toBeGreaterThan(0); // veraltete Sperre
  });

  it("Fehlerpfad: status.json mit Code, kein .partial, Sperre frei", () => {
    const dir = tmp();
    const bad = {
      $client: {
        prepare: () => ({
          run: () => {
            throw Object.assign(new Error("geheim /pfad"), { code: "SQLITE_FULL" });
          },
        }),
      },
    };
    expect(() => runBackup(bad as never, dir, 7, at("1T01"))).toThrow();
    expect(readStatus(dir)).toEqual({
      lastRunAt: "2026-01-01T01:00:00.000Z",
      ok: false,
      error: "SQLITE_FULL",
    });
    expect(readdirSync(dir).sort()).toEqual(["status.json"]);
  });

  it("backupDue: leer = fällig, frisch = nicht, nach 23 h = fällig", () => {
    const db = file();
    const dir = tmp();
    expect(backupDue(dir, at("1T01"))).toBe(true);
    runBackup(db, dir, 7, at("1T01"));
    expect(backupDue(dir, at("1T12"))).toBe(false);
    expect(backupDue(dir, new Date("2026-01-02T00:00:00Z"))).toBe(true);
  });
});
