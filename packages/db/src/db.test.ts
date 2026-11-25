import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { describe, expect, it } from "vitest";
import { dayKey, openDb, owner, purgeStats, retentionCutoff, statDaily } from "./index.ts";

const drizzleDir = new URL("../drizzle", import.meta.url).pathname;

describe("openDb", () => {
  it("setzt busy_timeout explizit auf 5000 ms", () => {
    const db = openDb(":memory:");
    expect(db.$client.pragma("busy_timeout", { simple: true })).toBe(5000);
  });
});

describe("Migrationen", () => {
  it("laufen auf leerer DB und sind idempotent", () => {
    const dir = mkdtempSync(join(tmpdir(), "hy-db-"));
    const file = join(dir, "a.db");
    openDb(file).$client.close();
    const db = openDb(file);
    const tables = db.$client
      .prepare("select name from sqlite_master where type='table'")
      .all() as { name: string }[];
    expect(tables.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        "media",
        "media_file",
        "job",
        "instance_profile",
        "collection",
        "collection_item",
        "media_tag",
        "search_idx",
      ]),
    );
  });

  it("laufen auf einer M0-DB und erhalten deren Daten", () => {
    const dir = mkdtempSync(join(tmpdir(), "hy-db-"));
    const m0 = join(dir, "m0");
    cpSync(drizzleDir, m0, { recursive: true });
    const journalFile = join(m0, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalFile, "utf8"));
    journal.entries = journal.entries.slice(0, 1); // nur 0000 = Stand M0
    writeFileSync(journalFile, JSON.stringify(journal));
    const file = join(dir, "m0.db");
    const sqlite = new Database(file);
    migrate(drizzle(sqlite), { migrationsFolder: m0 });
    sqlite
      .prepare("insert into owner (id, name, email, created_at) values ('o1','Sam','s@x.de',1)")
      .run();
    sqlite.close();

    const db = openDb(file);
    expect(db.select().from(owner).all()).toHaveLength(1);
    expect(db.$client.prepare("select count(*) c from media").get()).toEqual({ c: 0 });
  });
});

describe("Migration 0002/0003 auf einer M1-DB", () => {
  it("erhält Medien, neue Spalten haben Standardwerte, Suchindex ist leer", () => {
    const dir = mkdtempSync(join(tmpdir(), "hy-db-"));
    const m1 = join(dir, "m1");
    cpSync(drizzleDir, m1, { recursive: true });
    const journalFile = join(m1, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalFile, "utf8"));
    journal.entries = journal.entries.slice(0, 2); // 0000 + 0001 = Stand M1
    writeFileSync(journalFile, JSON.stringify(journal));
    const file = join(dir, "m1.db");
    const sqlite = new Database(file);
    migrate(drizzle(sqlite), { migrationsFolder: m1 });
    sqlite
      .prepare("insert into owner (id, name, email, created_at) values ('o1','Sam','s@x.de',1)")
      .run();
    sqlite
      .prepare(
        "insert into media (id, owner_id, public_id, type, created_at, updated_at) values ('m1','o1','p1','image',1,1)",
      )
      .run();
    sqlite.close();

    const db = openDb(file);
    expect(db.$client.prepare("select season, episode, explicit from media").get()).toEqual({
      season: null,
      episode: null,
      explicit: 0,
    });
    expect(db.$client.prepare("select count(*) c from search_idx").get()).toEqual({ c: 0 });
  });
});

describe("Migration 0004 auf einer M2-DB", () => {
  it("erhält Medien, Profil und Suchindex; neue Spalten haben Standardwerte; idempotent", () => {
    const dir = mkdtempSync(join(tmpdir(), "hy-db-"));
    const m2 = join(dir, "m2");
    cpSync(drizzleDir, m2, { recursive: true });
    const journalFile = join(m2, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalFile, "utf8"));
    journal.entries = journal.entries.slice(0, 4); // 0000 bis 0003 = Stand M2
    writeFileSync(journalFile, JSON.stringify(journal));
    const file = join(dir, "m2.db");
    const sqlite = new Database(file);
    migrate(drizzle(sqlite), { migrationsFolder: m2 });
    for (const sql of [
      "insert into owner (id, name, email, created_at) values ('o1','Sam','s@x.de',1)",
      "insert into media (id, owner_id, public_id, type, title, visibility, status, created_at, updated_at) values ('m1','o1','p1','image','Hallo','public','ready',1,1)",
      "insert into instance_profile (id, owner_id, title, updated_at) values (1,'o1','Meine Show',1)",
      "insert into search_idx (media_id, title, description, tags) values ('m1','Hallo','','')",
    ])
      sqlite.prepare(sql).run();
    sqlite.close();

    for (let i = 0; i < 2; i++) {
      const db = openDb(file); // zweiter Lauf: nichts mehr zu migrieren
      expect(
        db.$client.prepare("select title, theme, stats_enabled from instance_profile").get(),
      ).toEqual({ title: "Meine Show", theme: "standard", stats_enabled: 1 });
      expect(db.$client.prepare("select media_id from search_idx").all()).toEqual([
        { media_id: "m1" },
      ]);
      expect(db.$client.prepare("select count(*) c from stat_daily").get()).toEqual({ c: 0 });
      db.$client.close();
    }
  });

  it("stat_daily hat genau die Spalten media_id, day, views, plays (keine Personenbezüge)", () => {
    const db = openDb(":memory:");
    const cols = db.$client.prepare("pragma table_info(stat_daily)").all() as { name: string }[];
    expect(cols.map((c) => c.name)).toEqual(["media_id", "day", "views", "plays"]);
  });
});

describe("Migration 0006 auf einer M3-DB", () => {
  it("erhält Daten; Profil bekommt notes_enabled=0 und autoplay=1; note ist nutzbar; idempotent", () => {
    const dir = mkdtempSync(join(tmpdir(), "hy-db-"));
    const m3 = join(dir, "m3");
    cpSync(drizzleDir, m3, { recursive: true });
    const journalFile = join(m3, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalFile, "utf8"));
    journal.entries = journal.entries.slice(0, 6); // 0000 bis 0005 = Stand M3
    writeFileSync(journalFile, JSON.stringify(journal));
    const file = join(dir, "m3.db");
    const sqlite = new Database(file);
    migrate(drizzle(sqlite), { migrationsFolder: m3 });
    for (const sql of [
      "insert into owner (id, name, email, created_at) values ('o1','Sam','s@x.de',1)",
      "insert into media (id, owner_id, public_id, type, title, visibility, status, created_at, updated_at) values ('m1','o1','p1','image','Hallo','public','ready',1,1)",
      "insert into instance_profile (id, owner_id, title, theme, stats_enabled, updated_at) values (1,'o1','Meine Show','warm',0,1)",
    ])
      sqlite.prepare(sql).run();
    sqlite.close();

    for (let i = 0; i < 2; i++) {
      const db = openDb(file);
      expect(
        db.$client
          .prepare(
            "select title, theme, stats_enabled, notes_enabled, autoplay from instance_profile",
          )
          .get(),
      ).toEqual({
        title: "Meine Show",
        theme: "warm",
        stats_enabled: 0,
        notes_enabled: 0,
        autoplay: 1,
      });
      expect(db.$client.prepare("select title from media").all()).toEqual([{ title: "Hallo" }]);
      db.$client
        .prepare(
          "insert or ignore into note (id, owner_id, public_id, body, created_at, updated_at) values ('n1','o1','q1','hi',1,1)",
        )
        .run();
      expect(db.$client.prepare("select visibility from note").all()).toEqual([
        { visibility: "public" },
      ]);
      db.$client.close();
    }
  });
});

describe("Zähler: Aufbewahrung", () => {
  it("dayKey ist UTC, auch an der Tagesgrenze", () => {
    expect(dayKey(new Date("2026-03-01T23:59:59.999Z"))).toBe("2026-03-01");
    expect(dayKey(new Date("2026-03-02T00:00:00.000Z"))).toBe("2026-03-02");
    expect(dayKey(new Date("2026-03-01T23:30:00-05:00"))).toBe("2026-03-02");
  });

  it("retentionCutoff liegt 730 Tage zurück; purgeStats löscht nur davor", () => {
    const now = new Date("2026-11-19T12:00:00Z");
    expect(retentionCutoff(now)).toBe("2024-11-19");
    const db = openDb(":memory:");
    db.$client
      .prepare("insert into owner (id, name, email, created_at) values ('o1','Sam','s@x.de',1)")
      .run();
    db.$client
      .prepare(
        "insert into media (id, owner_id, public_id, type, created_at, updated_at) values ('m1','o1','p1','image',1,1)",
      )
      .run();
    db.insert(statDaily)
      .values([
        { mediaId: "m1", day: "2024-11-18", views: 1 },
        { mediaId: "m1", day: "2024-11-19", views: 2 },
        { mediaId: "m1", day: "2026-11-19", views: 3 },
      ])
      .run();
    expect(purgeStats(db, now)).toBe(1);
    expect(
      db
        .select()
        .from(statDaily)
        .all()
        .map((r) => r.day),
    ).toEqual(["2024-11-19", "2026-11-19"]);
    db.$client.prepare("delete from media").run(); // Cascade
    expect(db.select().from(statDaily).all()).toEqual([]);
  });
});

describe("FTS5 (Suchindex)", () => {
  it("ist verfügbar: INSERT und MATCH mit Diakritika-Faltung und Präfix", () => {
    const db = openDb(":memory:");
    db.$client
      .prepare("insert into search_idx (media_id, title, description, tags) values (?,?,?,?)")
      .run("m1", "Café am Meer", "", "urlaub");
    const hit = (q: string) =>
      db.$client.prepare("select media_id from search_idx where search_idx match ?").all(q);
    expect(hit('"cafe"*')).toEqual([{ media_id: "m1" }]);
    expect(hit('"urla"*')).toHaveLength(1);
    expect(hit('"nope"*')).toHaveLength(0);
  });
});
