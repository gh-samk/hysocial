import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { describe, expect, it } from "vitest";
import { openDb, owner } from "./index.ts";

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
