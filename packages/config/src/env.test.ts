import { describe, expect, it, vi } from "vitest";
import { loadEnv } from "./env.ts";

const valid = {
  APP_URL: "https://hy.example.org",
  SETUP_TOKEN: "s".repeat(20),
  METRICS_TOKEN: "m".repeat(20),
  SESSION_SECRET: "x".repeat(32),
  CONFIG_KEY: "k".repeat(32),
};

describe("loadEnv", () => {
  it("übernimmt Pflichtwerte und setzt Standards", () => {
    const env = loadEnv(valid);
    expect(env.DATA_DIR).toBe("/data");
    expect(env.COOKIE_SECURE).toBe(true);
    expect(env.NODE_ENV).toBe("production");
    expect(env.DEFAULT_LOCALE).toBe("de");
    expect(() => loadEnv({ ...valid, DEFAULT_LOCALE: "fr" })).toThrow(/DEFAULT_LOCALE/);
    expect(env.SMTP_HOST).toBeUndefined();
  });

  it("liest COOKIE_SECURE=false und SMTP_*", () => {
    const env = loadEnv({
      ...valid,
      COOKIE_SECURE: "false",
      SMTP_HOST: "mail",
      SMTP_FROM: "a@b.de",
      SMTP_PORT: "587",
    });
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.SMTP_PORT).toBe(587);
  });

  it("meldet alle fehlenden Pflichtwerte, ohne Werte zu nennen", () => {
    expect(() => loadEnv({ SETUP_TOKEN: "zu-kurz" })).toThrow(
      /APP_URL[\s\S]*SETUP_TOKEN[\s\S]*METRICS_TOKEN[\s\S]*SESSION_SECRET[\s\S]*CONFIG_KEY/,
    );
    expect(() => loadEnv({ SETUP_TOKEN: "zu-kurz" })).not.toThrow(/zu-kurz/);
  });

  it("behandelt leere Strings als fehlend", () => {
    expect(() => loadEnv({ ...valid, APP_URL: "" })).toThrow(/APP_URL/);
  });

  it("lehnt ungültige APP_URL und COOKIE_SECURE ab", () => {
    expect(() => loadEnv({ ...valid, APP_URL: "kein-url" })).toThrow(/APP_URL/);
    expect(() => loadEnv({ ...valid, COOKIE_SECURE: "ja" })).toThrow(/COOKIE_SECURE/);
  });

  it("APP_URL nur http/https", () => {
    for (const url of ["ftp://hy.example.org", "javascript:alert(1)", "file:///etc/passwd"])
      expect(() => loadEnv({ ...valid, APP_URL: url }), url).toThrow(/APP_URL/);
    expect(loadEnv({ ...valid, APP_URL: "http://localhost:4321" }).APP_URL).toBe(
      "http://localhost:4321",
    );
  });

  it("SMTP nur vollständig: HOST braucht FROM, USER braucht PASS", () => {
    expect(() => loadEnv({ ...valid, SMTP_HOST: "mail" })).toThrow(/SMTP_HOST/);
    expect(() => loadEnv({ ...valid, SMTP_FROM: "a@b.de" })).toThrow(/SMTP_HOST/);
    expect(() =>
      loadEnv({ ...valid, SMTP_HOST: "mail", SMTP_FROM: "a@b.de", SMTP_USER: "u" }),
    ).toThrow(/SMTP_USER/);
  });

  it("setzt Medien-Standards und prüft MAX_UPLOAD_MB", () => {
    const env = loadEnv({ ...valid, DATA_DIR: "/x" });
    expect(env.MEDIA_DIR).toBe("/x/media");
    expect(env.STORAGE_DRIVER).toBe("local");
    expect(env.MAX_UPLOAD_MB).toBe(4096);
    expect(loadEnv({ ...valid, MEDIA_DIR: "/mnt/box" }).MEDIA_DIR).toBe("/mnt/box");
    for (const bad of ["0", "-1", "1.5", "abc", "102401"])
      expect(() => loadEnv({ ...valid, MAX_UPLOAD_MB: bad })).toThrow(/MAX_UPLOAD_MB/);
  });

  it("prüft MAX_IMPORT_MB und BACKUP_KEEP (Standards und Grenzen)", () => {
    const env = loadEnv(valid);
    expect([env.MAX_IMPORT_MB, env.BACKUP_KEEP]).toEqual([20_480, 7]);
    expect(loadEnv({ ...valid, MAX_IMPORT_MB: "1048576", BACKUP_KEEP: "0" })).toMatchObject({
      MAX_IMPORT_MB: 1_048_576,
      BACKUP_KEEP: 0,
    });
    expect(loadEnv({ ...valid, BACKUP_KEEP: "365" }).BACKUP_KEEP).toBe(365);
    for (const bad of ["0", "-1", "1.5", "abc", "1048577"])
      expect(() => loadEnv({ ...valid, MAX_IMPORT_MB: bad })).toThrow(/MAX_IMPORT_MB/);
    for (const bad of ["-1", "1.5", "abc", "366"])
      expect(() => loadEnv({ ...valid, BACKUP_KEEP: bad })).toThrow(/BACKUP_KEEP/);
  });

  it("verlangt bei STORAGE_DRIVER=s3 alle S3-Felder", () => {
    expect(() => loadEnv({ ...valid, STORAGE_DRIVER: "s3" })).toThrow(
      /S3_ENDPOINT[\s\S]*S3_BUCKET[\s\S]*S3_ACCESS_KEY[\s\S]*S3_SECRET_KEY/,
    );
    expect(() => loadEnv({ ...valid, STORAGE_DRIVER: "ftp" })).toThrow(/STORAGE_DRIVER/);
    const ok = loadEnv({
      ...valid,
      STORAGE_DRIVER: "s3",
      S3_ENDPOINT: "https://s3.example.com",
      S3_BUCKET: "b",
      S3_ACCESS_KEY: "a",
      S3_SECRET_KEY: "s",
    });
    expect(ok.S3_REGION).toBe("us-east-1");
  });

  it("Vertrag 2: ORGANISATION_* alle drei oder keine (sonst aus mit Warnung), Token und Schlüssel ab 32 Zeichen", () => {
    const hub = {
      ORGANISATION_TOKEN: "o".repeat(32),
      ORGANISATION_SIGNING_KEY: "s".repeat(32),
      ORGANISATION_NOTIFY_URL: "https://hub.example.com/api/organisation/notice/abc",
    };
    expect(loadEnv(valid).ORGANISATION_TOKEN).toBeUndefined();
    expect(loadEnv({ ...valid, ...hub }).ORGANISATION_NOTIFY_URL).toBe(hub.ORGANISATION_NOTIFY_URL);
    // Nur ein Teil: kein Absturz, der Abgleich ist aus, eine laute Warnung ohne Werte steht im Log
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const half = loadEnv({ ...valid, ORGANISATION_TOKEN: hub.ORGANISATION_TOKEN });
    expect([
      half.ORGANISATION_TOKEN,
      half.ORGANISATION_SIGNING_KEY,
      half.ORGANISATION_NOTIFY_URL,
    ]).toEqual([undefined, undefined, undefined]);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/AUSGESCHALTET/);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(hub.ORGANISATION_TOKEN);
    warn.mockRestore();
    expect(() => loadEnv({ ...valid, ...hub, ORGANISATION_TOKEN: "kurz" })).toThrow(
      /ORGANISATION_TOKEN/,
    );
    expect(() => loadEnv({ ...valid, ...hub, ORGANISATION_SIGNING_KEY: "kurz" })).toThrow(
      /ORGANISATION_SIGNING_KEY/,
    );
    expect(() => loadEnv({ ...valid, ...hub, ORGANISATION_NOTIFY_URL: "ftp://x" })).toThrow(
      /ORGANISATION_NOTIFY_URL/,
    );
    // Leere Compose-Variablen zählen als nicht gesetzt
    expect(
      loadEnv({
        ...valid,
        ORGANISATION_TOKEN: "",
        ORGANISATION_SIGNING_KEY: "",
        ORGANISATION_NOTIFY_URL: "",
      }).ORGANISATION_TOKEN,
    ).toBeUndefined();
  });
});
