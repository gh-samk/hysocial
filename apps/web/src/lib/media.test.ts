import { describe, expect, it } from "vitest";
import {
  buildPatch,
  charsLeftAnnounce,
  editDirty,
  editValuesOf,
  errorKey,
  isFiltered,
  isRestrictive,
  listUrl,
  mergeFirstPage,
  NO_FILTER,
  passwordProblem,
  embedUrl,
  relUrl,
  shouldPoll,
  statusKey,
  validateEdit,
  type EditValues,
  type MediaItem,
} from "./media.ts";

const item = (id: string, createdAt: string, over: Partial<MediaItem> = {}): MediaItem => ({
  id,
  publicId: id,
  type: "image",
  title: null,
  description: null,
  width: null,
  height: null,
  durationMs: null,
  sizeBytes: null,
  visibility: "private",
  hasPassword: false,
  status: "ready",
  error: null,
  previewUrl: null,
  createdAt,
  publishedAt: null,
  season: null,
  episode: null,
  explicit: false,
  posterSource: "auto",
  createdVia: "user",
  createdBy: { via: "user" },
  draft: false,
  ...over,
});
const values = (over: Partial<EditValues> = {}): EditValues => ({
  title: "",
  description: "",
  visibility: "private",
  password: "",
  tags: [],
  season: "",
  episode: "",
  explicit: false,
  ...over,
});
const priv = { visibility: "private", hasPassword: false } as const;

describe("Statustexte", () => {
  it("ordnet Status und Fehlercodes Schlüsseln zu", () => {
    expect(statusKey("processing")).toBe("media.statusProcessing");
    expect(errorKey("unsupported")).toBe("media.errorUnsupported");
    expect(errorKey("corrupt")).toBe("media.errorCorrupt");
    expect(errorKey("ffmpeg_timeout")).toBe("media.errorProcessing");
    expect(errorKey(null)).toBe("media.statusFailedHint");
  });
});

describe("shouldPoll", () => {
  it("nur solange etwas hochgeladen oder verarbeitet wird", () => {
    expect(shouldPoll([])).toBe(false);
    expect(shouldPoll([{ status: "ready" }, { status: "failed" }])).toBe(false);
    expect(shouldPoll([{ status: "ready" }, { status: "processing" }])).toBe(true);
    expect(shouldPoll([{ status: "uploading" }])).toBe(true);
  });
});

describe("passwordProblem", () => {
  it("verlangt bei Wechsel auf Passwort eines, mindestens 8 Zeichen", () => {
    expect(passwordProblem(values({ visibility: "password" }), priv)).toBe(
      "visibility.passwordRequired",
    );
    expect(passwordProblem(values({ visibility: "password", password: "kurz" }), priv)).toBe(
      "visibility.passwordShort",
    );
    expect(
      passwordProblem(values({ visibility: "password", password: "langgenug" }), priv),
    ).toBeNull();
    expect(
      passwordProblem(values({ visibility: "password", password: "x".repeat(257) }), priv),
    ).toBe("errors.passwordLong");
  });
  it("bereits gesetztes Passwort darf leer bleiben, anderswo ist es egal", () => {
    const set = { visibility: "password", hasPassword: true } as const;
    expect(passwordProblem(values({ visibility: "password" }), set)).toBeNull();
    expect(passwordProblem(values({ visibility: "password", password: "kurz" }), set)).toBe(
      "visibility.passwordShort",
    );
    expect(passwordProblem(values({ visibility: "public", password: "kurz" }), priv)).toBeNull();
  });
});

describe("validateEdit / buildPatch", () => {
  it("meldet zu lange Texte mit Grenze", () => {
    const e = validateEdit(values({ title: "a".repeat(121), description: "b".repeat(2001) }), priv);
    expect(e.title).toEqual({ key: "media.errorTitleLong", params: { max: 120 } });
    expect(e.description?.params?.max).toBe(2000);
    expect(validateEdit(values({ title: "a".repeat(120) }), priv)).toEqual({});
  });
  it("sendet das Passwort nur mit Stufe Passwort und nur wenn eingegeben", () => {
    expect(
      buildPatch(values({ visibility: "password", password: "langgenug" }), "image").password,
    ).toBe("langgenug");
    expect(buildPatch(values({ visibility: "password" }), "image")).not.toHaveProperty("password");
    expect(
      buildPatch(values({ visibility: "public", password: "verworfen!" }), "image"),
    ).not.toHaveProperty("password");
  });
});

describe("Tags, Staffel und Folge", () => {
  it("prüft Staffel und Folge: leer ok, sonst ganze Zahl 1–9999", () => {
    for (const ok of ["", " ", "1", "9999"])
      expect(validateEdit(values({ season: ok, episode: ok }), priv), ok).toEqual({});
    for (const bad of ["0", "10000", "1.5", "-1", "abc", "1e3", "12345"]) {
      const e = validateEdit(values({ season: bad, episode: "2" }), priv);
      expect(e.season, bad).toEqual({ key: "episode.errorNumber" });
      expect(e.episode).toBeUndefined();
    }
  });
  it("sendet Tags immer, Folgenfelder nur bei Podcast (null löscht)", () => {
    const v = values({ tags: ["a", "b"], season: "2", episode: "", explicit: true });
    expect(buildPatch(v, "image")).toEqual({
      title: "",
      description: "",
      visibility: "private",
      tags: ["a", "b"],
    });
    expect(buildPatch(v, "podcast")).toMatchObject({ season: 2, episode: null, explicit: true });
  });
  it("Änderungen: Tag-Reihenfolge zählt nicht, Inhalt schon", () => {
    const base = item("a", "2026-01-01T00:00:00Z", {
      type: "podcast",
      tags: ["x", "y"],
      season: 1,
    });
    const same = values({ tags: ["y", "x"], season: "1" });
    expect(editDirty(same, base)).toBe(false);
    expect(editDirty({ ...same, tags: ["x"] }, base)).toBe(true);
    expect(editDirty({ ...same, season: "" }, base)).toBe(true);
    expect(editDirty({ ...same, explicit: true }, base)).toBe(true);
    expect(editValuesOf(base)).toEqual({ ...same, tags: ["x", "y"] });
  });
});

describe("Sichtbarkeit und Änderungen", () => {
  it("Hinweis nur bei restriktiverer Stufe", () => {
    expect(isRestrictive("public", "private")).toBe(true);
    expect(isRestrictive("unlisted", "password")).toBe(true);
    expect(isRestrictive("private", "public")).toBe(false);
    expect(isRestrictive("password", "password")).toBe(false);
  });
  it("erkennt Änderungen, leere Felder entsprechen null", () => {
    const base = item("a", "2026-01-01T00:00:00Z");
    expect(editDirty(values(), base)).toBe(false);
    expect(editDirty(values({ title: "x" }), base)).toBe(true);
    expect(editDirty(values({ password: "x" }), base)).toBe(true);
  });
});

describe("mergeFirstPage", () => {
  const a = item("a", "2026-01-04T00:00:00Z");
  const b = item("b", "2026-01-03T00:00:00Z");
  const c = item("c", "2026-01-02T00:00:00Z");
  const d = item("d", "2026-01-01T00:00:00Z");

  it("ohne weitere Seite ersetzt die frische Liste alles (gelöschte verschwinden)", () => {
    expect(
      mergeFirstPage({ items: [a, b, c], nextCursor: null }, { items: [a, c], nextCursor: null })
        .items,
    ).toEqual([a, c]);
  });
  it("behält ältere, bereits nachgeladene Einträge und aktualisiert die ersten", () => {
    const fresh = item("a", a.createdAt, { status: "processing" });
    const r = mergeFirstPage(
      { items: [a, b, c, d], nextCursor: "n2" },
      { items: [fresh, b], nextCursor: "n1" },
    );
    expect(r.items.map((i) => i.id)).toEqual(["a", "b", "c", "d"]);
    expect(r.items[0]?.status).toBe("processing");
    expect(r.nextCursor).toBe("n2");
  });
  it("neuer Eintrag steht vorn", () => {
    const n = item("n", "2026-01-05T00:00:00Z");
    const r = mergeFirstPage(
      { items: [a, b], nextCursor: "x" },
      { items: [n, a], nextCursor: "y" },
    );
    expect(r.items.map((i) => i.id)).toEqual(["n", "a", "b"]);
  });
});

describe("relUrl", () => {
  it("macht aus der absoluten Datei-URL Pfad plus Signatur", () => {
    expect(relUrl("https://hy.example.org/api/files/abc/web?exp=1&sig=x")).toBe(
      "/api/files/abc/web?exp=1&sig=x",
    );
  });
});

describe("charsLeftAnnounce", () => {
  it("meldet in Zehnerschritten, unter 10 genau, nie negativ", () => {
    expect(charsLeftAnnounce(24)).toBe(20);
    expect(charsLeftAnnounce(10)).toBe(10);
    expect(charsLeftAnnounce(3)).toBe(3);
    expect(charsLeftAnnounce(-4)).toBe(0);
  });
});

describe("embedUrl", () => {
  it("hängt e=1 an, mit und ohne Signatur-Query", () => {
    expect(embedUrl("https://hy.example.org/api/files/abc/web")).toBe("/api/files/abc/web?e=1");
    expect(embedUrl("/api/files/abc/web?exp=1&sig=x")).toBe("/api/files/abc/web?exp=1&sig=x&e=1");
    expect(embedUrl("/api/files/abc/web?e=0")).toBe("/api/files/abc/web?e=1");
  });
});

describe("Beitragsliste: Filter", () => {
  it("baut die Abfrage: Sichtbarkeit und Verarbeitungszustand getrennt, Suche, KI, Cursor", () => {
    expect(listUrl(NO_FILTER)).toBe("/api/media?");
    expect(listUrl({ type: "video", status: "failed", q: " Meer ", ai: false })).toBe(
      "/api/media?type=video&status=failed&q=Meer",
    );
    expect(listUrl({ ...NO_FILTER, status: "public", ai: true }, "c 1")).toBe(
      "/api/media?visibility=public&created_via=ai&cursor=c+1",
    );
    expect(listUrl({ ...NO_FILTER, status: "processing" })).toBe("/api/media?status=processing");
  });

  it("erkennt einen aktiven Filter; nur Leerraum in der Suche zählt nicht", () => {
    expect(isFiltered(NO_FILTER)).toBe(false);
    expect(isFiltered({ ...NO_FILTER, q: "  " })).toBe(false);
    expect(isFiltered({ ...NO_FILTER, ai: true })).toBe(true);
    expect(isFiltered({ ...NO_FILTER, type: "reel" })).toBe(true);
  });
});
