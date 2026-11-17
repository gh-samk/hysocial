import { describe, expect, it } from "vitest";
import { openDb } from "@hysocial/db";
import { blockedFor, recordFailure, WINDOW_MS } from "./rate-limit.ts";

describe("Rate-Limit (SQLite)", () => {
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
});
