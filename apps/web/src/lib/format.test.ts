import { describe, expect, it } from "vitest";
import { formatBytes, formatDuration } from "./format.ts";

describe("formatBytes", () => {
  it("wählt die Einheit und rundet je Sprache", () => {
    expect(formatBytes(0, "de")).toMatch(/^0\s/);
    expect(formatBytes(1536, "de")).toMatch(/^2\s/); // KB ohne Nachkommastelle
    expect(formatBytes(1.5 * 1024 ** 3, "de")).toMatch(/^1,5\s/);
    expect(formatBytes(1.5 * 1024 ** 3, "en")).toMatch(/^1\.5\s/);
    expect(formatBytes(4096 * 1024 ** 2, "en")).toMatch(/^4\s*GB$/);
  });
  it("negative Werte werden zu 0", () => {
    expect(formatBytes(-5, "en")).toMatch(/^0\s/);
  });
});

describe("formatDuration", () => {
  it.each([
    [0, "0:00"],
    [65_000, "1:05"],
    [3_723_000, "1:02:03"],
    [-1, "0:00"],
  ])("%i ms -> %s", (ms, text) => expect(formatDuration(ms)).toBe(text));
});
