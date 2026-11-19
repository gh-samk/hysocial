import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { media, owner, session } from "@hysocial/db";
import pkg from "../package.json" with { type: "json" };
import { env, OWNER, setup } from "./test-helpers.ts";
import { needsSetup } from "./setup-token.ts";
import { fixture } from "./media/test-fixture.ts";

const TOKEN = env.METRICS_TOKEN;
const get = (app: ReturnType<typeof setup>["app"], auth?: string) =>
  app.request("/api/metrics", { headers: auth ? { Authorization: auth } : {} });

describe("GET /api/health und /api/setup-status", () => {
  it("antwortet ohne Auth", async () => {
    const { app } = setup();
    expect(await (await app.request("/api/health")).json()).toEqual({ status: "ok" });
    expect(await (await app.request("/api/setup-status")).json()).toEqual({ benoetigtSetup: true });
  });
});

describe("Frame-Schutz", () => {
  it("alle API-Antworten tragen X-Frame-Options und frame-ancestors", async () => {
    const { app, call } = setup();
    for (const path of [
      "/api/health",
      "/api/metrics",
      "/api/oembed",
      "/api/nichts",
      "/api/public/feed-items",
    ]) {
      const res = await app.request(path);
      expect(res.headers.get("x-frame-options"), path).toBe("DENY");
      expect(res.headers.get("content-security-policy"), path).toBe("frame-ancestors 'none'");
    }
    const csrf = await call("POST", "/api/auth/login", {}, { origin: "https://evil.example" });
    expect(csrf.status).toBe(403);
    expect(csrf.headers.get("x-frame-options")).toBe("DENY");
  });
});

describe("Cache-Control", () => {
  it("Antworten mit Sitzung: no-store; öffentliche Listen und Dateien entscheiden selbst", async () => {
    const f = await fixture();
    for (const path of [
      "/api/auth/me",
      "/api/media",
      "/api/collections",
      "/api/settings/site",
      "/api/stats",
      "/api/backup/status",
    ]) {
      const res = await f.req("GET", path, undefined, true);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("cache-control"), path).toBe("no-store");
    }
    expect((await f.req("GET", "/api/media")).headers.get("cache-control")).toBe("no-store"); // 401
    expect((await f.req("GET", "/api/public/media")).headers.get("cache-control")).toBeNull();
    expect(
      (await f.req("GET", "/api/files/abcdefghijklmnop/web")).headers.get("cache-control"),
    ).toBe("no-store"); // eigener Header der Datei-Route
  });
});

describe("Fehlerbehandlung", () => {
  it("zu großer Body: 413 too_large", async () => {
    const { call } = setup();
    const res = await call("POST", "/api/auth/login", {
      email: "a@example.com",
      password: "x".repeat(70_000),
    });
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
  });

  it("unbehandelter Fehler: generische 500-Antwort ohne Details, Setup-Token bleibt gültig", async () => {
    const t = setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    t.db.run(sql`drop table recovery_code`); // lässt die Setup-Transaktion nach dem Token-Verbrauch scheitern
    const res = await t.call("POST", "/api/setup", {
      token: env.SETUP_TOKEN,
      method: "password",
      ...OWNER,
    });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "server" });
    expect(log.mock.calls.flat().join(" ")).not.toMatch(/recovery_code|no such table/);
    log.mockRestore();
    expect(needsSetup(t.db)).toBe(true);
    expect(t.db.select().from(owner).all()).toHaveLength(0);
  });
});

describe("GET /api/metrics", () => {
  it.each([undefined, "Bearer falsch", `Basic ${TOKEN}`, "Bearer ", TOKEN])(
    "401 bei Authorization=%s",
    async (auth) => {
      const { app } = setup();
      const res = await get(app, auth);
      expect(res.status).toBe(401);
      expect(await res.text()).not.toContain(TOKEN);
    },
  );

  it("liefert den Vertrag mit gültigem Token", async () => {
    const { app, db } = setup();
    const res = await get(app, `Bearer ${TOKEN}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      datenbank: "erreichbar",
      aktivePersonen: 0,
      kreise: null,
      letzterEintragAm: null,
      letzteAnmeldungAm: null,
      appVersion: pkg.version,
      organisationsnameStimmt: null,
    });

    const now = new Date("2026-01-02T03:04:05.000Z");
    db.insert(owner)
      .values({ id: "o1", name: "Anna Muster", email: "a@example.com", createdAt: now })
      .run();
    db.insert(session).values({ id: "s1", ownerId: "o1", createdAt: now, expiresAt: now }).run();
    const body = (await (await get(app, `Bearer ${TOKEN}`)).json()) as Record<string, unknown>;
    expect(body.letzteAnmeldungAm).toBe("2026-01-02T03:04:05.000Z");
    expect(body.aktivePersonen).toBe(0); // Anmeldung liegt über 30 Tage zurück
    db.update(session).set({ createdAt: new Date() }).run();
    expect(
      ((await (await get(app, `Bearer ${TOKEN}`)).json()) as { aktivePersonen: number })
        .aktivePersonen,
    ).toBe(1);
  });

  it("letzterEintragAm: jüngstes publishedAt fertiger Medien als ISO; keine Titel oder Namen im JSON", async () => {
    const { app, db } = setup();
    const at = (iso: string) => new Date(iso);
    db.insert(owner)
      .values({
        id: "o1",
        name: "Anna Muster",
        email: "a@example.com",
        createdAt: at("2026-01-01"),
      })
      .run();
    const m = (id: string, status: "ready" | "processing", publishedAt: Date | null) =>
      db
        .insert(media)
        .values({
          id,
          ownerId: "o1",
          publicId: id.padEnd(16, "a"),
          type: "image",
          title: "Geheimer Titel",
          status,
          publishedAt,
          createdAt: at("2026-01-01"),
          updatedAt: at("2026-01-01"),
        })
        .run();
    m("m1", "ready", at("2026-02-03T04:05:06.000Z"));
    m("m2", "ready", at("2026-02-01T00:00:00.000Z"));
    m("m3", "processing", at("2026-03-01T00:00:00.000Z")); // unfertig zählt nicht
    const text = await (await get(app, `Bearer ${TOKEN}`)).text();
    expect((JSON.parse(text) as Record<string, unknown>).letzterEintragAm).toBe(
      "2026-02-03T04:05:06.000Z",
    );
    expect(text).not.toMatch(/Geheimer Titel|Anna|Muster|example\.com/);
  });

  it("Schlüsselmenge ist der Vertrag mit saas-instant (unverändert)", async () => {
    const { app } = setup();
    const body = (await (await get(app, `Bearer ${TOKEN}`)).json()) as object;
    expect(Object.keys(body).sort()).toEqual(
      [
        "aktivePersonen",
        "appVersion",
        "datenbank",
        "kreise",
        "letzteAnmeldungAm",
        "letzterEintragAm",
        "organisationsnameStimmt",
      ].sort(),
    );
  });

  it("appVersion ist die Version aus package.json und aus .release-please-manifest.json", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../../../.release-please-manifest.json", import.meta.url), "utf8"),
    ) as Record<string, string>;
    expect(manifest["."]).toBe(pkg.version);
  });

  it("Schema ohne Rücksicht auf Groß-/Kleinschreibung (RFC 7235)", async () => {
    const { app } = setup();
    expect((await get(app, `bearer ${TOKEN}`)).status).toBe(200);
    expect((await get(app, `BEARER ${TOKEN}`)).status).toBe(200);
  });

  it("meldet gestoert bei defekter Datenbank", async () => {
    const { app, db } = setup();
    db.$client.close();
    const body = (await (await get(app, `Bearer ${TOKEN}`)).json()) as Record<string, unknown>;
    expect(body.datenbank).toBe("gestoert");
  });
});
