import { afterEach, describe, expect, it, vi } from "vitest";
import { openDb, organisation } from "@hysocial/db";
import { openSecret, sealSecret } from "./backup-target.ts";
import {
  CONTRACT_CHECK_SUBJECT,
  createHubNotify,
  retryDelayMs,
  signatureHeader,
} from "./hub-notify.ts";
import { loadOrganisation, emptyOrganisation, organisationInput } from "./organisation.ts";
import { createOwner, env, OWNER, setup } from "./test-helpers.ts";

afterEach(() => vi.restoreAllMocks());

const TOKEN = "o".repeat(32);
// Gleicher Testvektor wie organisation-signature.spec.ts in saas-instant
const KEY = "ein-geheimer-schluessel-mit-genug-laenge";
const NOW = Date.UTC(2026, 11, 15, 10, 0, 0);
const NOTIFY = "https://hub.example.com/api/organisation/notice/instanz-1";
const hubEnv = {
  ORGANISATION_TOKEN: TOKEN,
  ORGANISATION_SIGNING_KEY: KEY,
  ORGANISATION_NOTIFY_URL: NOTIFY,
};
const auth = { authorization: `Bearer ${TOKEN}` };
const IBAN = "DE89370400440532013000";
const creditor = {
  name: "Grüne Horizonte",
  id: "DE98ZZZ09999999999",
  mandateText:
    "Ich ermächtige {organisation} (Referenz {mandateReference}, Kontoinhaberin {accountHolder}).",
};

type T = ReturnType<typeof setup>;
const connected = () => setup({ env: hubEnv });
// Ohne Origin-Kopfzeile, wie saas-instant schreibt (kein Browser)
const hubRaw = (t: T, method: string, body?: unknown, headers: Record<string, string> = auth) =>
  t.call(method, "/api/organisation", body, { origin: null, headers });
/** Beim PUT ohne eigenen If-Match: aktuellen ETag holen (oder `*` ohne Datensatz), wie ein sorgfältiger Hub. */
const hub = async (
  t: T,
  method: string,
  body?: unknown,
  headers: Record<string, string> = auth,
) => {
  if (method !== "PUT" || "If-Match" in headers || "if-match" in headers)
    return hubRaw(t, method, body, headers);
  const got = await hubRaw(t, "GET", undefined, headers);
  const match = got.headers.get("etag") ?? "*";
  return hubRaw(t, method, body, { ...headers, "If-Match": match });
};
const doc = (over: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  organisation: { name: "Praxis Müller" },
  contact: { email: "kontakt@example.de" },
  ...over,
});
const form = {
  name: "Praxis Müller",
  street: "Hauptstr.",
  postalCode: "10115",
  city: "Berlin",
  country: "Deutschland",
  billingEmail: "rechnung@example.de",
  contactEmail: "kontakt@example.de",
};

/** Verbundene Instanz mit angemeldeter Inhaberin und (optional) Betreiber von saas-instant. */
async function owned(withCreditor = false) {
  const t = connected();
  const { cookie, csrf } = await createOwner(t);
  if (withCreditor) expect((await hub(t, "PUT", doc({ creditor }))).status).toBe(204);
  const view = async () =>
    (await (
      await t.call("GET", "/api/settings/organisation", undefined, { cookie, csrf })
    ).json()) as Record<string, unknown>;
  /** Speichert auf dem aktuellen Stand (Revision aus der Ansicht), sofern `revision` nicht ausdrücklich gesetzt ist. */
  const save = async (body: Record<string, unknown>, password?: string) =>
    t.call(
      "PUT",
      "/api/settings/organisation",
      { ...form, revision: (await view()).revision, ...body },
      {
        cookie,
        csrf,
        headers: password ? { "x-reauth-password": encodeURIComponent(password) } : {},
      },
    );
  return { t, cookie, csrf, save, view };
}

describe("Signatur (Testvektor von saas-instant)", () => {
  it("Format t=…,n=…,v1=… exakt wie die Verwaltung prüft", () => {
    expect(signatureHeader(KEY, "instanz-1", "nonce-12345678", NOW)).toBe(
      "t=1797328800,n=nonce-12345678,v1=67b5bb5c5a30a0b4a1d03f59583b0767b3ef7e92aa1f0bf1b37ed2bfd0c3435b",
    );
    expect(signatureHeader(KEY, CONTRACT_CHECK_SUBJECT, "nonce-12345678", NOW)).toMatch(
      /v1=36949a33c5153172a8ff46698e2f2369029e18079c012509932aad0f30a9241c$/,
    );
  });
});

describe("Token", () => {
  it("ohne ORGANISATION_TOKEN gibt es die Endpunkte nicht (404), das METRICS_TOKEN öffnet sie nie", async () => {
    const t = setup();
    const metrics = { authorization: `Bearer ${env.METRICS_TOKEN}` };
    expect((await hub(t, "GET", undefined, metrics)).status).toBe(404);
    expect((await hub(t, "PUT", doc(), metrics)).status).toBe(404);
    const c = connected();
    expect((await hub(c, "GET", undefined, metrics)).status).toBe(401);
    expect((await hub(c, "PUT", doc(), metrics)).status).toBe(401);
  });

  it("falsch oder fehlend: 401 bei GET und PUT, nichts wird geschrieben; richtig: 200/204, ohne Zwischenspeicher", async () => {
    const t = connected();
    expect((await hub(t, "PUT", doc())).status).toBe(204);
    const wrong: Record<string, string>[] = [
      {},
      { authorization: `Bearer ${"x".repeat(32)}` },
      { authorization: TOKEN },
      { authorization: `Bearer ${TOKEN}x` },
    ];
    for (const h of wrong) {
      expect((await hub(t, "GET", undefined, h)).status).toBe(401);
      expect((await hub(t, "PUT", doc({ organisation: { name: "Fremd" } }), h)).status).toBe(401);
    }
    expect(loadOrganisation(t.db).name).toBe("Praxis Müller");
    const ok = await hub(t, "GET");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
  });
});

describe("GET /api/organisation", () => {
  it("404, solange es keine gespeicherte Kontaktadresse gibt", async () => {
    const t = connected();
    expect((await hub(t, "GET")).status).toBe(404);
  });

  it("Schema v1: leer ist null, nie leerer Text; Pflicht ist contact.email; meta trägt Zeit und Person", async () => {
    const t = connected();
    await hub(
      t,
      "PUT",
      doc({
        payment: { method: "bank_transfer" },
        meta: {
          changedAt: "2026-12-01T10:00:00Z",
          changedBy: { name: "Anna", role: "Inhaberin/Inhaber" },
        },
      }),
    );
    const j = await (await hub(t, "GET")).json();
    expect(j).toMatchObject({
      schemaVersion: 1,
      organisation: { name: "Praxis Müller", legalForm: null, website: null, vatId: null },
      address: { street: null, country: null },
      contact: { email: "kontakt@example.de", phone: null },
      payment: {
        method: "bank_transfer",
        iban: null,
        ibanMasked: null,
        mandate: { reference: null, text: null, grantedAt: null, ip: null, signedOn: null },
      },
      meta: {
        changedAt: "2026-12-01T10:00:00Z",
        changedBy: { name: "Anna", role: "Inhaberin/Inhaber" },
      },
    });
    expect(JSON.stringify(j)).not.toContain('""');
    expect(j).not.toHaveProperty("creditor");
  });

  it("die volle IBAN geht nur hier an die Verwaltung (Bearer), maskiert steht sie daneben; nicht entschlüsselbar: null, Warnung ohne Wert", async () => {
    const t = connected();
    await hub(t, "PUT", doc());
    const set = (ibanEnc: string) => t.db.update(organisation).set({ ibanEnc }).run();
    t.db
      .update(organisation)
      .set({ data: JSON.stringify({ ...loadOrganisation(t.db), ibanMasked: "••••3000" }) })
      .run();
    set(sealSecret(env.CONFIG_KEY, IBAN));
    expect((await (await hub(t, "GET")).json()).payment).toMatchObject({
      iban: IBAN,
      ibanMasked: "••••3000",
    });
    expect((await hub(t, "GET", undefined, {})).status).toBe(401);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    set("v1:AAAA");
    expect((await (await hub(t, "GET")).json()).payment).toMatchObject({
      iban: null,
      ibanMasked: "••••3000",
    });
    expect(warn).toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/DE89|AAAA/);
  });
});

describe("PUT /api/organisation", () => {
  it("übernimmt den Stand (ohne Origin, ohne Sitzung) mit Betreiber, weiteren Apps und Meta, ohne Echo an die Verwaltung", async () => {
    const t = connected();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const r = await hub(
      t,
      "PUT",
      doc({
        address: { street: "Hauptstr.", city: "Berlin" },
        billing: { email: "rechnung@example.de" },
        payment: { method: "direct_debit" },
        creditor,
        meta: {
          changedAt: "2026-12-10T08:00:00Z",
          changedBy: { name: "Admin", role: "Betreiber" },
          otherApps: ["termind"],
        },
      }),
    );
    expect(r.status).toBe(204);
    expect(loadOrganisation(t.db)).toMatchObject({
      name: "Praxis Müller",
      street: "Hauptstr.",
      city: "Berlin",
      contactEmail: "kontakt@example.de",
      billingEmail: "rechnung@example.de",
      paymentMethod: "direct_debit",
      creditor,
      otherApps: ["termind"],
      updatedAt: "2026-12-10T08:00:00Z",
      changedByName: "Admin",
      changedByRole: "Betreiber",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(t.db.select().from(organisation).get()?.notifyAttempts).toBe(0);
  });

  it("Schema-Ablehnung: unbekannte Eigenschaft, falsche Version, fehlende oder ungültige Kontakt-E-Mail, volle IBAN, falsche Typen, kaputtes JSON", async () => {
    const t = connected();
    await hub(t, "PUT", doc({ organisation: { name: "Unberührt" } }));
    const bad: unknown[] = [
      { ...doc(), extra: 1 },
      { ...doc(), schemaVersion: 2 },
      { schemaVersion: 1 },
      doc({ contact: { name: "Ohne Mail" } }),
      doc({ contact: { email: "keine-mail" } }),
      doc({ organisation: { name: 42 } }),
      doc({ organisation: { unbekannt: "x" } }),
      doc({ payment: { iban: IBAN } }),
      doc({ payment: { method: "bitcoin" } }),
      doc({ payment: { mandate: { grantedAt: "gestern" } } }),
      doc({ meta: { otherApps: "termind" } }),
      "text",
    ];
    for (const b of bad) expect((await hub(t, "PUT", b)).status, JSON.stringify(b)).toBe(400);
    const broken = await t.app.request("/api/organisation", {
      method: "PUT",
      headers: { ...auth, "If-Match": "*", "content-type": "application/json" },
      body: "{",
    });
    expect(broken.status).toBe(400);
    expect(loadOrganisation(t.db).name).toBe("Unberührt");
  });

  it("ohne volle IBAN bleibt das Mandat unverändert; eine andere Maske übernimmt Maske und Nachweis der anderen App", async () => {
    const t = connected();
    const mandate = {
      ibanMasked: "••••3000",
      accountHolder: "Praxis",
      bic: "COBADEFF",
      mandateReference: "HS-AAAAAAAAAA",
      mandateText: "Wortlaut",
      mandateGrantedAt: "2026-12-01T10:00:00.000Z",
      mandateIp: "192.0.2.1",
      mandateSignedOn: "2026-12-01",
    };
    await hub(t, "PUT", doc());
    const ibanEnc = sealSecret(env.CONFIG_KEY, IBAN);
    t.db
      .update(organisation)
      .set({
        ibanEnc,
        data: JSON.stringify({
          ...loadOrganisation(t.db),
          ...mandate,
          paymentMethod: "direct_debit",
        }),
      })
      .run();
    // Nur Maske null oder dieselbe Maske, Mandatsfelder leer: alles bleibt, auch die volle IBAN
    expect(
      (await hub(t, "PUT", doc({ payment: { method: "direct_debit", ibanMasked: null } }))).status,
    ).toBe(204);
    expect(
      (
        await hub(
          t,
          "PUT",
          doc({ payment: { method: "direct_debit", ibanMasked: "••••3000", mandate: {} } }),
        )
      ).status,
    ).toBe(204);
    expect(loadOrganisation(t.db)).toMatchObject({ ...mandate, ibanEnc });
    // Andere Maske mit Nachweis (z. B. aus einer anderen App): übernommen, die volle IBAN der Instanz entfällt
    await hub(
      t,
      "PUT",
      doc({
        payment: {
          method: "direct_debit",
          ibanMasked: "••••9999",
          accountHolder: "Andere",
          mandate: {
            reference: "TM-BBBBBBBBBB",
            text: "Anderer Wortlaut",
            grantedAt: "2026-12-05T10:00:00Z",
            ip: "192.0.2.9",
            signedOn: "2026-12-05",
          },
        },
      }),
    );
    expect(loadOrganisation(t.db)).toMatchObject({
      ibanMasked: "••••9999",
      ibanEnc: "",
      accountHolder: "Andere",
      mandateReference: "TM-BBBBBBBBBB",
      mandateText: "Anderer Wortlaut",
    });
  });

  it("gleiche letzte vier Ziffern, neue Referenz: das neue Mandat wird übernommen (Referenz entscheidet, nicht nur die Maske)", async () => {
    const t = connected();
    await hub(t, "PUT", doc());
    const old = {
      ibanMasked: "••••3000",
      mandateReference: "HS-ALT0000001",
      mandateText: "Alt",
      mandateGrantedAt: "2026-12-01T10:00:00.000Z",
      mandateIp: "192.0.2.1",
    };
    const ibanEnc = sealSecret(env.CONFIG_KEY, IBAN);
    t.db
      .update(organisation)
      .set({ ibanEnc, data: JSON.stringify({ ...loadOrganisation(t.db), ...old }) })
      .run();
    await hub(
      t,
      "PUT",
      doc({
        payment: {
          method: "direct_debit",
          ibanMasked: "••••3000",
          mandate: { reference: "HS-ALT0000001", text: "Alt" },
        },
      }),
    );
    expect(loadOrganisation(t.db)).toMatchObject({ ...old, ibanEnc }); // gleiche Referenz: unverändert, volle IBAN bleibt
    await hub(
      t,
      "PUT",
      doc({
        payment: {
          method: "direct_debit",
          ibanMasked: "••••3000",
          mandate: {
            reference: "TM-NEU0000002",
            text: "Neu",
            grantedAt: "2026-12-09T10:00:00Z",
            ip: "2001:db8::7",
          },
        },
      }),
    );
    expect(loadOrganisation(t.db)).toMatchObject({
      ibanMasked: "••••3000",
      ibanEnc: "",
      mandateReference: "TM-NEU0000002",
      mandateText: "Neu",
      mandateIp: "2001:db8::7",
    });
  });

  it("die Herkunftsprüfung entfällt nur für PUT: POST mit Token ist CSRF (403), eine Sitzung ersetzt nie den Bearer", async () => {
    const { t, cookie, csrf } = await owned();
    expect((await hub(t, "POST")).status).toBe(403);
    expect((await hub(t, "DELETE")).status).toBe(403);
    expect((await t.call("PUT", "/api/organisation", doc(), { cookie, csrf })).status).toBe(401);
    expect((await t.call("GET", "/api/organisation", undefined, { cookie })).status).toBe(401);
    expect(loadOrganisation(t.db).name).toBe("");
  });

  it("Vertragsprüfung: die Antwort trägt X-Organisation-Signature mit der Nonce aus X-Contract-Check, exakt im vereinbarten Format", async () => {
    const t = connected();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    try {
      const r = await hub(t, "PUT", doc(), { ...auth, "x-contract-check": "nonce-12345678" });
      expect(r.status).toBe(204);
      expect(r.headers.get("x-organisation-signature")).toBe(
        "t=1797328800,n=nonce-12345678,v1=36949a33c5153172a8ff46698e2f2369029e18079c012509932aad0f30a9241c",
      );
      expect((await hub(t, "PUT", doc())).headers.get("x-organisation-signature")).toBeNull(); // gewöhnliches PUT: keine Signatur
      expect((await hub(t, "PUT", doc(), { ...auth, "x-contract-check": "zu kurz!" })).status).toBe(
        400,
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Änderungsmeldung (createHubNotify)", () => {
  const fresh = () => {
    const db = openDb(":memory:");
    const state = () => db.select().from(organisation).get();
    return { db, state, hub: createHubNotify(hubEnv, db) };
  };

  it("signierter POST ohne Körper an ORGANISATION_NOTIFY_URL, Kennung = letzter Pfadteil; Erfolg: nichts vorgemerkt", async () => {
    const { hub: h, state } = fresh();
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 202 }));
    await h.notify();
    expect(spy).toHaveBeenCalledTimes(1);
    const [url, init] = spy.mock.calls[0]!;
    expect(String(url)).toBe(NOTIFY);
    expect(init?.method).toBe("POST");
    expect(init?.body).toBeUndefined();
    expect(init?.redirect).toBe("manual");
    const header = (init!.headers as Record<string, string>)["X-Organisation-Signature"]!;
    const m = /^t=(\d+),n=([A-Za-z0-9_-]{8,64}),v1=([0-9a-f]{64})$/.exec(header)!;
    expect(m).not.toBeNull();
    expect(signatureHeader(KEY, "instanz-1", m[2], Number(m[1]) * 1000)).toBe(header);
    expect(state()?.notifyAttempts ?? 0).toBe(0);
  });

  it("Wartezeiten: 1 Minute, 10 Minuten, 1 Stunde, danach stündlich", () => {
    expect([1, 2, 3, 4, 9].map(retryDelayMs)).toEqual([
      60_000, 600_000, 3_600_000, 3_600_000, 3_600_000,
    ]);
  });

  it("ein Fehlschlag wird vorgemerkt, der Versuch kommt nach der Wartezeit wieder (auch nach Neustart) und löscht die Vormerkung", async () => {
    const { db, hub: h, state } = fresh();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      vi.setSystemTime(NOW);
      const spy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
      await h.notify();
      expect(state()).toMatchObject({ notifyAttempts: 1, notifyNextAt: new Date(NOW + 60_000) });
      await vi.advanceTimersByTimeAsync(60_000); // Zeitgeber: zweiter Versuch scheitert, jetzt 10 Minuten
      expect(spy).toHaveBeenCalledTimes(2);
      expect(state()).toMatchObject({
        notifyAttempts: 2,
        notifyNextAt: new Date(NOW + 60_000 + 600_000),
      });

      // Neustart: ein neuer Prozess hat keinen Zeitgeber, die Vormerkung steht noch in der Datenbank
      vi.clearAllTimers();
      spy.mockResolvedValue(new Response(null, { status: 202 }));
      createHubNotify(hubEnv, db).resume();
      await vi.advanceTimersByTimeAsync(600_000);
      await vi.waitFor(() => expect(state()?.notifyAttempts).toBe(0));
      expect(spy).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ein Fehlerstatus (401) zählt als Fehlschlag; ohne Token, Schlüssel oder Adresse passiert nichts", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      const spy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(new Response(null, { status: 401 }));
      const a = fresh();
      await a.hub.notify();
      expect(a.state()).toMatchObject({ notifyAttempts: 1 });
      spy.mockClear();
      for (const off of [
        { ORGANISATION_NOTIFY_URL: undefined },
        { ORGANISATION_SIGNING_KEY: undefined },
        { ORGANISATION_TOKEN: undefined },
      ]) {
        const b = fresh();
        await createHubNotify({ ...hubEnv, ...off }, b.db).notify();
        expect(b.state()).toBeUndefined();
      }
      expect(spy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Einstellungen: Rechte, Pflichtfelder, Meldung", () => {
  it("nur die angemeldete Inhaberin: ohne Sitzung 401, ohne CSRF-Token 403, ein API-Schlüssel ändert nichts", async () => {
    const { t, cookie, csrf } = await owned();
    expect((await t.call("GET", "/api/settings/organisation")).status).toBe(401);
    expect((await t.call("PUT", "/api/settings/organisation", form)).status).toBe(401);
    expect(
      (
        await t.call("PUT", "/api/settings/organisation", form, {
          headers: { authorization: "Bearer hs_abc" },
        })
      ).status,
    ).toBe(401);
    expect(
      (await t.call("PUT", "/api/settings/organisation", form, { headers: auth })).status,
    ).toBe(401); // das Organisations-Token ist kein Zugang
    expect((await t.call("PUT", "/api/settings/organisation", form, { cookie })).status).toBe(403); // CSRF-Token fehlt
    expect(
      (
        await t.call("PUT", "/api/settings/organisation", form, {
          cookie,
          csrf,
          origin: "https://boese.example",
        })
      ).status,
    ).toBe(403);
    expect(loadOrganisation(t.db).name).toBe("");
  });

  it("Pflichtfelder und Formate: fehlende oder ungültige Angaben werden mit 400 abgelehnt, Telefon und Stellvertretung sind optional", async () => {
    const { save, view } = await owned();
    for (const k of [
      "name",
      "street",
      "postalCode",
      "city",
      "country",
      "billingEmail",
      "contactEmail",
    ])
      expect((await save({ [k]: "" })).status, k).toBe(400);
    for (const bad of [
      { contactEmail: "keine-mail" },
      { deputyEmail: "keine-mail" },
      { website: "javascript:alert(1)" },
      { vatId: "unsinn!" },
      { paymentMethod: "bitcoin" },
      { extra: 1 },
    ])
      expect((await save(bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await view()).name).toBe("");
    expect(organisationInput.parse({ ...form, revision: 0, vatId: "de 123 456 789" }).vatId).toBe(
      "DE123456789",
    );
    const ok = await save({});
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      name: "Praxis Müller",
      contactPhone: "",
      deputyName: "",
      changedByName: OWNER.name,
      changedByRole: "Inhaberin/Inhaber",
    });
  }, 15000); // viele Einzelaufrufe mit Anmeldung: im Paralleldurchlauf knapp über dem Standardlimit

  it("die Anmeldeadresse ist nur der Vorschlag, solange keine Kontaktadresse gespeichert ist; die erste Kontaktadresse braucht kein Passwort", async () => {
    const { save, view, t } = await owned();
    expect(await view()).toMatchObject({
      contactEmail: "",
      suggest: { contactEmail: OWNER.email, contactName: OWNER.name },
    });
    expect((await hub(t, "GET")).status).toBe(404); // der Vorschlag gehört allein der Oberfläche
    expect((await save({ contactEmail: "kontakt@example.de" })).status).toBe(200); // ohne Passwort
    expect(await view()).toMatchObject({ contactEmail: "kontakt@example.de", suggest: null });
    expect((await hub(t, "GET")).status).toBe(200);
  });

  it("Meldung an die Verwaltung nach jeder lokalen Änderung, nicht bei unveränderten Angaben; ohne Verbindung keine", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 202 }));
    const lone = setup(); // selbst gehostet
    const own = await createOwner(lone);
    const put = (t: T, c: { cookie: string; csrf: string }, body: object) =>
      t.call("PUT", "/api/settings/organisation", { ...form, revision: 0, ...body }, c);
    expect((await put(lone, own, { city: "Hamburg" })).status).toBe(200);
    expect(
      (await (await lone.call("GET", "/api/settings/organisation", undefined, own)).json())
        .connected,
    ).toBe(false);
    await new Promise((r) => setTimeout(r, 30));
    expect(spy).not.toHaveBeenCalled();

    const { t, cookie, csrf, save } = await owned();
    await save({ city: "Berlin" });
    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(1)); // Meldung im Hintergrund
    expect(String(spy.mock.calls[0]![0])).toBe(NOTIFY);
    expect(spy.mock.calls[0]![1]?.body).toBeUndefined(); // keine Daten
    await save({ city: "Berlin" }); // nichts geändert
    await new Promise((r) => setTimeout(r, 30));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(
      (await t.call("GET", "/api/settings/organisation", undefined, { cookie, csrf })).status,
    ).toBe(200);
  });

  it("neue Kontaktadresse: erst nach frischer Anmeldung (Passwort fehlt, falsch, richtig); dieselbe Adresse braucht nichts", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 202 }));
    const { save, view } = await owned();
    await save({});
    const neu = { contactEmail: "neu@example.de" };
    for (const pw of [undefined, "falsch-falsch-falsch"]) {
      const r = await save(neu, pw);
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: "reauth" });
    }
    expect((await view()).contactEmail).toBe("kontakt@example.de");
    expect((await save(neu, OWNER.password)).status).toBe(200);
    expect((await view()).contactEmail).toBe("neu@example.de");
    expect((await save({ ...neu, city: "Köln" })).status).toBe(200); // Adresse unverändert: kein Passwort
  });

  it("Rate-Limit der Passwortbestätigung: nach 10 Fehlversuchen ist Schluss, auch das richtige Passwort hilft dann nicht", async () => {
    const { save, view } = await owned();
    await save({});
    for (let i = 0; i < 10; i++)
      expect(
        (await save({ contactEmail: "limit@example.de" }, "falsch-falsch-falsch")).status,
      ).toBe(403);
    expect((await save({ contactEmail: "limit@example.de" }, OWNER.password)).status).toBe(429);
    expect((await view()).contactEmail).toBe("kontakt@example.de");
  });
});

describe("Zahlungsbereich und SEPA-Mandat", () => {
  it("ohne Betreiber gibt es keinen Zahlungsbereich: Ansicht ausgeblendet, Zahlungseingaben und IBAN werden nicht gespeichert, kein Passwort verlangt", async () => {
    const { save, view, t } = await owned();
    expect(await view()).toMatchObject({
      operator: false,
      directDebit: false,
      creditor: null,
      connected: true,
    });
    const r = await save({
      paymentMethod: "direct_debit",
      iban: IBAN,
      bic: "COBADEFF",
      mandateConsent: true,
    });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({
      paymentMethod: "",
      ibanMasked: "",
      bic: "",
      mandateReference: "",
    });
    expect(t.db.select().from(organisation).get()?.ibanEnc).toBe("");
  });

  it("mit Betreiber: Lastschrift braucht Passwort, Zustimmung und gültige IBAN; neue IBAN = neues Mandat mit Wortlaut, Zeit und vollständiger IP", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 202 }));
    const { save, view, t } = await owned(true);
    const base = { paymentMethod: "direct_debit", accountHolder: "Dr. Müller", bic: "COBADEFF" };
    const reason = async (body: object, pw?: string) =>
      ((await (await save({ ...base, ...body }, pw)).json()) as { reason?: string }).reason;
    expect(await reason({})).toBe("iban_required"); // Lastschrift ohne IBAN
    expect(
      await reason({ iban: "DE00 1234 5678 9012 3456 78", mandateConsent: true }, OWNER.password),
    ).toBe("iban_invalid"); // Prüfsumme falsch
    expect(await reason({ iban: IBAN }, OWNER.password)).toBe("consent_required");
    expect(
      await reason(
        { paymentMethod: "bank_transfer", iban: IBAN, mandateConsent: true },
        OWNER.password,
      ),
    ).toBe("iban_needs_debit");
    const noPw = await save({ ...base, iban: IBAN, mandateConsent: true });
    expect(noPw.status).toBe(403); // ohne Passwort
    expect((await view()).ibanMasked).toBe("");

    const r = await save({ ...base, iban: IBAN, mandateConsent: true }, OWNER.password);
    expect(r.status).toBe(200);
    const saved = (await r.json()) as Record<string, string | boolean>;
    expect(saved).toMatchObject({
      paymentMethod: "direct_debit",
      ibanMasked: "••••3000",
      mandateIp: "203.0.113.1",
      accountHolder: "Dr. Müller",
      operator: true,
      directDebit: true,
    });
    // Die Referenz vergibt der Server beim Speichern; der gespeicherte Wortlaut trägt genau sie
    expect(saved.mandateReference).toMatch(/^HS-[0-9A-F]{10}$/);
    expect(saved.mandateText).toBe(
      `Ich ermächtige Praxis Müller (Referenz ${saved.mandateReference}, Kontoinhaberin Dr. Müller).`,
    );
    expect(saved.mandateGrantedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(saved.mandateSignedOn).toBe(String(saved.mandateGrantedAt).slice(0, 10));
    // Nie ein Klartext: weder in der Antwort noch in den Einstellungen, in der Datenbank nur verschlüsselt, an die Verwaltung nur im GET
    expect(JSON.stringify(saved)).not.toContain("DE89");
    expect(JSON.stringify(await view())).not.toMatch(/DE89|ibanEnc/);
    expect(JSON.stringify(t.db.select().from(organisation).get())).not.toContain("DE89");
    expect((await (await hub(t, "GET")).json()).payment).toMatchObject({
      iban: IBAN,
      ibanMasked: "••••3000",
      mandate: { reference: saved.mandateReference, ip: "203.0.113.1" },
    });

    // Dieselbe IBAN noch einmal (andere Schreibweise): kein neues Mandat, kein Passwort
    const again = await save({ ...base, iban: "de89 3704 0044 0532 0130 00", city: "Köln" });
    expect(await again.json()).toMatchObject({
      mandateReference: saved.mandateReference,
      mandateGrantedAt: saved.mandateGrantedAt,
      city: "Köln",
    });
    // Leeres IBAN-Feld bei vorhandener IBAN: Kontoinhaber und BIC gehören zum Mandat, eine Änderung wird abgelehnt statt still verworfen
    for (const change of [{ accountHolder: "Jemand anders" }, { bic: "ABCDDEFF" }]) {
      const refused = await save({ ...base, ...change });
      expect(refused.status).toBe(400);
      expect(await refused.json()).toEqual({ error: "invalid", reason: "holder_needs_iban" });
    }
    expect(await (await save({ ...base, city: "Bonn" })).json()).toMatchObject({
      ibanMasked: "••••3000",
      accountHolder: "Dr. Müller",
    });
    // Neue IBAN: neues Mandat mit neuer Referenz
    const neu = (await (
      await save({ ...base, iban: "DE02120300000000202051", mandateConsent: true }, OWNER.password)
    ).json()) as Record<string, string>;
    expect(neu).toMatchObject({ ibanMasked: "••••2051" });
    expect(neu.mandateReference).not.toBe(saved.mandateReference);
    expect(neu.mandateText).toContain(neu.mandateReference);
  });

  it("Lastschrift nur, wenn der Betreiber eine Gläubiger-ID und einen Wortlaut hinterlegt hat; sonst bleibt die Überweisung", async () => {
    const t = connected();
    const { cookie, csrf } = await createOwner(t);
    await hub(t, "PUT", doc({ creditor: { name: "Betreiber", id: null, mandateText: null } }));
    const save = (body: object) =>
      t.call(
        "PUT",
        "/api/settings/organisation",
        { ...form, revision: loadOrganisation(t.db).revision, ...body },
        { cookie, csrf },
      );
    expect(await (await save({ paymentMethod: "direct_debit" })).json()).toEqual({
      error: "invalid",
      reason: "debit_unavailable",
    });
    expect(await (await save({ paymentMethod: "bank_transfer" })).json()).toMatchObject({
      operator: true,
      directDebit: false,
      paymentMethod: "bank_transfer",
    });
  });

  it('Hinweis "gilt für alle Apps": die Ansicht trägt die weiteren Apps nur, wenn saas-instant welche meldet', async () => {
    const { t, view } = await owned();
    expect((await view()).otherApps).toEqual([]);
    await hub(t, "PUT", doc({ meta: { otherApps: ["termind"] } }));
    expect((await view()).otherApps).toEqual(["termind"]);
  });
});

describe("Einrichtung mit schon vorliegendem Datensatz", () => {
  it("der Datensatz bleibt, die Einrichtung kennt ihn nur mit gültigem Code, und die Verwaltung bekommt keine Meldung", async () => {
    const t = connected();
    const spy = vi.spyOn(globalThis, "fetch");
    const check = async (token: string) => t.call("POST", "/api/setup/check", { token });
    expect((await check(env.SETUP_TOKEN)).status).toBe(204); // vor dem PUT weiß die Instanz nichts
    await hub(
      t,
      "PUT",
      doc({
        contact: { email: "kontakt@verein.example", name: "Ria" },
        organisation: { name: "Verein Beispiel" },
      }),
    );
    expect((await check("falsch")).status).toBe(403);
    const known = await check(env.SETUP_TOKEN);
    expect(known.status).toBe(200);
    expect(await known.json()).toEqual({
      organisation: {
        name: "Verein Beispiel",
        email: "kontakt@verein.example",
        contactName: "Ria",
      },
    });
    const created = await createOwner(t);
    expect(created.res.status).toBe(201);
    expect(loadOrganisation(t.db)).toMatchObject({
      name: "Verein Beispiel",
      contactEmail: "kontakt@verein.example",
      contactName: "Ria",
    });
    expect(spy).not.toHaveBeenCalled();
    expect(emptyOrganisation().contactEmail).toBe("");
  });
});

describe("Revision, Wortlaut, Meldung, Begrenzung, Schlüssel", () => {
  it("ein veralteter Formularstand endet mit 409 und ändert nichts; auch jedes PUT der Verwaltung erhöht die Revision", async () => {
    const { t, save, view } = await owned();
    await save({ city: "Berlin" });
    const rev = (await view()).revision as number;
    expect(
      (await hub(t, "PUT", doc({ organisation: { name: "Von der Verwaltung" } }))).status,
    ).toBe(204);
    expect((await view()).revision).toBe(rev + 1);
    const r = await save({ city: "Köln", revision: rev });
    expect(r.status).toBe(409);
    expect(loadOrganisation(t.db)).toMatchObject({ name: "Von der Verwaltung" });
    expect((await save({ city: "Köln" })).status).toBe(200); // mit dem neuen Stand geht es
  });

  it("ein PUT der Verwaltung während der Passwortprüfung endet mit 409, ohne alte IBAN und ohne altes Mandat", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 202 }));
    const { t, save, view } = await owned(true);
    const base = { paymentMethod: "direct_debit", accountHolder: "Praxis", mandateConsent: true };
    const revision = (await view()).revision;
    const slow = save({ ...base, iban: IBAN, revision }, OWNER.password); // wartet auf die Passwortprüfung (argon2)
    const concurrent = hub(t, "PUT", doc({ organisation: { name: "Neu von außen" }, creditor }));
    const [a, b] = await Promise.all([slow, concurrent]);
    expect(b.status).toBe(204);
    expect(a.status).toBe(409);
    const o = loadOrganisation(t.db);
    expect(o).toMatchObject({
      name: "Neu von außen",
      ibanEnc: "",
      mandateReference: "",
      ibanMasked: "",
    });
  });

  it("Mandatswortlaut ohne Platzhalter bekommt die Referenz angehängt; ein zu langer Wortlaut wird abgelehnt, nie abgeschnitten", async () => {
    const t = connected();
    const { cookie, csrf } = await createOwner(t);
    const body = { ...form, paymentMethod: "direct_debit", iban: IBAN, mandateConsent: true };
    const go = async (mandateText: string, iban = IBAN) => {
      await hub(t, "PUT", doc({ creditor: { ...creditor, mandateText } }));
      return t.call(
        "PUT",
        "/api/settings/organisation",
        { ...body, iban, revision: loadOrganisation(t.db).revision },
        { cookie, csrf, headers: { "x-reauth-password": encodeURIComponent(OWNER.password) } },
      );
    };
    const ok = await go("Ich ermächtige den Betreiber.");
    expect(ok.status).toBe(200);
    const saved = (await ok.json()) as { mandateText: string; mandateReference: string };
    expect(saved.mandateText).toBe(
      `Ich ermächtige den Betreiber.\nMandatsreferenz: ${saved.mandateReference}`,
    );
    const long = await go(
      "x".repeat(3960) + "{organisation}{organisation}",
      "DE02120300000000202051",
    );
    expect(long.status).toBe(400);
    expect(await long.json()).toEqual({ error: "invalid", reason: "mandate_too_long" });
    expect(loadOrganisation(t.db).mandateReference).toBe(saved.mandateReference); // unverändert
  });

  it("Meldung: beim Speichern wird sofort gesendet, eine vorhandene Vormerkung wird dabei nicht erhöht; nur Zeitgeber-Versuche zählen", async () => {
    const db = openDb(":memory:");
    const h = createHubNotify(hubEnv, db);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      vi.setSystemTime(NOW);
      const spy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
      await h.notify();
      const first = db.select().from(organisation).get();
      expect(first).toMatchObject({ notifyAttempts: 1, notifyNextAt: new Date(NOW + 60_000) });
      await h.notify(); // weiteres Speichern: sofort versucht, Vormerkung unverändert
      await h.notify();
      expect(spy).toHaveBeenCalledTimes(3);
      expect(db.select().from(organisation).get()).toMatchObject({
        notifyAttempts: 1,
        notifyNextAt: new Date(NOW + 60_000),
      });
      await vi.advanceTimersByTimeAsync(60_000); // Zeitgeber zählt
      expect(db.select().from(organisation).get()?.notifyAttempts).toBe(2);
      spy.mockResolvedValue(new Response(null, { status: 202 }));
      await h.notify(); // sofortiger Erfolg räumt die Vormerkung auf
      expect(db.select().from(organisation).get()?.notifyAttempts).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("Begrenzung der Verwaltungs-Endpunkte: 30 Aufrufe je Minute und IP, danach 429, auch mit richtigem Token", async () => {
    const t = connected();
    for (let i = 0; i < 30; i++) expect((await hub(t, "GET")).status).toBe(404);
    const r = await hub(t, "GET");
    expect(r.status).toBe(429);
    expect((await hub(t, "GET", undefined, {})).status).toBe(429);
  });

  it("die IBAN ist mit einem eigenen Schlüssel verschlüsselt; mit dem Schlüssel des Sicherungsziels gespeicherte Werte bleiben lesbar", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 202 }));
    const { t, save } = await owned(true);
    await save({ paymentMethod: "direct_debit", iban: IBAN, mandateConsent: true }, OWNER.password);
    const enc = t.db.select().from(organisation).get()!.ibanEnc;
    expect(openSecret(env.CONFIG_KEY, enc, "hysocial-organisation-iban")).toBe(IBAN);
    expect(openSecret(env.CONFIG_KEY, enc)).toBeNull();
    t.db
      .update(organisation)
      .set({ ibanEnc: sealSecret(env.CONFIG_KEY, IBAN) })
      .run(); // alter Schlüssel
    expect((await (await hub(t, "GET", undefined, auth)).json()).payment.iban).toBe(IBAN);
  });

  it("Wortlaut: Platzhalter in einem Durchlauf, `$&` und `{organisation}` im Kontoinhaber bleiben Text und werden nicht erneut ersetzt", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 202 }));
    const { save } = await owned(true);
    const r = await save(
      {
        paymentMethod: "direct_debit",
        accountHolder: "$& {organisation} $$",
        iban: IBAN,
        mandateConsent: true,
      },
      OWNER.password,
    );
    const m = (await r.json()) as { mandateText: string; mandateReference: string };
    expect(m.mandateText).toBe(
      `Ich ermächtige Praxis Müller (Referenz ${m.mandateReference}, Kontoinhaberin $& {organisation} $$).`,
    );
  });

  it("ein nicht lesbarer Datensatz gilt nie als leer: 503 bei GET, PUT und Einstellungen, nichts wird überschrieben", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { t, cookie, csrf } = await owned();
    await hub(t, "PUT", doc());
    t.db.update(organisation).set({ data: "{kaputt" }).run();
    expect((await hub(t, "GET")).status).toBe(503);
    expect((await hub(t, "PUT", doc({ organisation: { name: "Neu" } }))).status).toBe(503);
    expect(
      (await t.call("GET", "/api/settings/organisation", undefined, { cookie, csrf })).status,
    ).toBe(503);
    const put = await t.call(
      "PUT",
      "/api/settings/organisation",
      { ...form, revision: 0 },
      { cookie, csrf },
    );
    expect(put.status).toBe(503);
    const fresh = connected(); // vor der Einrichtung: auch die Prüfung des Einrichtungslinks
    fresh.db.insert(organisation).values({ id: 1, data: "{kaputt" }).run();
    expect((await fresh.call("POST", "/api/setup/check", { token: env.SETUP_TOKEN })).status).toBe(
      503,
    );
    expect(t.db.select().from(organisation).get()?.data).toBe("{kaputt");
  });

  it("lässt sich die gespeicherte IBAN nicht entschlüsseln, wird beim Ändern abgebrochen (503) statt ein neues Mandat anzulegen", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { t, save } = await owned(true);
    t.db.update(organisation).set({ ibanEnc: "v1:AAAA" }).run();
    const r = await save(
      { paymentMethod: "direct_debit", iban: IBAN, mandateConsent: true },
      OWNER.password,
    );
    expect(r.status).toBe(503);
    expect(t.db.select().from(organisation).get()?.ibanEnc).toBe("v1:AAAA");
  });

  it("ETag im GET; PUT ohne If-Match gibt 428, mit altem Stand 412, ohne zu schreiben", async () => {
    const { t, save, view } = await owned();
    await save({ city: "Berlin" });
    const first = await hubRaw(t, "GET", undefined, auth);
    const etag = first.headers.get("etag");
    expect(etag).toBe(`"r${(await view()).revision}"`);
    const body = doc({ organisation: { name: "Von außen" } });
    expect((await hubRaw(t, "PUT", body, auth)).status).toBe(428);
    // Ein Speichern in der App zwischen GET und PUT geht nicht verloren
    await save({ city: "Köln" });
    expect((await hubRaw(t, "PUT", body, { ...auth, "If-Match": etag as string })).status).toBe(
      412,
    );
    expect(loadOrganisation(t.db)).toMatchObject({ city: "Köln" });
    expect(loadOrganisation(t.db).name).not.toBe("Von außen");
    // Mit dem neuen Stand geht es, die Antwort trägt den neuen ETag
    const now = (await hubRaw(t, "GET", undefined, auth)).headers.get("etag") as string;
    const ok = await hubRaw(t, "PUT", body, { ...auth, "If-Match": now });
    expect(ok.status).toBe(204);
    expect(ok.headers.get("etag")).toBe(`"r${(await view()).revision}"`);
  });

  it("If-Match: * gilt nur, solange es noch keinen Datensatz gibt", async () => {
    const t = connected();
    const star = { ...auth, "If-Match": "*" };
    expect((await hubRaw(t, "PUT", doc(), star)).status).toBe(204);
    expect((await hubRaw(t, "PUT", doc({ organisation: { name: "Zweite" } }), star)).status).toBe(
      412,
    );
    expect(loadOrganisation(t.db).name).toBe("Praxis Müller");
  });

  it("ein unveränderter Abgleich erhöht die Revision nicht, offene Formulare bleiben speicherbar", async () => {
    const { t, save, view } = await owned();
    await hub(
      t,
      "PUT",
      doc({ organisation: { name: "Praxis Müller" }, contact: { email: "kontakt@example.de" } }),
    );
    const opened = (await view()).revision as number;
    expect(
      (
        await hub(
          t,
          "PUT",
          doc({
            organisation: { name: "Praxis Müller" },
            contact: { email: "kontakt@example.de" },
          }),
        )
      ).status,
    ).toBe(204);
    expect((await view()).revision).toBe(opened);
    expect((await save({ city: "Köln", revision: opened })).status).toBe(200);
  });

  it("Kontoinhaber und BIC werden normalisiert verglichen: Ränder und Schreibweise lösen kein 400 aus", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 202 }));
    const { save } = await owned(true);
    const base = {
      paymentMethod: "direct_debit",
      accountHolder: "Dr. Müller",
      bic: "COBADEFFXXX",
      mandateConsent: true,
    };
    expect((await save({ ...base, iban: IBAN }, OWNER.password)).status).toBe(200);
    const same = await save({ ...base, accountHolder: "  Dr. Müller ", bic: " cobadeffxxx " });
    expect(same.status).toBe(200);
    expect(await same.json()).toMatchObject({ accountHolder: "Dr. Müller", bic: "COBADEFFXXX" });
  });

  it("Kontoinhaber in NFD-Schreibweise wird NFC-normalisiert gespeichert", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 202 }));
    const { save, t } = await owned(true);
    const nfd = "Mu\u0308ller";
    const r = await save(
      { paymentMethod: "direct_debit", accountHolder: nfd, iban: IBAN, mandateConsent: true },
      OWNER.password,
    );
    expect(r.status).toBe(200);
    expect(loadOrganisation(t.db).accountHolder).toBe("M\u00fcller");
  });

  it("ein PUT der Verwaltung übernimmt Kontoinhaber und BIC auch bei gleichem Mandat, IBAN und Nachweis bleiben", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 202 }));
    const { save, t } = await owned(true);
    await save(
      {
        paymentMethod: "direct_debit",
        accountHolder: "Dr. Müller",
        iban: IBAN,
        mandateConsent: true,
      },
      OWNER.password,
    );
    const before = loadOrganisation(t.db);
    const payment = {
      ibanMasked: before.ibanMasked,
      accountHolder: "Dr. Mu\u0308ller-Schmidt",
      bic: " cobadeffxxx ",
      mandate: { reference: before.mandateReference },
    };
    expect(
      (await hub(t, "PUT", doc({ creditor, payment: { method: "direct_debit", ...payment } })))
        .status,
    ).toBe(204);
    const after = loadOrganisation(t.db);
    expect(after).toMatchObject({ accountHolder: "Dr. M\u00fcller-Schmidt", bic: "COBADEFFXXX" });
    expect(after).toMatchObject({
      ibanEnc: before.ibanEnc,
      mandateText: before.mandateText,
      mandateGrantedAt: before.mandateGrantedAt,
      mandateIp: before.mandateIp,
    });
    // Erneut dasselbe: nichts zu schreiben, Revision bleibt
    await hub(t, "PUT", doc({ creditor, payment: { method: "direct_debit", ...payment } }));
    expect(loadOrganisation(t.db).revision).toBe(after.revision);
  });

  it("fehlende Schlüssel creditor und otherApps lassen den Stand, nur ein ausdrückliches null leert", async () => {
    const { t } = await owned();
    await hub(t, "PUT", doc({ creditor, meta: { otherApps: ["termind"] } }));
    await hub(t, "PUT", doc({ organisation: { name: "Neuer Name" } }));
    expect(loadOrganisation(t.db)).toMatchObject({ name: "Neuer Name", otherApps: ["termind"] });
    expect(loadOrganisation(t.db).creditor).toMatchObject({ name: creditor.name });
    await hub(t, "PUT", doc({ creditor: null, meta: { otherApps: null } }));
    expect(loadOrganisation(t.db)).toMatchObject({ creditor: null, otherApps: [] });
  });
});
