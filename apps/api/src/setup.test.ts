import { describe, expect, it } from "vitest";
import { credential, owner, recoveryCode, session } from "@hysocial/db";
import { createOwner, env, OWNER, setup } from "./test-helpers.ts";

const body = { token: env.SETUP_TOKEN, method: "password", ...OWNER };

describe("POST /api/setup", () => {
  it("legt den Besitzer an, gibt 10 Codes einmalig aus und speichert nur Hashes", async () => {
    const t = setup();
    const { res, cookie, recoveryCodes } = await createOwner(t);
    expect(res.status).toBe(201);
    expect(recoveryCodes).toHaveLength(10);
    for (const code of recoveryCodes)
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){2}$/);
    const stored = t.db.select().from(recoveryCode).all();
    expect(stored).toHaveLength(10);
    for (const row of stored) expect(row.codeHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(stored)).not.toContain(recoveryCodes[0]!.replaceAll("-", ""));
    const cred = t.db.select().from(credential).get()!;
    expect(cred.type).toBe("password");
    expect(cred.secret).toMatch(/^\$argon2id\$/);
    expect(t.db.select().from(owner).get()?.email).toBe("sam@example.com");
    expect(cookie).toMatch(/^__Host-session=/);
    expect(await (await t.app.request("/api/setup-status")).json()).toEqual({
      benoetigtSetup: false,
    });
  });

  it("Session-Cookie: httponly, SameSite=Strict, Secure, Path=/", async () => {
    const t = setup();
    const { res } = await createOwner(t);
    const c = res.headers.get("set-cookie")!;
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Strict/i);
    expect(c).toMatch(/Secure/i);
    expect(c).toMatch(/Path=\//);
  });

  it("falsches Token: 403, nichts angelegt, Token bleibt gültig", async () => {
    const t = setup();
    const res = await t.call("POST", "/api/setup", { ...body, token: "falsch" });
    expect(res.status).toBe(403);
    expect(t.db.select().from(owner).all()).toHaveLength(0);
    expect((await t.call("POST", "/api/setup/check", { token: env.SETUP_TOKEN })).status).toBe(204);
  });

  it("ungültige Eingabe (kurzes Passwort): 400, Token nicht verbraucht", async () => {
    const t = setup();
    expect((await t.call("POST", "/api/setup", { ...body, password: "kurz" })).status).toBe(400);
    expect((await t.call("POST", "/api/setup", body)).status).toBe(201);
  });

  it("danach 410, auch bei falschem Token", async () => {
    const t = setup();
    await createOwner(t);
    expect((await t.call("POST", "/api/setup", body)).status).toBe(410);
    expect((await t.call("POST", "/api/setup", { ...body, token: "falsch" })).status).toBe(410);
    expect((await t.call("POST", "/api/setup/check", { token: env.SETUP_TOKEN })).status).toBe(410);
  });

  it("zwei gleichzeitige Anfragen: genau eine gewinnt, ein Besitzer", async () => {
    const t = setup();
    const res = await Promise.all([
      t.call("POST", "/api/setup", body),
      t.call("POST", "/api/setup", body),
    ]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 410]);
    expect(t.db.select().from(owner).all()).toHaveLength(1);
    expect(t.db.select().from(session).all()).toHaveLength(1);
  });

  it("Token-Raten wird pro IP begrenzt (429)", async () => {
    const t = setup();
    for (let i = 0; i < 10; i++) {
      expect((await t.call("POST", "/api/setup/check", { token: "falsch" })).status).toBe(403);
    }
    const res = await t.call("POST", "/api/setup/check", { token: env.SETUP_TOKEN });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
    // andere IP bleibt unberührt
    expect(
      (await t.call("POST", "/api/setup/check", { token: env.SETUP_TOKEN }, { ip: "198.51.100.9" }))
        .status,
    ).toBe(204);
  });

  it("Anfrage ohne passenden Origin: 403", async () => {
    const t = setup();
    expect(
      (await t.call("POST", "/api/setup", body, { origin: "https://evil.example" })).status,
    ).toBe(403);
    expect((await t.call("POST", "/api/setup", body, { origin: null })).status).toBe(403);
    expect(t.db.select().from(owner).all()).toHaveLength(0);
  });
});
