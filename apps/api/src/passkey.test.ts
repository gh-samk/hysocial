import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { credential, owner, session } from "@hysocial/db";

// Die Kryptoprüfung gehört SimpleWebAuthn; hier wird unsere Logik drumherum getestet (Challenge, Zuordnung, Zähler, Session).
vi.mock("@simplewebauthn/server", async (orig) => ({
  ...(await orig<typeof import("@simplewebauthn/server")>()),
  verifyRegistrationResponse: vi.fn(),
  verifyAuthenticationResponse: vi.fn(),
}));
import { verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import { cookieOf, createOwner, env, OWNER, setup } from "./test-helpers.ts";

const reg = vi.mocked(verifyRegistrationResponse);
const auth = vi.mocked(verifyAuthenticationResponse);
const registered = {
  verified: true,
  registrationInfo: {
    credential: { id: "cred-1", publicKey: new Uint8Array([1, 2, 3]), counter: 0 },
  },
} as never;

beforeEach(() => vi.resetAllMocks());

async function passkeySetup(t: ReturnType<typeof setup>) {
  const acct = { token: env.SETUP_TOKEN, name: OWNER.name, email: OWNER.email };
  const opt = (await (await t.call("POST", "/api/setup/passkey-options", acct)).json()) as {
    challengeId: string;
    options: { challenge: string; rp: { id: string } };
  };
  return { acct, opt };
}

describe("Setup mit Passkey", () => {
  it("legt Besitzer mit Passkey an (öffentlicher Schlüssel, kein Passwort)", async () => {
    const t = setup();
    const { acct, opt } = await passkeySetup(t);
    expect(opt.options.rp.id).toBe("hy.example.com");
    reg.mockResolvedValue(registered);
    const res = await t.call("POST", "/api/setup", {
      ...acct,
      method: "passkey",
      challengeId: opt.challengeId,
      response: { id: "cred-1" },
    });
    expect(res.status).toBe(201);
    expect(reg.mock.calls[0]![0]).toMatchObject({
      expectedChallenge: opt.options.challenge,
      expectedOrigin: "https://hy.example.com",
      expectedRPID: "hy.example.com",
    });
    const c = t.db.select().from(credential).get()!;
    expect([c.type, c.externalId, c.secret]).toEqual(["passkey", "cred-1", "AQID"]);
    expect(t.db.select().from(owner).all()).toHaveLength(1);
  });

  it("Challenge ist einmalig; abweichende Konto-Daten werden abgelehnt; verified=false: Token bleibt gültig", async () => {
    const t = setup();
    const { acct, opt } = await passkeySetup(t);
    const send = (extra = {}, id = opt.challengeId) =>
      t.call("POST", "/api/setup", {
        ...acct,
        method: "passkey",
        challengeId: id,
        response: { id: "cred-1" },
        ...extra,
      });
    expect((await send({ email: "anderer@example.com" })).status).toBe(400); // Challenge ist damit verbraucht
    expect((await send()).status).toBe(400);
    const second = await passkeySetup(t);
    reg.mockResolvedValue({ verified: false } as never);
    expect((await send({}, second.opt.challengeId)).status).toBe(400);
    expect(t.db.select().from(owner).all()).toHaveLength(0);
    const third = await passkeySetup(t);
    reg.mockResolvedValue(registered);
    expect((await send({}, third.opt.challengeId)).status).toBe(201);
  });

  it("falsches Setup-Token bei den Optionen: 403", async () => {
    const t = setup();
    const res = await t.call("POST", "/api/setup/passkey-options", {
      token: "falsch",
      name: "A",
      email: "a@example.com",
    });
    expect(res.status).toBe(403);
  });
});

describe("Passkey-Login", () => {
  async function owned() {
    const t = setup();
    const { acct, opt } = await passkeySetup(t);
    reg.mockResolvedValue(registered);
    await t.call("POST", "/api/setup", {
      ...acct,
      method: "passkey",
      challengeId: opt.challengeId,
      response: { id: "cred-1" },
    });
    const options = async () =>
      (await (await t.call("POST", "/api/auth/passkey/options")).json()) as { challengeId: string };
    return { t, options };
  }

  it("verifizierte Antwort: Session, Zähler wird aktualisiert", async () => {
    const { t, options } = await owned();
    auth.mockResolvedValue({ verified: true, authenticationInfo: { newCounter: 7 } } as never);
    const res = await t.call("POST", "/api/auth/passkey/login", {
      challengeId: (await options()).challengeId,
      response: { id: "cred-1" },
    });
    expect(res.status).toBe(200);
    expect((await t.call("GET", "/api/auth/me", undefined, { cookie: cookieOf(res) })).status).toBe(
      200,
    );
    expect(
      t.db.select().from(credential).where(eq(credential.externalId, "cred-1")).get()!.counter,
    ).toBe(7);
  });

  it("Challenge nur einmal verwendbar, unbekannte Credential-ID und verified=false: 401", async () => {
    const { t, options } = await owned();
    auth.mockResolvedValue({ verified: true, authenticationInfo: { newCounter: 1 } } as never);
    const { challengeId } = await options();
    expect(
      (await t.call("POST", "/api/auth/passkey/login", { challengeId, response: { id: "cred-1" } }))
        .status,
    ).toBe(200);
    expect(
      (await t.call("POST", "/api/auth/passkey/login", { challengeId, response: { id: "cred-1" } }))
        .status,
    ).toBe(401);
    expect(
      (
        await t.call("POST", "/api/auth/passkey/login", {
          challengeId: (await options()).challengeId,
          response: { id: "unbekannt" },
        })
      ).status,
    ).toBe(401);
    auth.mockResolvedValue({ verified: false } as never);
    expect(
      (
        await t.call("POST", "/api/auth/passkey/login", {
          challengeId: (await options()).challengeId,
          response: { id: "cred-1" },
        })
      ).status,
    ).toBe(401);
  });

  it("wirft die Prüfung (manipulierte Antwort): 401, Fehlversuche werden gezählt", async () => {
    const { t, options } = await owned();
    auth.mockRejectedValue(new Error("bad signature"));
    for (let i = 0; i < 20; i++) {
      const r = await t.call("POST", "/api/auth/passkey/login", {
        challengeId: (await options()).challengeId,
        response: { id: "cred-1" },
      });
      expect(r.status).toBe(401);
    }
    expect((await t.call("POST", "/api/auth/passkey/options")).status).toBe(429);
  });
});

describe("Passkey-Login: Grenzen", () => {
  it("40 parallele Fehlversuche (Prüfung läuft asynchron): Deckel und Limit pro IP greifen", async () => {
    const t = setup();
    await createOwner(t);
    auth.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return { verified: false } as never;
    });
    t.db
      .insert(credential)
      .values({
        id: "c1",
        ownerId: t.db.select().from(owner).get()!.id,
        type: "passkey",
        externalId: "cred-1",
        secret: "AQID",
        counter: 0,
        createdAt: new Date(),
      })
      .run();
    // Challenges von wechselnden IPs holen, damit nur der Login-Zähler zählt
    const ids = await Promise.all(
      Array.from(
        { length: 40 },
        async (_, i) =>
          (
            (await (
              await t.call("POST", "/api/auth/passkey/options", undefined, {
                ip: `192.0.2.${i + 1}`,
              })
            ).json()) as { challengeId: string }
          ).challengeId,
      ),
    );
    const res = await Promise.all(
      ids.map((challengeId) =>
        t.call("POST", "/api/auth/passkey/login", { challengeId, response: { id: "cred-1" } }),
      ),
    );
    // Deckel: höchstens 5 Prüfungen gleichzeitig je IP, der Rest bekommt 429; das Limit (20) wird nie überschritten
    const wrong = res.filter((r) => r.status === 401).length;
    expect(wrong).toBeGreaterThanOrEqual(1);
    expect(wrong).toBeLessThanOrEqual(20);
    expect(wrong + res.filter((r) => r.status === 429).length).toBe(40);
  });

  it("/passkey/options zählt jede Anfrage pro IP (Challenge-Speicher nicht flutbar): ab der 31. ein 429", async () => {
    const t = setup();
    const call = (ip: string) => t.call("POST", "/api/auth/passkey/options", undefined, { ip });
    for (let i = 0; i < 30; i++) expect((await call("192.0.2.5")).status).toBe(200);
    const res = await call("192.0.2.5");
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
    expect((await call("192.0.2.6")).status).toBe(200);
  });
});

describe("Passkey hinzufügen (angemeldet)", () => {
  it("braucht CSRF; Challenge ist an das Konto gebunden", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    expect(
      (await t.call("POST", "/api/auth/passkey/register-options", undefined, { cookie })).status,
    ).toBe(403);
    const { challengeId } = (await (
      await t.call(
        "POST",
        "/api/auth/passkey/register-options",
        { currentPassword: OWNER.password },
        { cookie, csrf },
      )
    ).json()) as { challengeId: string };
    reg.mockResolvedValue(registered);
    expect(
      (
        await t.call(
          "POST",
          "/api/auth/passkey/register",
          { challengeId, response: { id: "cred-2" } },
          { cookie },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await t.call(
          "POST",
          "/api/auth/passkey/register",
          { challengeId, response: { id: "cred-2" }, label: "  Laptop " },
          { cookie, csrf },
        )
      ).status,
    ).toBe(204);
    const rows = t.db.select().from(credential).all();
    expect(rows.map((c) => c.type).sort()).toEqual(["passkey", "password"]);
    expect(rows.find((c) => c.type === "passkey")?.label).toBe("Laptop");
  });

  it("Name länger als 40 Zeichen: 400, Credential wird nicht angelegt", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    const { challengeId } = (await (
      await t.call(
        "POST",
        "/api/auth/passkey/register-options",
        { currentPassword: OWNER.password },
        { cookie, csrf },
      )
    ).json()) as { challengeId: string };
    reg.mockResolvedValue(registered);
    const res = await t.call(
      "POST",
      "/api/auth/passkey/register",
      { challengeId, response: { id: "cred-3" }, label: "x".repeat(41) },
      { cookie, csrf },
    );
    expect(res.status).toBe(400);
    expect(
      t.db
        .select()
        .from(credential)
        .all()
        .map((c) => c.type),
    ).toEqual(["password"]);
  });

  it("verlangt Re-Auth: ohne/mit falschem Passwort 403, ohne Passwort nur mit frischer Session", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    const options = (body?: object) =>
      t.call("POST", "/api/auth/passkey/register-options", body, { cookie, csrf });
    expect((await options()).status).toBe(403);
    expect((await options({ currentPassword: "falsch-falsch-falsch" })).status).toBe(403);
    expect((await options({ currentPassword: OWNER.password })).status).toBe(200);
    t.db.delete(credential).run();
    expect((await options()).status).toBe(200);
    t.db
      .update(session)
      .set({ createdAt: new Date(Date.now() - 11 * 60_000) })
      .run();
    expect((await options()).status).toBe(403);
  });
});
