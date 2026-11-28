import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { credential, owner, passwordReset, rateLimit, recoveryCode, session } from "@hysocial/db";
import { rateKey } from "./rate-limit.ts";
import { cookieOf, createOwner, OWNER, setup } from "./test-helpers.ts";

const WRONG = "falsch-falsch-falsch";

const addPasskey = (t: ReturnType<typeof setup>, label = "Telefon") => {
  const id = randomUUID();
  t.db
    .insert(credential)
    .values({
      id,
      ownerId: t.db.select().from(owner).get()!.id,
      type: "passkey",
      externalId: `ext-${id}`,
      secret: "GEHEIMER-SCHLUESSEL",
      counter: 0,
      label,
      createdAt: new Date(),
    })
    .run();
  return id;
};

describe("Re-Auth (Codes neu erzeugen als Probe)", () => {
  const regen = (t: ReturnType<typeof setup>, o: object, body?: object) =>
    t.call("POST", "/api/auth/recovery-codes", body, o);

  it("falsches oder fehlendes Passwort: 403 reauth, Zähler steigt, Codes bleiben", async () => {
    const t = setup();
    const { cookie, csrf, recoveryCodes } = await createOwner(t);
    const before = t.db.select().from(recoveryCode).all();
    for (const body of [{ currentPassword: WRONG }, {}]) {
      const res = await regen(t, { cookie, csrf }, body);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "reauth" });
    }
    const counter = t.db
      .select()
      .from(rateLimit)
      .all()
      .find((r) => r.key === rateKey(`auth:ip:203.0.113.1`));
    expect(counter?.count).toBe(1); // nur das falsche Passwort zählt, "kein Passwort" nicht
    expect(t.db.select().from(recoveryCode).all()).toEqual(before);
    expect(recoveryCodes).toHaveLength(10);
  });

  it("Sitzungs-Limit gilt für Re-Auth: nach 10 Fehlversuchen 429, andere Sitzung und Login bleiben frei", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    for (let i = 0; i < 10; i++)
      expect((await regen(t, { cookie, csrf }, { currentPassword: WRONG })).status).toBe(403);
    const res = await regen(t, { cookie, csrf }, { currentPassword: OWNER.password });
    expect(res.status).toBe(429);
    const other = await t.call("POST", "/api/auth/login", {
      email: OWNER.email,
      password: OWNER.password,
    });
    expect(other.status).toBe(200);
    const next = { cookie: cookieOf(other), csrf: ((await other.json()) as { csrf: string }).csrf };
    expect((await regen(t, next, { currentPassword: OWNER.password })).status).toBe(200);
  });

  it("ohne Passwort-Credential: frische Session ok, alte Session 403", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    t.db.delete(credential).run();
    const age = (min: number) =>
      t.db
        .update(session)
        .set({ createdAt: new Date(Date.now() - min * 60_000) })
        .run();
    age(11);
    expect((await regen(t, { cookie, csrf })).status).toBe(403);
    age(5);
    expect((await regen(t, { cookie, csrf })).status).toBe(200);
  });
});

describe("POST /api/auth/recovery-codes", () => {
  const regen = (t: ReturnType<typeof setup>, o: object, body: object = {}) =>
    t.call("POST", "/api/auth/recovery-codes", body, o);

  it("ohne Session 401, ohne CSRF 403", async () => {
    const t = setup();
    const { cookie } = await createOwner(t);
    expect((await regen(t, {})).status).toBe(401);
    expect((await regen(t, { cookie })).status).toBe(403);
  });

  it("liefert zehn neue Codes einmalig, alte sind sofort ungültig, in der DB nur Hashes", async () => {
    const t = setup();
    const { cookie, csrf, recoveryCodes: old } = await createOwner(t);
    const res = await regen(t, { cookie, csrf }, { currentPassword: OWNER.password });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { recoveryCodes } = (await res.json()) as { recoveryCodes: string[] };
    expect(recoveryCodes).toHaveLength(10);
    expect(recoveryCodes.every((c) => /^[A-Z2-9]{4}(-[A-Z2-9]{4}){2}$/.test(c))).toBe(true);
    expect(recoveryCodes.some((c) => old.includes(c))).toBe(false);

    const rows = t.db.select().from(recoveryCode).all();
    expect(rows).toHaveLength(10);
    for (const c of recoveryCodes) expect(JSON.stringify(rows)).not.toContain(c);

    const recover = (code: string) =>
      t.call("POST", "/api/auth/recovery", { email: OWNER.email, code });
    expect((await recover(old[0]!)).status).toBe(401);
    expect((await recover(recoveryCodes[0]!)).status).toBe(200);
  });

  it("schlägt das Speichern fehl: alle alten Codes bleiben gültig (atomar)", async () => {
    const t = setup();
    const { cookie, csrf, recoveryCodes: old } = await createOwner(t);
    t.db.run(
      sql`create trigger no_codes before insert on recovery_code begin select raise(abort, 'kaputt'); end`,
    );
    const res = await regen(t, { cookie, csrf }, { currentPassword: OWNER.password });
    expect(res.status).toBe(500);
    expect(t.db.select().from(recoveryCode).all()).toHaveLength(10);
    t.db.run(sql`drop trigger no_codes`);
    expect(
      (await t.call("POST", "/api/auth/recovery", { email: OWNER.email, code: old[0] })).status,
    ).toBe(200);
  });
});

describe("Zugänge auflisten und entfernen", () => {
  const del = (t: ReturnType<typeof setup>, id: string, o: object, body?: object) =>
    t.call("DELETE", `/api/auth/credentials/${id}`, body, o);

  it("Liste ohne Session 401; Einträge ohne Schlüsselmaterial", async () => {
    const t = setup();
    const { cookie } = await createOwner(t);
    addPasskey(t);
    expect((await t.call("GET", "/api/auth/credentials")).status).toBe(401);
    const res = await t.call("GET", "/api/auth/credentials", undefined, { cookie });
    expect(res.status).toBe(200);
    const body = await res.text();
    const { items } = JSON.parse(body) as { items: Record<string, unknown>[] };
    expect(items.map((i) => i.type).sort()).toEqual(["passkey", "password"]);
    for (const i of items)
      expect(Object.keys(i).sort()).toEqual(["createdAt", "id", "label", "type"]);
    expect(body).not.toMatch(/GEHEIMER|ext-|argon2|secret|externalId/);
  });

  it("entfernt einen eigenen Passkey nach Re-Auth", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    const id = addPasskey(t);
    expect((await del(t, id, { cookie }, {})).status).toBe(403); // ohne CSRF
    expect((await del(t, id, { cookie, csrf }, {})).status).toBe(403); // ohne Passwort
    expect(t.db.select().from(credential).all()).toHaveLength(2);
    const res = await del(t, id, { cookie, csrf }, { currentPassword: OWNER.password });
    expect(res.status).toBe(204);
    expect(t.db.select().from(credential).all()).toHaveLength(1);
  });

  it("fremde oder unbekannte ID: 404, nichts gelöscht", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    t.db
      .insert(owner)
      .values({ id: "o2", name: "X", email: "x@example.com", createdAt: new Date() })
      .run();
    t.db
      .insert(credential)
      .values({
        id: "fremd",
        ownerId: "o2",
        type: "passkey",
        externalId: "f",
        secret: "s",
        createdAt: new Date(),
      })
      .run();
    for (const id of ["fremd", "gibt-es-nicht"])
      expect((await del(t, id, { cookie, csrf }, { currentPassword: OWNER.password })).status).toBe(
        404,
      );
    expect(t.db.select().from(credential).all()).toHaveLength(2);
  });

  it("unbekannte ID ohne Re-Auth: 403 statt 404 (Re-Auth zuerst)", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    expect((await del(t, "gibt-es-nicht", { cookie, csrf }, {})).status).toBe(403);
  });

  it("der letzte Zugang bleibt: 409", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    const only = t.db.select().from(credential).get()!;
    const res = await del(t, only.id, { cookie, csrf }, { currentPassword: OWNER.password });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "last_credential" });
    expect(t.db.select().from(credential).all()).toHaveLength(1);
  });

  it("zwei gleichzeitige Löschungen der letzten zwei Zugänge: einer bleibt", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    const pk = addPasskey(t);
    const pw = t.db
      .select()
      .from(credential)
      .all()
      .find((c) => c.type === "password")!.id;
    const res = await Promise.all(
      [pk, pw].map((id) => del(t, id, { cookie, csrf }, { currentPassword: OWNER.password })),
    );
    expect(res.map((r) => r.status).sort()).toEqual([204, 409]);
    expect(t.db.select().from(credential).all()).toHaveLength(1);
  });
});

describe("Profil ändern (Name, E-Mail)", () => {
  const put = (t: ReturnType<typeof setup>, path: string, body: object, o: object) =>
    t.call("PUT", `/api/auth/profile/${path}`, body, o);
  const me = (t: ReturnType<typeof setup>) => t.db.select().from(owner).get()!;

  it("Name: Erfolg ohne Passwort, getrimmt", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    const res = await put(t, "name", { name: "  Samuel  " }, { cookie, csrf });
    expect(res.status).toBe(200);
    expect(me(t).name).toBe("Samuel");
  });

  it("Name: leer oder zu lang = 400, Name bleibt", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    for (const name of ["   ", "x".repeat(81)])
      expect((await put(t, "name", { name }, { cookie, csrf })).status).toBe(400);
    expect(me(t).name).toBe(OWNER.name);
  });

  it("E-Mail: Erfolg mit Passwort, normalisiert", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    const res = await put(
      t,
      "email",
      { email: " Neu@Example.com ", currentPassword: OWNER.password },
      { cookie, csrf },
    );
    expect(res.status).toBe(200);
    expect(me(t).email).toBe("neu@example.com");
  });

  it("E-Mail: offener Reset-Link ist nach dem Adresswechsel ungültig", async () => {
    const sent: string[] = [];
    const t = setup({ sendMail: async (_to, _s, text) => void sent.push(text) });
    const { cookie, csrf } = await createOwner(t);
    await t.call("POST", "/api/auth/reset-request", { email: OWNER.email });
    const token = new URL(sent[0]!.split("\n")[0]!).searchParams.get("token")!;
    expect(t.db.select().from(passwordReset).all()).toHaveLength(1);
    const res = await put(
      t,
      "email",
      { email: "neu@example.com", currentPassword: OWNER.password },
      { cookie, csrf },
    );
    expect(res.status).toBe(200);
    expect(t.db.select().from(passwordReset).all()).toHaveLength(0);
    const used = await t.call("POST", "/api/auth/reset", {
      token,
      password: "ein ganz neues passwort",
    });
    expect(used.status).toBe(400);
  });

  it("E-Mail: ohne Passwort und mit falschem Passwort = 403 reauth, Adresse bleibt", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    for (const body of [
      { email: "neu@example.com" },
      { email: "neu@example.com", currentPassword: WRONG },
    ]) {
      const res = await put(t, "email", body, { cookie, csrf });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "reauth" });
    }
    expect(me(t).email).toBe(OWNER.email);
  });

  it("E-Mail: ungültiges Format = 400", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    const res = await put(
      t,
      "email",
      { email: "keine-adresse", currentPassword: OWNER.password },
      { cookie, csrf },
    );
    expect(res.status).toBe(400);
    expect(me(t).email).toBe(OWNER.email);
  });

  it("E-Mail: Adresse eines anderen Kontos = 409", async () => {
    const t = setup();
    const { cookie, csrf } = await createOwner(t);
    t.db
      .insert(owner)
      .values({
        id: randomUUID(),
        name: "Zweit",
        email: "zweit@example.com",
        createdAt: new Date(),
      })
      .run();
    const res = await put(
      t,
      "email",
      { email: "zweit@example.com", currentPassword: OWNER.password },
      { cookie, csrf },
    );
    expect(res.status).toBe(409);
    expect(me(t).email).toBe(OWNER.email);
  });

  it("nicht angemeldet = 401, ohne CSRF = 403", async () => {
    const t = setup();
    const { cookie } = await createOwner(t);
    expect((await put(t, "name", { name: "X" }, {})).status).toBe(401);
    expect((await put(t, "name", { name: "X" }, { cookie })).status).toBe(403);
    expect(
      (
        await put(
          t,
          "email",
          { email: "x@example.com", currentPassword: OWNER.password },
          { cookie },
        )
      ).status,
    ).toBe(403);
    expect(me(t).name).toBe(OWNER.name);
  });
});
