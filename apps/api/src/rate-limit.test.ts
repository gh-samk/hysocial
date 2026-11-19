import { beforeAll, describe, expect, it } from "vitest";
import {
  openDb,
  owner,
  passwordReset,
  purgePasswordResets,
  purgeRateLimit,
  rateLimit,
} from "@hysocial/db";
import { blockedFor, initRateLimit, rateKey, recordFailure, WINDOW_MS } from "./rate-limit.ts";
import { env, OWNER, setup } from "./test-helpers.ts";

describe("Rate-Limit (SQLite)", () => {
  beforeAll(() => initRateLimit(env.SESSION_SECRET));

  it("sperrt ab Grenze bis Fensterende, danach frei", () => {
    const db = openDb(":memory:");
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) recordFailure(db, ["k"], t0);
    expect(blockedFor(db, [["k", 4]], t0)).toBe(0);
    recordFailure(db, ["k"], t0 + 1000);
    expect(blockedFor(db, [["k", 4]], t0 + 1000)).toBe(WINDOW_MS / 1000 - 1);
    expect(blockedFor(db, [["k", 4]], t0 + WINDOW_MS)).toBe(0);
  });

  it("neues Fenster beginnt bei 1, andere Schlüssel sind unabhängig", () => {
    const db = openDb(":memory:");
    for (let i = 0; i < 5; i++) recordFailure(db, ["a"], 0);
    recordFailure(db, ["a"], WINDOW_MS + 1);
    expect(blockedFor(db, [["a", 2]], WINDOW_MS + 1)).toBe(0);
    expect(blockedFor(db, [["b", 1]], 0)).toBe(0);
  });

  it("speichert nur gehashte Schlüssel: nach Fehlversuchen steht keine IP/E-Mail im Dump", async () => {
    const t = setup();
    await t.call(
      "POST",
      "/api/auth/login",
      { email: OWNER.email, password: "falsch-falsch-falsch" },
      { ip: "203.0.113.77" },
    );
    const rows = t.db.select().from(rateLimit).all();
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.key).toMatch(/^[0-9a-f]{32}$/);
    const dump = JSON.stringify(t.db.$client.prepare("select * from rate_limit").all());
    expect(dump).not.toContain("203.0.113.77");
    expect(dump).not.toContain(OWNER.email);
    expect(rateKey("a")).toBe(rateKey("a"));
    expect(rateKey("a")).not.toBe(rateKey("b"));
  });

  it("recordFailure räumt nie Zeilen mit längerem Fenster (1 h) auf", () => {
    const db = openDb(":memory:");
    const now = 10 * 3600_000;
    db.insert(rateLimit)
      .values({ key: rateKey("ticket"), count: 5, windowStart: new Date(now - 30 * 60_000) })
      .run();
    recordFailure(db, ["x"], now, 15 * 60_000);
    expect(
      db
        .select()
        .from(rateLimit)
        .all()
        .map((r) => r.key),
    ).toContain(rateKey("ticket"));
  });

  it("Bereinigung löscht nur Abgelaufenes", () => {
    const db = openDb(":memory:");
    const now = 10 * 3600_000;
    db.insert(rateLimit)
      .values([
        { key: rateKey("alt"), count: 1, windowStart: new Date(now - 3600_000 - 1) },
        { key: rateKey("neu"), count: 1, windowStart: new Date(now - 1000) },
      ])
      .run();
    expect(purgeRateLimit(db, now)).toBe(1);
    expect(
      db
        .select()
        .from(rateLimit)
        .all()
        .map((r) => r.key),
    ).toEqual([rateKey("neu")]);
  });

  it("Reset-Tokens: nur seit über einem Tag Abgelaufene werden gelöscht", () => {
    const db = openDb(":memory:");
    const now = 100 * 24 * 3600_000;
    const at = new Date(now);
    db.insert(owner).values({ id: "o", name: "n", email: "a@example.com", createdAt: at }).run();
    db.insert(passwordReset)
      .values([
        { id: "alt", ownerId: "o", expiresAt: new Date(now - 25 * 3600_000), createdAt: at },
        { id: "frisch", ownerId: "o", expiresAt: new Date(now - 3600_000), createdAt: at },
      ])
      .run();
    expect(purgePasswordResets(db, now)).toBe(1);
    expect(
      db
        .select()
        .from(passwordReset)
        .all()
        .map((r) => r.id),
    ).toEqual(["frisch"]);
  });
});
