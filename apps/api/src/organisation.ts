import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import type { Env } from "@hysocial/config";
import { organisation, owner, type Db } from "@hysocial/db";
import { BACKUP_INFO, openSecret, sealSecret } from "./backup-target.ts";
import { clientIp } from "./client-ip.ts";
import {
  CONTRACT_CHECK_SUBJECT,
  SIGNATURE_HEADER,
  hubConnected,
  hubTokenSet,
  signatureHeader,
  type HubEnv,
  type HubNotify,
} from "./hub-notify.ts";
import { bad, claim, parse } from "./http.ts";
import { mediaViews, type Vars } from "./media/shared.ts";
import { headerReauth, type createReauth } from "./reauth.ts";
import { safeEqual } from "./safe-equal.ts";
import type { SessionEnv } from "./session.ts";

/** Entity-Tag des Datensatzes: `"r<revision>"`. */
const etagOf = (o: Organisation) => `"r${o.revision}"`;
const IBAN_INFO = "hysocial-organisation-iban";
export const ORGANISATION_PATH = "/api/organisation";
/** Wie die Rolle der Person im Verlauf der Organisation heißt (HySocial kennt nur die eine Inhaberin bzw. den einen Inhaber). */
export const OWNER_LABEL = "Inhaberin/Inhaber";

export type OrganisationEnv = Pick<Env, "APP_URL" | "CONFIG_KEY"> & SessionEnv & HubEnv;

type Payment = "" | "direct_debit" | "bank_transfer";
type Creditor = { name: string; id: string; mandateText: string };

/** Der gespeicherte Datensatz (flach). Leer ist "", nie null; im Dokument (Schema v1) wird daraus null. */
export type Organisation = {
  name: string;
  legalForm: string;
  website: string;
  vatId: string;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  country: string;
  billingName: string;
  billingStreet: string;
  billingHouseNumber: string;
  billingPostalCode: string;
  billingCity: string;
  billingCountry: string;
  billingEmail: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  contactRole: string;
  deputyName: string;
  deputyEmail: string;
  deputyPhone: string;
  deputyRole: string;
  paymentMethod: Payment;
  accountHolder: string;
  bic: string;
  /** AES-256-GCM (CONFIG_KEY); verlässt den Server nur im GET der Verwaltung. */
  ibanEnc: string;
  ibanMasked: string;
  mandateReference: string;
  mandateText: string;
  mandateGrantedAt: string;
  mandateIp: string;
  mandateSignedOn: string;
  /** Vom Betreiber (saas-instant) per PUT; ohne ihn gibt es keinen Zahlungsbereich. */
  creditor: Creditor | null;
  /** Slugs der weiteren Apps der Organisation (nur per PUT). */
  otherApps: string[];
  updatedAt: string;
  /** Zähler; jeder Schreibvorgang (auch ein PUT der Verwaltung) erhöht ihn. Das Formular schickt ihn als Basis zurück. */
  revision: number;
  changedByName: string;
  changedByRole: string;
};

export const emptyOrganisation = (): Organisation => ({
  name: "",
  legalForm: "",
  website: "",
  vatId: "",
  street: "",
  houseNumber: "",
  postalCode: "",
  city: "",
  country: "",
  billingName: "",
  billingStreet: "",
  billingHouseNumber: "",
  billingPostalCode: "",
  billingCity: "",
  billingCountry: "",
  billingEmail: "",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  contactRole: "",
  deputyName: "",
  deputyEmail: "",
  deputyPhone: "",
  deputyRole: "",
  paymentMethod: "",
  accountHolder: "",
  bic: "",
  ibanEnc: "",
  ibanMasked: "",
  mandateReference: "",
  mandateText: "",
  mandateGrantedAt: "",
  mandateIp: "",
  mandateSignedOn: "",
  creditor: null,
  otherApps: [],
  updatedAt: "",
  revision: 0,
  changedByName: "",
  changedByRole: "",
});

/** Der gespeicherte Datensatz ist nicht lesbar. Nie als leer behandeln: eine Speicherung würde ihn überschreiben (503 statt dessen). */
export class OrganisationUnreadable extends Error {
  constructor() {
    super("organisation_unreadable");
    this.name = "OrganisationUnreadable";
  }
}

export function loadOrganisation(db: Db): Organisation {
  const row = db.select().from(organisation).where(eq(organisation.id, 1)).get();
  if (!row) return emptyOrganisation();
  let data: Partial<Organisation>;
  try {
    data = JSON.parse(row.data) as Partial<Organisation>;
  } catch {
    throw new OrganisationUnreadable();
  }
  if (typeof data !== "object" || data === null || Array.isArray(data))
    throw new OrganisationUnreadable();
  return { ...emptyOrganisation(), ...data, ibanEnc: row.ibanEnc };
}

/** Schreibt und erhöht die Revision (synchron: zwischen Lesen und Schreiben liegt kein await). */
function saveOrganisation(db: Db, o: Organisation): Organisation {
  o = { ...o, revision: loadOrganisation(db).revision + 1 };
  const { ibanEnc, ...data } = o;
  const values = { data: JSON.stringify(data), ibanEnc };
  db.insert(organisation)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: organisation.id, set: values })
    .run();
  return o;
}

/** Die IBAN im Klartext; "" ohne IBAN oder wenn sie sich nicht entschlüsseln lässt (CONFIG_KEY geändert), dann mit Warnung ohne den Wert. */
function openIban(env: Pick<Env, "CONFIG_KEY">, o: Organisation, strict = false): string {
  if (!o.ibanEnc) return "";
  // Zweckgebundener Schlüssel; ältere Werte (Schlüssel des Sicherungsziels) bleiben lesbar
  const iban =
    openSecret(env.CONFIG_KEY, o.ibanEnc, IBAN_INFO) ??
    openSecret(env.CONFIG_KEY, o.ibanEnc, BACKUP_INFO);
  if (iban === null) {
    console.warn("Die gespeicherte IBAN lässt sich nicht entschlüsseln (CONFIG_KEY geändert?).");
    // Beim Ändern lässt sich nichts vergleichen: abbrechen statt still ein neues Mandat anzulegen
    if (strict) throw new OrganisationUnreadable();
  }
  return iban ?? "";
}

/* ---------------- Dokument (Schema v1) ---------------- */

/** Pfad im Dokument (Schema v1) → Feld des gespeicherten Datensatzes. Die IBAN hat eine eigene Behandlung. */
const PATHS: [string, keyof Organisation][] = [
  ["organisation.name", "name"],
  ["organisation.legalForm", "legalForm"],
  ["organisation.website", "website"],
  ["organisation.vatId", "vatId"],
  ["address.street", "street"],
  ["address.houseNumber", "houseNumber"],
  ["address.postalCode", "postalCode"],
  ["address.city", "city"],
  ["address.country", "country"],
  ["billing.name", "billingName"],
  ["billing.street", "billingStreet"],
  ["billing.houseNumber", "billingHouseNumber"],
  ["billing.postalCode", "billingPostalCode"],
  ["billing.city", "billingCity"],
  ["billing.country", "billingCountry"],
  ["billing.email", "billingEmail"],
  ["contact.name", "contactName"],
  ["contact.email", "contactEmail"],
  ["contact.phone", "contactPhone"],
  ["contact.role", "contactRole"],
  ["deputy.name", "deputyName"],
  ["deputy.email", "deputyEmail"],
  ["deputy.phone", "deputyPhone"],
  ["deputy.role", "deputyRole"],
  ["payment.method", "paymentMethod"],
  ["payment.accountHolder", "accountHolder"],
  ["payment.bic", "bic"],
  ["payment.mandate.reference", "mandateReference"],
  ["payment.mandate.text", "mandateText"],
  ["payment.mandate.grantedAt", "mandateGrantedAt"],
  ["payment.mandate.ip", "mandateIp"],
  ["payment.mandate.signedOn", "mandateSignedOn"],
];
/** Das Mandat gehört mit der IBAN zusammen: diese Felder wechseln nur gemeinsam (neue IBAN = neues Mandat). */
const MANDATE: (keyof Organisation)[] = [
  "accountHolder",
  "bic",
  "mandateReference",
  "mandateText",
  "mandateGrantedAt",
  "mandateIp",
  "mandateSignedOn",
];

const dig = (root: unknown, path: string[]): unknown =>
  path.reduce<unknown>(
    (n, k) => (n && typeof n === "object" ? (n as Record<string, unknown>)[k] : undefined),
    root,
  );
function put(root: Record<string, unknown>, path: string[], value: unknown) {
  let n = root;
  for (const k of path.slice(0, -1)) n = (n[k] ??= {}) as Record<string, unknown>;
  n[path.at(-1)!] = value;
}

const text = (max = 500) => z.string().max(max).nullable().optional();
const mail = z.email().max(254).nullable().optional();
const group = <T extends z.ZodRawShape>(shape: T) => z.strictObject(shape).optional();
/** `organisation.v1.json` von saas-instant; unbekannte Eigenschaften werden abgelehnt (additionalProperties: false). */
export const documentSchema = z.strictObject({
  schemaVersion: z.literal(1),
  organisation: group({ name: text(), legalForm: text(), website: text(), vatId: text() }),
  address: group({
    street: text(),
    houseNumber: text(),
    postalCode: text(),
    city: text(),
    country: text(),
  }),
  billing: group({
    name: text(),
    street: text(),
    houseNumber: text(),
    postalCode: text(),
    city: text(),
    country: text(),
    email: mail,
  }),
  contact: z.strictObject({ name: text(), email: z.email().max(254), phone: text(), role: text() }),
  deputy: group({ name: text(), email: mail, phone: text(), role: text() }),
  payment: group({
    method: z.enum(["direct_debit", "bank_transfer"]).nullable().optional(),
    accountHolder: text(),
    // Eine volle IBAN darf in einem PUT nie stehen (nur null oder gar nicht)
    iban: z.null().optional(),
    ibanMasked: text(40),
    bic: text(),
    mandate: group({
      reference: text(),
      text: text(4000),
      grantedAt: z.iso.datetime({ offset: true }).nullable().optional(),
      ip: text(),
      signedOn: z.iso.date().nullable().optional(),
    }),
  }),
  creditor: z
    .strictObject({ name: text(), id: text(), mandateText: text(4000) })
    .nullable()
    .optional(),
  meta: group({
    changedBy: z
      .strictObject({ name: text(120), role: text(80) })
      .nullable()
      .optional(),
    changedAt: z.iso.datetime({ offset: true }).nullable().optional(),
    otherApps: z.array(z.string().max(100)).max(50).nullable().optional(),
  }),
});

/**
 * Der Datensatz für `GET /api/organisation`. NUR hier verlässt die volle IBAN den Server, und nur zur Verwaltung (Bearer
 * `ORGANISATION_TOKEN`); sonst gibt es sie nirgends. `null` ohne gespeicherte Kontaktadresse (dann 404).
 */
export function organisationDocument(env: Pick<Env, "CONFIG_KEY">, o: Organisation) {
  if (!o.contactEmail) return null;
  const doc: Record<string, unknown> = { schemaVersion: 1 };
  for (const [path, key] of PATHS) put(doc, path.split("."), o[key] || null);
  put(doc, ["payment", "iban"], openIban(env, o) || null);
  put(doc, ["payment", "ibanMasked"], o.ibanMasked || null);
  doc.meta = {
    changedBy:
      o.changedByName || o.changedByRole
        ? { name: o.changedByName || null, role: o.changedByRole || null }
        : null,
    changedAt: o.updatedAt || null,
  };
  return doc;
}

/**
 * `PUT /api/organisation`: ersetzt den Stand mit dem zusammengeführten Datensatz der Verwaltung. Löst KEINE Änderungsmeldung
 * aus (sonst eine Schleife). Das Mandat bleibt unverändert, solange das Dokument weder eine andere maskierte IBAN noch eine
 * andere Mandatsreferenz trägt: eine volle IBAN kommt nie, die Instanz übernimmt dann nur Maske und Nachweis der anderen App.
 */
export function replaceOrganisation(db: Db, d: z.infer<typeof documentSchema>) {
  const prev = loadOrganisation(db);
  const next: Organisation = { ...prev };
  const mask = d.payment?.ibanMasked || "";
  const reference = d.payment?.mandate?.reference || "";
  // Neues Mandat = andere Maske ODER andere Referenz (zwei IBANs können auf dieselben vier Ziffern enden). Gleiche Endziffern bei
  // neuer Referenz heißt neue IBAN, also muss die alte lokale IBAN weg. Das Mandat ersetzt das lokale ohne erneute Zustimmung
  // in dieser App: erteilt und nachgewiesen wurde es in der Quell-App.
  const adoptMandate =
    mask !== "" &&
    (mask !== prev.ibanMasked || (reference !== "" && reference !== prev.mandateReference));
  for (const [path, key] of PATHS) {
    // Kontoinhaber und BIC sind Korrekturen der Verwaltung und gelten immer; der übrige Mandatsnachweis nur mit neuem Mandat
    if (MANDATE.includes(key) && !adoptMandate && key !== "accountHolder" && key !== "bic")
      continue;
    const raw = dig(d, path.split(".")) as string | null | undefined;
    if (MANDATE.includes(key) && !adoptMandate && raw == null) continue; // fehlt die Angabe, bleibt der Stand
    const v = (raw ?? "").trim().normalize("NFC");
    (next as unknown as Record<string, string>)[key] = key === "bic" ? v.toUpperCase() : v;
  }
  if (adoptMandate) Object.assign(next, { ibanMasked: mask, ibanEnc: "" });
  // Fehlt der Schlüssel, bleibt der gespeicherte Wert; nur ein ausdrückliches null leert ihn
  if (d.creditor !== undefined)
    next.creditor = d.creditor
      ? {
          name: d.creditor.name ?? "",
          id: d.creditor.id ?? "",
          mandateText: d.creditor.mandateText ?? "",
        }
      : null;
  if (d.meta?.otherApps !== undefined) next.otherApps = d.meta.otherApps ?? [];
  if (d.meta?.changedAt)
    Object.assign(next, {
      updatedAt: d.meta.changedAt,
      changedByName: d.meta.changedBy?.name ?? "",
      changedByRole: d.meta.changedBy?.role ?? "",
    });
  // Ein unveränderter Abgleich (z. B. nachts) darf die Revision nicht erhöhen: offene Formulare bekämen sonst ein 409
  const same = (x: Organisation) => JSON.stringify({ ...x, revision: 0 });
  if (same(next) !== same(prev)) saveOrganisation(db, next);
}

/* ---------------- Oberfläche ---------------- */

/** Was die Einstellungen zeigen: nie die verschlüsselte IBAN; dazu was die Verwaltung über Betreiber und weitere Apps mitgeteilt hat. */
export function organisationView(env: HubEnv, o: Organisation) {
  const { creditor, ...rest } = { ...o, ibanEnc: undefined }; // undefined fällt aus dem JSON: die verschlüsselte IBAN verlässt den Server nie
  return {
    ...rest,
    connected: hubConnected(env),
    /** Ohne Betreiber gibt es keinen Zahlungsbereich. */
    operator: !!creditor?.name,
    directDebit: !!creditor?.name && !!creditor.id && !!creditor.mandateText,
    creditor: creditor?.name ? creditor : null,
  };
}

const optText = (max: number) => z.string().trim().max(max).default("");
const optEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email())
  .or(z.literal(""))
  .default("");
/**
 * Der Datensatz aus den Einstellungen. Pflicht sind Name, Anschrift, Rechnungs- und Kontakt-E-Mail; Telefon, Stellvertretung und
 * Zahlung sind optional. `iban` ist nur die Eingabe einer NEUEN IBAN: gespeichert wird sie verschlüsselt, angezeigt nur maskiert.
 */
export const organisationInput = z.strictObject({
  name: z.string().trim().normalize("NFC").min(1).max(120),
  legalForm: optText(80),
  website: z
    .url({ protocol: /^https?$/ })
    .max(500)
    .or(z.literal(""))
    .default(""),
  vatId: z
    .string()
    .max(30)
    .transform((s) => s.replace(/[\s.‐-―-]/g, "").toUpperCase())
    // Leerzeichen, Bindestriche und Punkte sind Schreibweise; DE hat genau 9 Ziffern, andere Länder nur die lockere Form
    .refine(
      (v) => v === "" || (v.startsWith("DE") ? /^DE\d{9}$/ : /^[A-Z]{2}[A-Z0-9+*]{2,12}$/).test(v),
    )
    .default(""),
  street: z.string().trim().min(1).max(120),
  houseNumber: optText(20),
  postalCode: z.string().trim().min(1).max(12),
  city: z.string().trim().min(1).max(120),
  country: z.string().trim().min(1).max(80),
  billingName: optText(120),
  billingStreet: optText(120),
  billingHouseNumber: optText(20),
  billingPostalCode: optText(12),
  billingCity: optText(120),
  billingCountry: optText(80),
  billingEmail: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  contactName: optText(120),
  contactEmail: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  contactPhone: optText(40),
  contactRole: optText(80),
  deputyName: optText(120),
  deputyEmail: optEmail,
  deputyPhone: optText(40),
  deputyRole: optText(80),
  paymentMethod: z.enum(["direct_debit", "bank_transfer"]).or(z.literal("")).default(""),
  accountHolder: z.string().trim().normalize("NFC").max(120).default(""),
  bic: optText(11),
  iban: optText(40),
  mandateConsent: z.boolean().default(false),
  /** Stand, auf dem das Formular beruht (`revision` der Ansicht). */
  revision: z.number().int().min(0),
});
type Input = Omit<z.infer<typeof organisationInput>, "revision">;

/** Vergleich unabhängig von Rändern und Unicode-Schreibweise. */
const sameText = (a: string, b: string) => a.trim().normalize("NFC") === b.trim().normalize("NFC");

/** Platzhalter in EINEM Durchlauf und per Funktion einsetzen: `$&`, `$$` in Eingaben bleiben Text, Eingaben werden nie erneut ersetzt. */
export const fillMandate = (template: string, values: Record<string, string>) =>
  template.replace(
    /\{(mandateReference|accountHolder|organisation)\}/g,
    (_, k: string) => values[k]!,
  );

/** IBAN-Prüfsumme (ISO 7064, Modulo 97). */
function validIban(iban: string) {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) =>
    String(c.charCodeAt(0) - 55),
  );
  let rest = 0;
  for (const ch of digits) rest = (rest * 10 + Number(ch)) % 97;
  return rest === 1;
}

const newMandateReference = () => `HS-${randomBytes(5).toString("hex").toUpperCase()}`;

export type UpdateReason =
  | "debit_unavailable"
  | "iban_needs_debit"
  | "iban_required"
  | "iban_invalid"
  | "consent_required"
  | "mandate_too_long"
  | "holder_needs_iban";

/**
 * Prüft die Eingabe gegen den gespeicherten Stand und baut den neuen. `reauth`: eine neue Kontaktadresse (die erste Eingabe
 * zählt nicht) oder ein neues Mandat verlangt eine frische Anmeldung, bevor `next` gespeichert wird. Ohne Betreiber gibt es
 * keinen Zahlungsbereich: Zahlungsangaben und IBAN werden ignoriert.
 */
export function planUpdate(
  env: Pick<Env, "CONFIG_KEY">,
  prev: Organisation,
  input: Input,
  ip: string,
  now = new Date(),
) {
  const { iban, mandateConsent, ...fields } = input;
  const creditor = prev.creditor;
  const operator = !!creditor?.name;
  const debit = operator && !!creditor!.id && !!creditor!.mandateText;
  const newIban = iban.replace(/\s+/g, "").toUpperCase();
  const ibanChanged = operator && newIban !== "" && newIban !== openIban(env, prev, true);
  const reauth =
    (prev.contactEmail !== "" && fields.contactEmail !== prev.contactEmail) || ibanChanged;

  const next: Organisation = { ...prev, ...fields };
  // Zahlungsangaben nur mit Betreiber; das Mandat wechselt allein mit einer neuen IBAN
  const method = operator ? fields.paymentMethod : prev.paymentMethod;
  Object.assign(next, { paymentMethod: method, accountHolder: prev.accountHolder, bic: prev.bic });
  const refuse = (reason: UpdateReason) => ({ reason }) as const;
  if (method === "direct_debit" && !debit && prev.paymentMethod !== "direct_debit")
    return refuse("debit_unavailable");
  if (operator && method === "direct_debit" && !ibanChanged && !prev.ibanMasked)
    return refuse("iban_required");
  // Kontoinhaber und BIC gehören zum Mandat: ohne neue IBAN nicht änderbar (nicht still verwerfen)
  if (
    operator &&
    !ibanChanged &&
    (!sameText(fields.accountHolder, prev.accountHolder) ||
      fields.bic.trim().toUpperCase() !== prev.bic.trim().toUpperCase())
  )
    return refuse("holder_needs_iban");
  if (ibanChanged) {
    if (method !== "direct_debit") return refuse("iban_needs_debit");
    if (!debit) return refuse("debit_unavailable");
    if (!validIban(newIban)) return refuse("iban_invalid");
    if (!mandateConsent) return refuse("consent_required");
    // Die Referenz vergibt nur der Server, beim Speichern; der gespeicherte Wortlaut trägt genau sie
    const reference = newMandateReference();
    // Fehlt der Platzhalter, hängt die Referenz am Ende, damit der Nachweis sie immer trägt. Nie abschneiden: zu lang = ablehnen.
    const template = creditor!.mandateText.includes("{mandateReference}")
      ? creditor!.mandateText
      : `${creditor!.mandateText}\nMandatsreferenz: {mandateReference}`;
    const mandateText = fillMandate(template, {
      mandateReference: reference,
      accountHolder: fields.accountHolder || fields.name,
      organisation: fields.name,
    });
    if (mandateText.length > 4000) return refuse("mandate_too_long");
    Object.assign(next, {
      ibanEnc: sealSecret(env.CONFIG_KEY, newIban, IBAN_INFO),
      ibanMasked: `••••${newIban.slice(-4)}`,
      accountHolder: fields.accountHolder,
      bic: fields.bic.toUpperCase(),
      mandateReference: reference,
      mandateText,
      mandateGrantedAt: now.toISOString(),
      mandateIp: ip,
      mandateSignedOn: now.toISOString().slice(0, 10),
    });
  }
  const changed = (Object.keys(next) as (keyof Organisation)[]).some(
    (k) => k !== "creditor" && k !== "otherApps" && next[k] !== prev[k],
  );
  return { next, reauth, changed };
}

/* ---------------- Routen ---------------- */

type Reauth = ReturnType<typeof createReauth>;

/**
 * Vertrag 2 mit saas-instant (`GET`/`PUT /api/organisation` mit ORGANISATION_TOKEN) und die Einstellungen der Inhaberin
 * (Sitzung und CSRF; HySocial hat genau eine Inhaberin bzw. einen Inhaber, API-Schlüssel und KI erreichen diese Routen nie).
 */
export function organisationRoutes(env: OrganisationEnv, db: Db, reauth: Reauth, hub: HubNotify) {
  const r = new Hono<Vars>();
  const { authed } = mediaViews(env, db);
  const gate = headerReauth(reauth);

  /** Wie /api/metrics, aber mit dem getrennten ORGANISATION_TOKEN (darf schreiben); ohne Token gibt es die Endpunkte nicht. */
  const hubAuth = createMiddleware(async (c, next) => {
    // Begrenzung je IP (Raten des Tokens); saas-instant ruft selten auf
    const limited = claim(c, db, [[`hub:ip:${clientIp(c)}`, 30]], 60_000);
    if (limited) return limited;
    if (!hubTokenSet(env)) return c.json({ error: "not_found" }, 404);
    const match = /^Bearer (.+)$/i.exec(c.req.header("authorization") ?? "");
    if (!match?.[1] || !safeEqual(env.ORGANISATION_TOKEN!, match[1]))
      return c.json({ error: "unauthorized" }, 401, { "WWW-Authenticate": "Bearer" });
    await next();
  });

  r.get("/organisation", hubAuth, (c) => {
    const o = loadOrganisation(db);
    const doc = organisationDocument(env, o);
    return doc ? c.json(doc, 200, { ETag: etagOf(o) }) : c.json({ error: "not_found" }, 404);
  });

  r.put("/organisation", hubAuth, async (c) => {
    // Vertragsprüfung: die Antwort trägt eine Signatur über die Nonce aus der Anfrage (die Verwaltung kann keine Meldung auslösen)
    const nonce = c.req.header("x-contract-check");
    if (nonce !== undefined && !/^[A-Za-z0-9_-]{8,64}$/.test(nonce)) return bad(c);
    // Bedingter Schreibzugriff: ohne If-Match 428; ein Speichern in der App zwischen GET und PUT geht so nicht verloren (412)
    const match = c.req.header("if-match");
    if (match === undefined) return c.json({ error: "precondition_required" }, 428);
    const doc = await parse(c, documentSchema);
    if (!doc) return bad(c);
    // Prüfen und Schreiben ohne await dazwischen; `*` gilt nur, solange es noch keinen Datensatz gibt
    const prev = loadOrganisation(db);
    if (match === "*" ? prev.contactEmail !== "" : match !== etagOf(prev))
      return c.json({ error: "precondition_failed" }, 412);
    replaceOrganisation(db, doc);
    c.header("ETag", etagOf(loadOrganisation(db)));
    if (nonce !== undefined && env.ORGANISATION_SIGNING_KEY)
      c.header(
        SIGNATURE_HEADER,
        signatureHeader(env.ORGANISATION_SIGNING_KEY, CONTRACT_CHECK_SUBJECT, nonce),
      );
    return c.body(null, 204);
  });

  r.get("/settings/organisation", authed, (c) => {
    const o = loadOrganisation(db);
    // Solange keine Kontaktadresse gespeichert ist, schlägt die Oberfläche die Anmeldeadresse vor (nur als Vorgabe im Formular)
    const who = o.contactEmail
      ? null
      : db
          .select()
          .from(owner)
          .where(eq(owner.id, c.get("ownerId")))
          .get();
    return c.json({
      ...organisationView(env, o),
      suggest: who ? { contactEmail: who.email, contactName: who.name } : null,
    });
  });

  r.put("/settings/organisation", authed, async (c) => {
    const parsed = await parse(c, organisationInput);
    if (!parsed) return bad(c);
    const { revision, ...input } = parsed;
    const stale = () => c.json({ error: "conflict" }, 409);
    const first = loadOrganisation(db);
    if (first.revision !== revision) return stale();
    const early = planUpdate(env, first, input, clientIp(c));
    if ("reason" in early) return c.json({ error: "invalid", reason: early.reason }, 400);
    if (early.reauth) {
      const refused = await gate(c);
      if (refused) return refused;
    }
    // Erst jetzt den Stand lesen, prüfen und schreiben: ab hier gibt es kein await mehr, ein PUT der Verwaltung während
    // der Passwortprüfung führt so zu 409 statt zu einem Überschreiben (alte IBAN, altes Mandat).
    const prev = loadOrganisation(db);
    if (prev.revision !== revision) return stale();
    const plan = planUpdate(env, prev, input, clientIp(c));
    if ("reason" in plan) return c.json({ error: "invalid", reason: plan.reason }, 400);
    if (!plan.changed) return c.json(organisationView(env, prev));
    const me = db
      .select()
      .from(owner)
      .where(eq(owner.id, c.get("ownerId")))
      .get();
    const saved = saveOrganisation(db, {
      ...plan.next,
      updatedAt: new Date().toISOString(),
      changedByName: me?.name ?? "",
      changedByRole: OWNER_LABEL,
    });
    void hub.notify();
    return c.json(organisationView(env, saved));
  });

  return r;
}
