import type { Key } from "@hysocial/i18n";
import { EMAIL_RE, type ApiResult } from "./client.ts";
import { rules } from "./useForm.ts";

/** Felder des Formulars: gleiche Namen wie `organisationInput` in apps/api/src/organisation.ts. */
export const TEXT_FIELDS = [
  "name",
  "legalForm",
  "website",
  "vatId",
  "street",
  "houseNumber",
  "postalCode",
  "city",
  "country",
  "billingName",
  "billingStreet",
  "billingHouseNumber",
  "billingPostalCode",
  "billingCity",
  "billingCountry",
  "billingEmail",
  "contactName",
  "contactRole",
  "contactEmail",
  "contactPhone",
  "deputyName",
  "deputyRole",
  "deputyEmail",
  "deputyPhone",
  "paymentMethod",
  "accountHolder",
  "bic",
] as const;
export type TextField = (typeof TEXT_FIELDS)[number];
export type FormValues = Record<TextField, string>;

/** Antwort von GET und PUT /api/settings/organisation (die IBAN steht nie darin, nur ihre Maske). */
export type OrganisationView = FormValues & {
  ibanMasked: string;
  mandateReference: string;
  mandateText: string;
  mandateGrantedAt: string;
  mandateIp: string;
  otherApps: string[];
  /** Stand des Datensatzes; geht beim Speichern als Basis zurück (409, wenn er inzwischen geändert wurde). */
  revision: number;
  connected: boolean;
  operator: boolean;
  directDebit: boolean;
  creditor: { name: string; id: string; mandateText: string } | null;
  /** Nur im GET und nur ohne gespeicherte Kontaktadresse: die Anmeldeadresse als Vorschlag. */
  suggest?: { contactEmail: string; contactName: string } | null;
};

/** Startwerte: der gespeicherte Stand; ohne Kontaktadresse die Anmeldeadresse als Vorschlag, ohne Land die Vorgabe der Sprache. */
export function formOf(o: OrganisationView, defaultCountry: string): FormValues {
  const v = Object.fromEntries(TEXT_FIELDS.map((k) => [k, o[k] ?? ""])) as FormValues;
  if (o.suggest) {
    v.contactEmail = o.suggest.contactEmail;
    v.contactName = v.contactName || o.suggest.contactName;
  }
  return { ...v, country: v.country || defaultCountry };
}

const optionalEmail: (v: string, all: Record<string, string>) => Key | null = (v) =>
  !v.trim() || EMAIL_RE.test(v.trim()) ? null : "errors.emailInvalid";

/** Pflichtfelder wie in `organisationInput` (die API prüft dasselbe). */
export const FIELD_RULES = {
  name: rules.required,
  street: rules.required,
  postalCode: rules.required,
  city: rules.required,
  country: rules.required,
  billingEmail: rules.email,
  contactEmail: rules.email,
  deputyEmail: optionalEmail,
};
export const REQUIRED = Object.keys(FIELD_RULES) as (keyof typeof FIELD_RULES)[];

/** Eine neue Kontaktadresse (die erste zählt nicht) oder eine neue IBAN verlangt eine frische Anmeldung (die API entscheidet genauso). */
export const needsReauth = (o: OrganisationView, contactEmail: string, iban: string) =>
  (o.contactEmail !== "" && contactEmail.trim().toLowerCase() !== o.contactEmail) ||
  (o.operator && iban.trim() !== "");

/** Wortlaut des Mandats, wie ihn die Kundin liest; die Referenz vergibt der Server beim Speichern und setzt sie selbst ein. */
export const mandateWording = (
  template: string,
  holder: string,
  organisation: string,
  reference: string,
) =>
  template.replace(
    /\{(mandateReference|accountHolder|organisation)\}/g,
    (_, k: string) => ({ mandateReference: reference, accountHolder: holder, organisation })[k]!,
  );

/** Gründe der API (400 `{ error: "invalid", reason }`) → Meldung; ohne Grund die allgemeine Prüfmeldung. */
const REASONS = {
  debit_unavailable: "organisation.debit_unavailable",
  iban_needs_debit: "organisation.iban_needs_debit",
  iban_required: "organisation.iban_required",
  iban_invalid: "organisation.iban_invalid",
  consent_required: "organisation.consent_required",
  mandate_too_long: "organisation.mandate_too_long",
  holder_needs_iban: "organisation.holder_needs_iban",
} as const satisfies Record<string, Key>;

export function invalidKey({ data }: ApiResult): Key {
  const reason = data.reason as string | undefined;
  return reason && reason in REASONS
    ? REASONS[reason as keyof typeof REASONS]
    : "organisation.invalid";
}
