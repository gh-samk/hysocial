import { describe, expect, it } from "vitest";
import {
  backupReasonKey,
  backupRows,
  backupTestOutcome,
  backupRunFailure,
  fillSeries,
  importFailure,
  inspectArchive,
  isStale,
  pageOf,
  peakOf,
  reauthHeaders,
  shares,
  sumSeries,
  summarizeManifest,
  tarHead,
} from "./ops.ts";

/** ustar-Kopf wie packages/archive; `over` überschreibt Felder, die Prüfsumme wird danach berechnet. */
function header(name: string, size: number, over: { magic?: string; type?: number } = {}) {
  const h = new Uint8Array(512);
  const put = (s: string, at: number) => h.set(new TextEncoder().encode(s), at);
  put(name, 0);
  put(size.toString(8).padStart(11, "0"), 124);
  h[156] = over.type ?? 0x30;
  put(over.magic ?? "ustar\0", 257);
  put("00", 263);
  put("        ", 148);
  const sum = h.reduce((a, b) => a + b, 0);
  put(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return h;
}
const tar = (json: string, name = "manifest.json") => {
  const body = new TextEncoder().encode(json);
  return new Blob([header(name, body.length), body]);
};
const manifest = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: "hysocial-archive",
    version: 1,
    exportedAt: "2026-11-01T10:00:00.000Z",
    appVersion: "1.2.3",
    media: [{ type: "image" }, { type: "image" }, { type: "video" }],
    collections: [{}],
    notes: [{}, {}],
    settings: { title: "x" },
    ...over,
  });

describe("reauthHeaders", () => {
  it("kodiert das Passwort so, dass der Header nur Latin-1 trägt, und die API es zurückbekommt", () => {
    const pw = "pässwörd-日本語-🔑";
    const h = reauthHeaders(pw)["x-reauth-password"]!;
    expect([...h].every((c) => c.charCodeAt(0) <= 0xff)).toBe(true);
    expect(() => new Headers({ "x-reauth-password": h })).not.toThrow();
    expect(decodeURIComponent(h)).toBe(pw);
    expect(() => new Headers({ "x-reauth-password": pw })).toThrow();
  });
  it("ohne Passwort kein Header", () => {
    expect(reauthHeaders()).toEqual({});
    expect(reauthHeaders("")).toEqual({});
  });
});

describe("Statistik", () => {
  const now = new Date("2026-11-19T12:00:00Z");
  it("füllt Lücken mit 0 auf, älteste links, heute rechts", () => {
    const rows = fillSeries([{ day: "2026-11-17", views: 3, plays: 1 }], 5, now);
    expect(rows.map((r) => r.day)).toEqual([
      "2026-11-15",
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
    ]);
    expect(rows.map((r) => r.views)).toEqual([0, 0, 3, 0, 0]);
  });
  it("ignoriert Tage außerhalb des Fensters und kommt mit leerer Reihe zurecht", () => {
    expect(fillSeries([{ day: "2020-01-01", views: 9, plays: 9 }], 30, now)).toHaveLength(30);
    expect(sumSeries(fillSeries([{ day: "2020-01-01", views: 9, plays: 9 }], 30, now))).toEqual({
      views: 0,
      plays: 0,
    });
    expect(fillSeries([], 30, now).every((r) => r.views === 0 && r.plays === 0)).toBe(true);
  });
  it("summiert", () => {
    expect(
      sumSeries([
        { day: "a", views: 2, plays: 1 },
        { day: "b", views: 5, plays: 0 },
      ]),
    ).toEqual({ views: 7, plays: 1 });
  });
  it("Balkenanteile: Maximum 1, alles 0 bleibt 0, keine Division durch 0", () => {
    expect(shares([0, 5, 10])).toEqual([0, 0.5, 1]);
    expect(shares([0, 0])).toEqual([0, 0]);
    expect(shares([])).toEqual([]);
    expect(shares([1, 3])).toEqual([0.3333, 1]);
  });
  it("Spitzentag: erster bei Gleichstand, null bei lauter 0", () => {
    const rows = [
      { day: "a", views: 1, plays: 0 },
      { day: "b", views: 4, plays: 0 },
      { day: "c", views: 4, plays: 0 },
    ];
    expect(peakOf(rows, "views")).toEqual({ day: "b", value: 4 });
    expect(peakOf(rows, "plays")).toBeNull();
  });
});

describe("Sicherungen", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 10, 19) - h * 3_600_000).toISOString();
  const now = Date.UTC(2026, 10, 19);
  it("veraltet erst nach mehr als zwei Tagen, leer ist nicht veraltet", () => {
    expect(isStale([], now)).toBe(false);
    expect(isStale([{ createdAt: at(48), sizeBytes: 1 }], now)).toBe(false);
    expect(isStale([{ createdAt: at(49), sizeBytes: 1 }], now)).toBe(true);
    expect(isStale([{ createdAt: "kaputt", sizeBytes: 1 }], now)).toBe(false);
  });
  it("zeigt höchstens 14", () => {
    const items = Array.from({ length: 365 }, (_, i) => ({ createdAt: at(i), sizeBytes: 0 }));
    expect(backupRows(items)).toHaveLength(14);
    expect(backupRows([])).toEqual([]);
  });
  it("Fehlerabbildung von POST /api/backup/run", () => {
    expect(backupRunFailure({ status: 409, data: { error: "busy" } })).toBe("backup.runBusy");
    expect(backupRunFailure({ status: 409, data: { error: "disabled" } })).toBe("backup.runError");
    expect(backupRunFailure({ status: 500, data: { error: "backup_failed" } })).toBe(
      "backup.runError",
    );
    expect(backupRunFailure({ status: 0, data: {} })).toBe("backup.runError");
  });
});

describe("importFailure", () => {
  const f = (status: number, data = {}) => importFailure({ status, data }, "20 GB");
  it("bildet die Statuscodes aus der Spezifikation ab", () => {
    expect(f(400, { error: "invalid", detail: "Name ../x" })).toMatchObject({
      key: "import.errorInvalid",
      detail: "Name ../x",
      retry: false,
    });
    expect(f(413)).toEqual({ key: "import.errorTooLarge", params: { max: "20 GB" }, retry: false });
    expect(f(422).key).toBe("import.errorVersion");
    expect(f(507).key).toBe("import.errorSpace");
    expect(f(0)).toEqual({ key: "import.errorNetwork", retry: true });
    expect(f(500)).toEqual({ key: "import.errorGeneric", retry: true });
    expect(f(418)).toEqual({ key: "import.errorGeneric", retry: false });
  });
  it("429: Limit mit Minuten, eine Minute, parallel belegt", () => {
    expect(f(429, { error: "rate_limited", minutes: 7 })).toMatchObject({
      key: "errors.rateLimited",
      params: { minutes: 7 },
    });
    expect(f(429, { minutes: 1 }).key).toBe("errors.rateLimitedOne");
    expect(f(429, {}).key).toBe("errors.rateLimitedOne");
    expect(f(429, { error: "busy" }).key).toBe("errors.busy");
  });
  it("ein Detail, das kein Text ist, wird nicht angezeigt", () => {
    expect(f(400, { detail: { x: 1 } }).detail).toBeUndefined();
  });
});

describe("Archiv im Browser prüfen", () => {
  it("liest Kopf und Manifest", async () => {
    const r = await inspectArchive(tar(manifest()), 1 << 30, "1 GB");
    expect(r).toEqual({
      ok: true,
      info: {
        exportedAt: "2026-11-01T10:00:00.000Z",
        appVersion: "1.2.3",
        media: 3,
        byType: { image: 2, reel: 0, video: 1, podcast: 0 },
        collections: 1,
        notes: 2,
        settings: true,
      },
    });
  });
  it("Archiv ohne Gedanken (ältere Version): 0", async () => {
    const r = await inspectArchive(tar(manifest({ notes: undefined })), 1 << 30, "1 GB");
    expect(r.ok && r.info.notes).toBe(0);
  });
  it("Einstellungen null: nicht enthalten", async () => {
    const r = await inspectArchive(tar(manifest({ settings: null })), 1 << 30, "1 GB");
    expect(r.ok && r.info.settings).toBe(false);
  });
  const fails = async (blob: Blob, max = 1 << 30) => {
    const r = await inspectArchive(blob, max, "1 GB");
    return r.ok ? "ok" : r.failure.key;
  };
  it("lehnt ab: leer, zu groß, kein Archiv, falscher erster Eintrag, kaputtes JSON", async () => {
    expect(await fails(new Blob([]))).toBe("import.errorEmpty");
    expect(await fails(tar(manifest()), 100)).toBe("import.errorTooLarge");
    expect(await fails(new Blob(["Hallo Welt, das ist kein TAR".repeat(40)]))).toBe(
      "import.errorNotArchive",
    );
    expect(await fails(new Blob([new Uint8Array(10)]))).toBe("import.errorNotArchive");
    expect(await fails(tar(manifest(), "readme.txt"))).toBe("import.errorManifest");
    expect(await fails(tar("{kein json"))).toBe("import.errorManifest");
    expect(await fails(tar(manifest({ media: "x" })))).toBe("import.errorManifest");
  });
  it("lehnt ab: falsche Prüfsumme, falsche Magic, Symlink, abgeschnitten, unbekannte Version/Format", async () => {
    const bad = header("manifest.json", 5);
    bad[0] = 0x58; // Name geändert, Prüfsumme stimmt nicht mehr
    expect(await fails(new Blob([bad, "12345"]))).toBe("import.errorNotArchive");
    expect(await fails(new Blob([header("manifest.json", 5, { magic: "gnutar" }), "12345"]))).toBe(
      "import.errorNotArchive",
    );
    expect(await fails(new Blob([header("manifest.json", 5, { type: 0x32 }), "12345"]))).toBe(
      "import.errorNotArchive",
    );
    expect(await fails(new Blob([header("manifest.json", 999), "{}"]))).toBe(
      "import.errorManifest",
    );
    expect(await fails(tar(manifest({ version: 2 })))).toBe("import.errorVersion");
    expect(await fails(tar(manifest({ format: "andere" })))).toBe("import.errorNotArchive");
    expect(await fails(tar("null"))).toBe("import.errorNotArchive");
  });
  it("Manifest über 16 MB wird gar nicht erst gelesen", async () => {
    expect(await fails(new Blob([header("manifest.json", 17 * 1024 * 1024)]))).toBe(
      "import.errorManifest",
    );
  });
  it("tarHead und summarizeManifest einzeln", () => {
    expect(tarHead(header("manifest.json", 12))).toEqual({ name: "manifest.json", size: 12 });
    expect(tarHead(new Uint8Array(100))).toBeNull();
    expect(summarizeManifest({ format: "hysocial-archive", version: 1 })).toBe("manifest");
    expect(
      summarizeManifest({
        format: "hysocial-archive",
        version: 1,
        exportedAt: "x",
        appVersion: "y",
        media: [{ type: "ufo" }, null],
        collections: [],
        settings: null,
      }),
    ).toMatchObject({ media: 2, byType: { image: 0, reel: 0, video: 0, podcast: 0 } });
  });
});

describe("Sicherungsziel (S3)", () => {
  it("Gründe der Verbindungsprüfung haben je einen Text, Unbekanntes fällt auf 'other'", () => {
    expect(backupReasonKey("dns")).toBe("backupLoc.reasonDns");
    expect(backupReasonKey("endpoint_private")).toBe("backupLoc.reasonEndpointPrivate");
    expect(backupReasonKey("forbidden")).toBe("backupLoc.reasonForbidden");
    expect(backupReasonKey("irgendwas")).toBe("backupLoc.reasonOther");
    expect(backupReasonKey(undefined)).toBe("backupLoc.reasonOther");
  });
  it("Antworten des Tests: ok, Grund im 200, Grund im 400, fehlende Felder, Netz", () => {
    expect(backupTestOutcome({ status: 200, data: { ok: true } })).toEqual({ ok: true });
    expect(backupTestOutcome({ status: 200, data: { ok: false, reason: "auth" } })).toEqual({
      ok: false,
      key: "backupLoc.reasonAuth",
    });
    expect(
      backupTestOutcome({ status: 400, data: { error: "invalid", reason: "endpoint_invalid" } }),
    ).toEqual({ ok: false, key: "backupLoc.reasonEndpointInvalid" });
    expect(backupTestOutcome({ status: 400, data: { error: "secret_required" } })).toEqual({
      ok: false,
      key: "backupLoc.secretRequired",
    });
    expect(backupTestOutcome({ status: 400, data: { error: "invalid" } })).toEqual({
      ok: false,
      key: "backupLoc.fieldsRequired",
    });
    expect(backupTestOutcome({ status: 0, data: {} })).toEqual({
      ok: false,
      key: "backupLoc.testNetwork",
    });
  });
});

describe("pageOf", () => {
  const days = Array.from({ length: 30 }, (_, i) => i);
  it("zeigt 7 Einträge je Seite und begrenzt die Seite auf den gültigen Bereich", () => {
    expect(pageOf(days, 1)).toMatchObject({ rows: days.slice(0, 7), page: 1, pages: 5 });
    expect(pageOf(days, 5).rows).toEqual([28, 29]);
    expect(pageOf(days, 99).page).toBe(5);
    expect(pageOf(days, 0).page).toBe(1);
  });
  it("leere Liste hat eine leere Seite", () => {
    expect(pageOf([], 1)).toMatchObject({ rows: [], page: 1, pages: 1 });
  });
});
