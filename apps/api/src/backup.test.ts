import { mkdtempSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { createOwner, env, ORIGIN, setup } from "./test-helpers.ts";

async function fixture(keep?: number) {
  const t = setup();
  const o = await createOwner(t);
  const dataDir = mkdtempSync(join(tmpdir(), "hy-bk-"));
  // Datei-DB: VACUUM INTO einer :memory:-DB wäre auch möglich, die echte Konfiguration ist aber dateibasiert.
  const app = createApp({ ...env, DATA_DIR: dataDir, BACKUP_KEEP: keep }, t.db);
  const req = (method: string, auth: boolean, csrf = true) =>
    app.request("/api/backup/" + (method === "GET" ? "status" : "run"), {
      method,
      headers: {
        origin: ORIGIN,
        ...(auth ? { cookie: o.cookie } : {}),
        ...(auth && csrf ? { "x-csrf-token": o.csrf } : {}),
      },
    });
  return { req, dir: join(dataDir, "backups") };
}

describe("Backup-Routen", () => {
  it("ohne Session 401, ohne CSRF-Token 403", async () => {
    const f = await fixture();
    expect((await f.req("GET", false)).status).toBe(401);
    expect((await f.req("POST", false)).status).toBe(401);
    expect((await f.req("POST", true, false)).status).toBe(403);
  });

  it("Status leer, Lauf 200, danach Liste ohne Dateinamen/Pfad; Datei 0600", async () => {
    const f = await fixture();
    expect(await (await f.req("GET", true)).json()).toEqual({ keep: 7, items: [], last: null });
    const run = await f.req("POST", true);
    expect(run.status).toBe(200);
    const { item } = (await run.json()) as { item: { createdAt: string; sizeBytes: number } };
    const text = await (await f.req("GET", true)).text();
    expect(JSON.parse(text)).toMatchObject({ items: [item], last: { ok: true } });
    expect(text).not.toMatch(/hysocial-|\.db|\//);
    const file = readdirSync(f.dir).find((n) => n.endsWith(".db"))!;
    expect(statSync(join(f.dir, file)).mode & 0o777).toBe(0o600);
  });

  it("BACKUP_KEEP=0: Lauf abgelehnt (409)", async () => {
    const f = await fixture(0);
    expect((await f.req("POST", true)).status).toBe(409);
  });
});
