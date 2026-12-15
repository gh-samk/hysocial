import { describe, expect, it } from "vitest";
import { createT } from "@hysocial/i18n";
import {
  FIELD_RULES,
  formOf,
  invalidKey,
  mandateWording,
  needsReauth,
  TEXT_FIELDS,
  type OrganisationView,
} from "./organisation.ts";

const empty = Object.fromEntries(TEXT_FIELDS.map((k) => [k, ""])) as Record<string, string>;
const view = (over: Partial<OrganisationView> = {}): OrganisationView =>
  ({
    ...empty,
    ibanMasked: "",
    mandateReference: "",
    mandateText: "",
    mandateGrantedAt: "",
    mandateIp: "",
    otherApps: [],
    revision: 0,
    connected: true,
    operator: false,
    directDebit: false,
    creditor: null,
    ...over,
  }) as OrganisationView;

describe("formOf", () => {
  it("nimmt ohne Kontaktadresse die Anmeldeadresse als Vorschlag und füllt das Land, überschreibt aber nichts Gespeichertes", () => {
    const f = formOf(
      view({ suggest: { contactEmail: "ich@example.de", contactName: "Ich" } }),
      "Deutschland",
    );
    expect(f).toMatchObject({
      contactEmail: "ich@example.de",
      contactName: "Ich",
      country: "Deutschland",
    });
    const saved = formOf(
      view({ contactEmail: "k@example.de", contactName: "Kai", country: "Österreich" }),
      "Deutschland",
    );
    expect(saved).toMatchObject({
      contactEmail: "k@example.de",
      contactName: "Kai",
      country: "Österreich",
    });
  });
});

describe("needsReauth", () => {
  it("nur eine neue Kontaktadresse (nicht die erste) oder eine neue IBAN beim Betreiber", () => {
    expect(needsReauth(view(), "neu@example.de", "")).toBe(false); // die erste Adresse
    expect(needsReauth(view({ contactEmail: "alt@example.de" }), " Alt@Example.de ", "")).toBe(
      false,
    );
    expect(needsReauth(view({ contactEmail: "alt@example.de" }), "neu@example.de", "")).toBe(true);
    expect(
      needsReauth(
        view({ contactEmail: "a@example.de", operator: true }),
        "a@example.de",
        "DE89 3704",
      ),
    ).toBe(true);
    expect(needsReauth(view({ contactEmail: "a@example.de" }), "a@example.de", "DE89 3704")).toBe(
      false,
    ); // ohne Betreiber keine IBAN
  });
});

describe("Pflichtfelder", () => {
  it("Name, Anschrift und beide E-Mail-Adressen sind Pflicht; die Stellvertretungsadresse nur gültig, wenn gefüllt", () => {
    for (const k of ["name", "street", "postalCode", "city", "country"] as const)
      expect(FIELD_RULES[k]("", {})).toBe("errors.required");
    expect(FIELD_RULES.contactEmail("keine-mail", {})).toBe("errors.emailInvalid");
    expect(FIELD_RULES.billingEmail("", {})).toBe("errors.required");
    expect(FIELD_RULES.deputyEmail("", {})).toBeNull();
    expect(FIELD_RULES.deputyEmail("keine-mail", {})).toBe("errors.emailInvalid");
  });
});

describe("Mandat und Gründe", () => {
  it("setzt Platzhalter ein; unbekannte Gründe führen zur allgemeinen Meldung, bekannte zu ihrer eigenen (alle Schlüssel existieren)", () => {
    expect(mandateWording("{organisation}/{accountHolder}/{mandateReference}", "A", "O", "R")).toBe(
      "O/A/R",
    );
    expect(mandateWording("{accountHolder}|{organisation}", "$& {organisation}", "O", "R")).toBe(
      "$& {organisation}|O",
    );
    expect(invalidKey({ status: 400, data: { reason: "iban_invalid" } })).toBe(
      "organisation.iban_invalid",
    );
    expect(invalidKey({ status: 400, data: { reason: "unbekannt" } })).toBe("organisation.invalid");
    expect(invalidKey({ status: 400, data: {} })).toBe("organisation.invalid");
    const t = createT("de");
    for (const reason of [
      "debit_unavailable",
      "iban_needs_debit",
      "iban_required",
      "iban_invalid",
      "consent_required",
      "mandate_too_long",
      "holder_needs_iban",
    ])
      expect(t(invalidKey({ status: 400, data: { reason } }))).not.toMatch(/^organisation\./);
  });
});
