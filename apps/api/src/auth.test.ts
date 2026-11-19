import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { credential, openDb, passwordReset, rateLimit, recoveryCode, session } from "@hysocial/db";
import { createApp } from "./app.ts";
import { rateKey } from "./rate-limit.ts";
import { cookieOf, createOwner, env, ORIGIN, OWNER, setup } from "./test-helpers.ts";

const login = (
  t: ReturnType<typeof setup>,
  o: Parameters<typeof t.call>[3] = {},
  password = OWNER.password,
) => t.call("POST", "/api/auth/login", { email: OWNER.email, password }, o);

describe("Login und Session", () => {
  it("richtiges Passwort: Session, /me liefert Konto und CSRF-Token", async () => {
    const t = setup();
    await createOwner(t);
    const res = await login(t);
    expect(res.status).toBe(200);
    const me = await t.call("GET", "/api/auth/me", undefined, { cookie: cookieOf(res) });
    expect(await me.json()).toMatchObject({ name: "Sam", email: "sam@example.com" });
  });

  it("falsches Passwort und unbekannte E-Mail: identische Antwort", async () => {
    const t = setup();
    await createOwner(t);
    const wrong = await login(t, {}, "falsches passwort!!");
    const unknown = await t.call("POST", "/api/auth/login", {
      email: "x@example.com",
      password: "irgendwas123456",
    });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  it("Passwort mit 257 Zeichen: 400, kein Zähler und keine rate_limit-Zeile", async () => {
    const t = setup();
    await createOwner(t);
    expect((await login(t, {}, "a".repeat(257))).status).toBe(400);
    expect(t.db.select().from(rateLimit).all()).toEqual([]);
  });

  it("Rotation: neues Token pro Login, mitgeschickte alte Session wird ungültig", async () => {
    const t = setup();
    const first = await createOwner(t);
    const second = await login(t, { cookie: first.cookie });
    expect(cookieOf(second)).not.toBe(first.cookie);
    expect((await t.call("GET", "/api/auth/me", undefined, { cookie: first.cookie })).status).toBe(
      401,
    );
    expect(
      (await t.call("GET", "/api/auth/me", undefined, { cookie: cookieOf(second) })).status,
    ).toBe(200);
  });

  it("ohne Cookie oder mit abgelaufener Session: 401", async () => {
    const t = setup();
    const { cookie } = await createOwner(t);
    expect((await t.call("GET", "/api/auth/me")).status).toBe(401);
    t.db
      .update(session)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .run();
    expect((await t.call("GET", "/api/auth/me", undefined, { cookie })).status).toBe(401);
  });

  it("COOKIE_SECURE=false: einfacher Name, kein Secure, weiter httponly + Strict", async () => {
    const db = openDb(":memory:");
    const app = createApp({ ...env, COOKIE_SECURE: false }, db);
    const res = await app.request("/api/setup", {
      method: "POST",
      headers: { origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ token: env.SETUP_TOKEN, method: "password", ...OWNER }),
    });
    const c = res.headers.get("set-cookie")!;
    expect(c).toMatch(/^session=/);
    expect(c).not.toMatch(/Secure/i);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Strict/i);
  });
});

describe("CSRF", () => {
  it("Logout braucht Origin und CSRF-Token", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    expect((await t.call("POST", "/api/auth/logout", undefined, { cookie })).status).toBe(403);
    expect(
      (await t.call("POST", "/api/auth/logout", undefined, { cookie, csrf: "falsch" })).status,
    ).toBe(403);
    expect(
      (
        await t.call("POST", "/api/auth/logout", undefined, {
          cookie,
          csrf,
          origin: "https://evil.example",
        })
      ).status,
    ).toBe(403);
    expect((await t.call("GET", "/api/auth/me", undefined, { cookie })).status).toBe(200);
    expect((await t.call("POST", "/api/auth/logout", undefined, { cookie, csrf })).status).toBe(
      204,
    );
    expect((await t.call("GET", "/api/auth/me", undefined, { cookie })).status).toBe(401);
  });

  it("CSRF-Token einer anderen Session gilt nicht", async () => {
    const t = setup();
    const a = await createOwner(t);
    const b = await login(t);
    const csrfB = ((await b.json()) as { csrf: string }).csrf;
    expect(
      (await t.call("POST", "/api/auth/logout", undefined, { cookie: a.cookie, csrf: csrfB }))
        .status,
    ).toBe(403);
  });

  it("Login von fremdem Origin: 403", async () => {
    const t = setup();
    await createOwner(t);
    expect((await login(t, { origin: "https://evil.example" })).status).toBe(403);
  });
});

describe("Rate-Limit", () => {
  it("pro IP: nach 20 Fehlversuchen 429, andere IP frei", async () => {
    const t = setup();
    await createOwner(t);
    for (let i = 0; i < 20; i++) {
      const r = await t.call(
        "POST",
        "/api/auth/login",
        { email: `u${i}@example.com`, password: "x" },
        { ip: "192.0.2.5" },
      );
      expect(r.status).toBe(401);
    }
    expect((await login(t, { ip: "192.0.2.5" })).status).toBe(429);
    expect((await login(t, { ip: "192.0.2.6" })).status).toBe(200);
  });

  it("Brute-Force je IP und Konto: nach 10 Fehlversuchen von derselben IP 429, auch mit richtigem Passwort", async () => {
    const t = setup();
    await createOwner(t);
    for (let i = 0; i < 10; i++)
      expect((await login(t, { ip: "192.0.2.10" }, "falsch-falsch-falsch")).status).toBe(401);
    const res = await login(t, { ip: "192.0.2.10" });
    expect(res.status).toBe(429);
    expect(((await res.json()) as { minutes: number }).minutes).toBeGreaterThan(0);
  });

  it("10 Fehlversuche einer fremden IP sperren den Besitzer von anderer IP nicht (Login, Recovery, Re-Auth, Export-Ticket)", async () => {
    const t = setup();
    await createOwner(t);
    for (let i = 0; i < 10; i++)
      expect((await login(t, { ip: "192.0.2.10" }, "falsch-falsch-falsch")).status).toBe(401);
    const owner = { ip: "192.0.2.77" };
    const res = await login(t, owner);
    expect(res.status).toBe(200);
    const { csrf } = (await res.json()) as { csrf: string };
    const cookie = cookieOf(res);
    const reauth = await t.call(
      "POST",
      "/api/auth/recovery-codes",
      { currentPassword: OWNER.password },
      { ...owner, cookie, csrf },
    );
    expect(reauth.status).toBe(200);
    const { recoveryCodes } = (await reauth.json()) as { recoveryCodes: string[] }; // die alten sind jetzt ungültig
    expect(
      (
        await t.call(
          "POST",
          "/api/auth/recovery",
          { email: OWNER.email, code: recoveryCodes[0] },
          owner,
        )
      ).status,
    ).toBe(200);
  });

  it("weiches Konto-Limit: 50 Fehlversuche aus mehreren IPs verzögern nur den Passwort-Login, nicht Recovery", async () => {
    const t = setup();
    const { recoveryCodes } = await createOwner(t);
    for (let i = 0; i < 50; i++)
      expect(
        (await login(t, { ip: `192.0.2.${10 + (i % 5)}` }, "falsch-falsch-falsch")).status,
      ).toBe(401);
    expect((await login(t, { ip: "192.0.2.77" })).status).toBe(429);
    const rec = await t.call(
      "POST",
      "/api/auth/recovery",
      { email: OWNER.email, code: recoveryCodes[0] },
      { ip: "192.0.2.77" },
    );
    expect(rec.status).toBe(200);
  });

  it("40 parallele Fehlversuche: argon2-Last bleibt begrenzt (Deckel 5 gleichzeitig, höchstens 10 mal 401), auch für Recovery", async () => {
    const t = setup();
    await createOwner(t);
    const count = (res: Response[], s: number) => res.filter((r) => r.status === s).length;
    const burst = (path: string, body: object) =>
      Promise.all(Array.from({ length: 40 }, () => t.call("POST", path, body)));
    for (const [path, body] of [
      ["/api/auth/login", { email: OWNER.email, password: "falsch-falsch-falsch" }],
      ["/api/auth/recovery", { email: "zweite@example.com", code: "AAAA-AAAA-AAAA" }],
    ] as const) {
      const res = await burst(path, body);
      const [wrong, limited] = [count(res, 401), count(res, 429)];
      expect(wrong).toBeGreaterThanOrEqual(1);
      expect(wrong).toBeLessThanOrEqual(10);
      expect(wrong + limited).toBe(40);
    }
  });

  it("Konto-Zähler bei 9: parallele Fehlversuche steigern ihn höchstens auf 9 + Deckel (14)", async () => {
    const t = setup();
    await createOwner(t);
    for (let i = 0; i < 9; i++)
      expect((await login(t, {}, "falsch-falsch-falsch")).status).toBe(401);
    const res = await Promise.all(
      Array.from({ length: 40 }, () => login(t, {}, "falsch-falsch-falsch")),
    );
    expect(res.filter((r) => r.status === 401).length).toBeLessThanOrEqual(5);
    const row = t.db
      .select()
      .from(rateLimit)
      .all()
      .find((r) => r.key === rateKey(`auth:ipacct:203.0.113.1:${OWNER.email}`));
    expect(row?.count).toBeGreaterThanOrEqual(10);
    expect(row?.count).toBeLessThanOrEqual(14);
  });

  it("parallele korrekte Anmeldungen: Deckel gibt 429, zählt aber keine Fehlversuche", async () => {
    const t = setup();
    await createOwner(t);
    const res = await Promise.all(Array.from({ length: 30 }, () => login(t)));
    expect(res.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(5);
    expect(res.every((r) => r.status === 200 || r.status === 429)).toBe(true);
    const capped = res.filter((r) => r.status === 429);
    expect(capped.length).toBeGreaterThan(0);
    for (const r of capped) {
      expect(await r.json()).toEqual({ error: "busy" }); // kein "rate_limited": die UI sperrt sonst 60 s
      expect(r.headers.get("retry-after")).toBe("1");
    }
    expect(t.db.select().from(rateLimit).all()).toEqual([]); // kein Fehlversuch gezählt
    expect((await login(t)).status).toBe(200);
  });

  it("korrekte Anmeldungen in Wellen unterhalb des Deckels: nie ein Limit-Treffer", async () => {
    const t = setup();
    await createOwner(t);
    for (let wave = 0; wave < 6; wave++)
      for (const r of await Promise.all(Array.from({ length: 5 }, () => login(t))))
        expect(r.status).toBe(200);
  });

  it("erfolgreiche Anmeldungen verbrauchen das IP-Limit nicht", async () => {
    const t = setup();
    await createOwner(t);
    for (let i = 0; i < 25; i++) expect((await login(t)).status).toBe(200);
  });

  it("X-Forwarded-For wird ignoriert, wenn der Peer nicht privat ist", async () => {
    const t = setup();
    await createOwner(t);
    // direkter Zugriff: Peer öffentlich → Header nicht vertrauenswürdig, alle zählen als dieselbe IP
    for (let i = 0; i < 20; i++) {
      await t.app.request(
        "/api/auth/login",
        {
          method: "POST",
          headers: {
            origin: ORIGIN,
            "content-type": "application/json",
            "x-forwarded-for": `1.1.1.${i}`,
          },
          body: JSON.stringify({ email: `u${i}@example.com`, password: "x" }),
        },
        { incoming: { socket: { remoteAddress: "198.51.100.77" } } },
      );
    }
    const res = await t.app.request(
      "/api/auth/login",
      {
        method: "POST",
        headers: {
          origin: ORIGIN,
          "content-type": "application/json",
          "x-forwarded-for": "9.9.9.9",
        },
        body: JSON.stringify({ email: OWNER.email, password: OWNER.password }),
      },
      { incoming: { socket: { remoteAddress: "198.51.100.77" } } },
    );
    expect(res.status).toBe(429);
  });
});

describe("Wiederherstellungscodes", () => {
  const recover = (t: ReturnType<typeof setup>, code: string, o = {}) =>
    t.call("POST", "/api/auth/recovery", { email: OWNER.email, code }, o);

  it("Code gilt genau einmal; Schreibweise tolerant; Restanzahl sinkt", async () => {
    const t = setup();
    const { recoveryCodes } = await createOwner(t);
    const code = recoveryCodes[0]!;
    const ok = await recover(t, code.toLowerCase().replaceAll("-", " "));
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { remaining: number }).remaining).toBe(9);
    expect(
      t.db
        .select()
        .from(recoveryCode)
        .all()
        .filter((r) => r.usedAt),
    ).toHaveLength(1);
    const again = await recover(t, code);
    expect(again.status).toBe(401);
    expect((await recover(t, recoveryCodes[1]!)).status).toBe(200);
  });

  it("falscher, verbrauchter und unbekannter-Konto-Fall liefern dieselbe Antwort", async () => {
    const t = setup();
    const { recoveryCodes } = await createOwner(t);
    await recover(t, recoveryCodes[0]!);
    const used = await recover(t, recoveryCodes[0]!);
    const wrong = await recover(t, "AAAA-AAAA-AAAA");
    const unknown = await t.call("POST", "/api/auth/recovery", {
      email: "x@example.com",
      code: recoveryCodes[1],
    });
    for (const r of [used, wrong, unknown]) expect(r.status).toBe(401);
    const bodies = await Promise.all([used, wrong, unknown].map((r) => r.json()));
    expect(bodies[0]).toEqual(bodies[1]);
    expect(bodies[0]).toEqual(bodies[2]);
  });

  it("gleichzeitige Nutzung desselben Codes: nur eine Anfrage gewinnt", async () => {
    const t = setup();
    const { recoveryCodes } = await createOwner(t);
    const res = await Promise.all([recover(t, recoveryCodes[0]!), recover(t, recoveryCodes[0]!)]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it("Fehlversuche werden je IP begrenzt (429), nie je Konto", async () => {
    const t = setup();
    const { recoveryCodes } = await createOwner(t);
    for (let i = 0; i < 20; i++)
      expect((await recover(t, "AAAA-AAAA-AAAA", { ip: "192.0.2.5" })).status).toBe(401);
    expect((await recover(t, recoveryCodes[0]!, { ip: "192.0.2.5" })).status).toBe(429);
    expect((await recover(t, recoveryCodes[0]!, { ip: "192.0.2.200" })).status).toBe(200);
  });
});

describe("Passwort ändern (angemeldet)", () => {
  const pw = "ein ganz neues passwort";
  const put = (t: ReturnType<typeof setup>, o: object, body: object = { password: pw }) =>
    t.call("PUT", "/api/auth/password", body, o);

  it("braucht CSRF, beendet alte Sessions, neues Passwort gilt", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    const current = OWNER.password;
    expect((await put(t, { cookie }, { password: pw, currentPassword: current })).status).toBe(403);
    expect(
      (await put(t, { cookie, csrf }, { password: "kurz", currentPassword: current })).status,
    ).toBe(400);
    const res = await put(t, { cookie, csrf }, { password: pw, currentPassword: current });
    expect(res.status).toBe(200);
    expect((await t.call("GET", "/api/auth/me", undefined, { cookie })).status).toBe(401);
    expect((await login(t)).status).toBe(401);
    expect((await login(t, {}, pw)).status).toBe(200);
  });

  it("verlangt das aktuelle Passwort: fehlt oder falsch = 403, Passwort bleibt", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    expect((await put(t, { cookie, csrf })).status).toBe(403);
    expect(
      (await put(t, { cookie, csrf }, { password: pw, currentPassword: "falsch-falsch-falsch" }))
        .status,
    ).toBe(403);
    expect((await login(t)).status).toBe(200);
    expect((await login(t, {}, pw)).status).toBe(401);
  });

  it("falsche aktuelle Passwörter zählen gegen das Sitzungs-Limit (parallel: Deckel und Limit greifen)", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    const res = await Promise.all(
      Array.from({ length: 15 }, () =>
        put(t, { cookie, csrf }, { password: pw, currentPassword: "falsch-falsch-falsch" }),
      ),
    );
    const wrong = res.filter((r) => r.status === 403).length;
    expect(wrong).toBeGreaterThanOrEqual(1);
    expect(wrong).toBeLessThanOrEqual(10);
    expect(wrong + res.filter((r) => r.status === 429).length).toBe(15);
  });

  it("schlägt das Speichern fehl (Trigger bricht Insert ab): 500, altes Passwort und Session bleiben", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    t.db.run(
      sql`create trigger no_password before insert on credential when new.type = 'password' begin select raise(abort, 'kaputt'); end`,
    );
    const res = await put(t, { cookie, csrf }, { password: pw, currentPassword: OWNER.password });
    expect(res.status).toBe(500);
    expect((await t.call("GET", "/api/auth/me", undefined, { cookie })).status).toBe(200);
    t.db.run(sql`drop trigger no_password`);
    expect((await login(t)).status).toBe(200);
    expect((await login(t, {}, pw)).status).toBe(401);
  });

  it("nach Recovery-Login: Passwort setzen ohne currentPassword bis 10 Minuten, danach 403; Export bleibt passwortpflichtig", async () => {
    const t = setup();
    const { recoveryCodes } = await createOwner(t);
    const rec = await t.call("POST", "/api/auth/recovery", {
      email: OWNER.email,
      code: recoveryCodes[0],
    });
    const { csrf } = (await rec.json()) as { csrf: string };
    const cookie = cookieOf(rec);
    expect(
      t.db
        .select()
        .from(session)
        .all()
        .map((s) => s.method),
    ).toContain("recovery");
    const age = (min: number) =>
      t.db
        .update(session)
        .set({ createdAt: new Date(Date.now() - min * 60_000) })
        .run();
    age(11);
    expect((await put(t, { cookie, csrf })).status).toBe(403);
    age(9);
    // Export/Import/Zugänge entfernen bleiben passwortpflichtig
    const cred = t.db.select().from(credential).all()[0]!;
    expect(
      (await t.call("DELETE", `/api/auth/credentials/${cred.id}`, undefined, { cookie, csrf }))
        .status,
    ).toBe(403);
    expect((await put(t, { cookie, csrf })).status).toBe(200);
    expect((await login(t, {}, pw)).status).toBe(200);
  });

  it("Login per Passwort: Sitzung gilt nicht als Recovery, ohne currentPassword 403", async () => {
    const t = setup();
    await createOwner(t);
    const res = await login(t);
    const { csrf } = (await res.json()) as { csrf: string };
    expect((await put(t, { cookie: cookieOf(res), csrf })).status).toBe(403);
  });

  it("ohne Passwort (nur Passkey/Recovery): nur mit frischer Session (10 Minuten)", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    t.db.delete(credential).run();
    const age = (min: number) =>
      t.db
        .update(session)
        .set({ createdAt: new Date(Date.now() - min * 60_000) })
        .run();
    age(11);
    expect((await put(t, { cookie, csrf })).status).toBe(403);
    age(5);
    expect((await put(t, { cookie, csrf })).status).toBe(200);
  });
});

describe("Passwort-Reset per Mail", () => {
  it("ohne SMTP: nicht verfügbar (404), config meldet false", async () => {
    const t = setup();
    expect((await t.call("POST", "/api/auth/reset-request", { email: OWNER.email })).status).toBe(
      404,
    );
    expect(
      (await t.call("POST", "/api/auth/reset", { token: "x", password: "irgendein passwort" }))
        .status,
    ).toBe(404);
    expect(await (await t.call("GET", "/api/auth/config")).json()).toEqual({
      resetAvailable: false,
    });
  });

  function withMail() {
    const sent: { to: string; text: string }[] = [];
    const t = setup({ sendMail: async (to, _s, text) => void sent.push({ to, text }) });
    return { t, sent };
  }
  const tokenOf = (text: string) => new URL(text.split("\n")[0]!).searchParams.get("token")!;

  it("neutrale Antwort; Link-Host kommt aus APP_URL, nicht aus dem Host-Header", async () => {
    const { t, sent } = withMail();
    await createOwner(t);
    const unknown = await t.call("POST", "/api/auth/reset-request", {
      email: "niemand@example.com",
    });
    const known = await t.app.request(
      "/api/auth/reset-request",
      {
        method: "POST",
        headers: {
          origin: ORIGIN,
          host: "evil.example",
          "x-forwarded-host": "evil.example",
          "content-type": "application/json",
        },
        body: JSON.stringify({ email: OWNER.email }),
      },
      { incoming: { socket: { remoteAddress: "10.0.0.2" } } },
    );
    expect(await unknown.json()).toEqual(await known.json());
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text.startsWith(`${ORIGIN}/reset?token=`)).toBe(true);
    expect(sent[0]!.text).not.toContain("evil.example");
  });

  it("Token funktioniert einmal, setzt Passwort, beendet Sessions", async () => {
    const { t, sent } = withMail();
    const { cookie } = await createOwner(t);
    await t.call("POST", "/api/auth/reset-request", { email: OWNER.email });
    const token = tokenOf(sent[0]!.text);
    expect(t.db.select().from(passwordReset).get()!.id).not.toBe(token); // nur Hash gespeichert
    const pw = "ein ganz neues passwort";
    expect((await t.call("POST", "/api/auth/reset", { token, password: pw })).status).toBe(204);
    expect((await t.call("POST", "/api/auth/reset", { token, password: pw })).status).toBe(400);
    expect((await t.call("GET", "/api/auth/me", undefined, { cookie })).status).toBe(401);
    expect((await login(t)).status).toBe(401);
    expect((await login(t, {}, pw)).status).toBe(200);
  });

  it("paralleler Reset mit demselben Token: genau einer gewinnt", async () => {
    const { t, sent } = withMail();
    await createOwner(t);
    await t.call("POST", "/api/auth/reset-request", { email: OWNER.email });
    const token = tokenOf(sent[0]!.text);
    const res = await Promise.all(
      [1, 2, 3, 4].map((i) =>
        t.call("POST", "/api/auth/reset", { token, password: `ein neues passwort ${i}` }),
      ),
    );
    expect(res.map((r) => r.status).sort()).toEqual([204, 400, 400, 400]);
  });

  it("neuer Reset und Passwortwechsel machen offene Reset-Links ungültig", async () => {
    const { t, sent } = withMail();
    const { cookie, csrf } = await createOwner(t);
    const reset = (token: string) =>
      t.call("POST", "/api/auth/reset", { token, password: "ein ganz neues passwort" });
    await t.call("POST", "/api/auth/reset-request", { email: OWNER.email });
    await t.call("POST", "/api/auth/reset-request", { email: OWNER.email });
    const [first, second] = sent.map((s) => tokenOf(s.text));
    expect(t.db.select().from(passwordReset).all()).toHaveLength(1); // der ältere ist weg
    expect((await reset(first!)).status).toBe(400);
    // Passwortwechsel in den Einstellungen: der offene zweite Link stirbt
    const put = await t.call(
      "PUT",
      "/api/auth/password",
      { password: "noch ein neues passwort", currentPassword: OWNER.password },
      { cookie, csrf },
    );
    expect(put.status).toBe(200);
    expect((await reset(second!)).status).toBe(400);
  });

  it("abgelaufener oder erfundener Token: 400", async () => {
    const { t, sent } = withMail();
    await createOwner(t);
    await t.call("POST", "/api/auth/reset-request", { email: OWNER.email });
    t.db
      .update(passwordReset)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .run();
    const pw = "ein ganz neues passwort";
    expect(
      (await t.call("POST", "/api/auth/reset", { token: tokenOf(sent[0]!.text), password: pw }))
        .status,
    ).toBe(400);
    expect(
      (await t.call("POST", "/api/auth/reset", { token: "erfunden", password: pw })).status,
    ).toBe(400);
  });

  it("Anfragen werden pro Adresse begrenzt (429 ab der 4.)", async () => {
    const { t, sent } = withMail();
    await createOwner(t);
    for (let i = 0; i < 3; i++)
      expect(
        (
          await t.call(
            "POST",
            "/api/auth/reset-request",
            { email: OWNER.email },
            { ip: `192.0.2.${i + 1}` },
          )
        ).status,
      ).toBe(200);
    expect(
      (
        await t.call(
          "POST",
          "/api/auth/reset-request",
          { email: OWNER.email },
          { ip: "192.0.2.50" },
        )
      ).status,
    ).toBe(429);
    expect(sent).toHaveLength(3);
  });
});
