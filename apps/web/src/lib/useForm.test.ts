import { describe, expect, it } from "vitest";
import { collectErrors, rules, stillInvalid, summaryEntries } from "./useForm.ts";

const fieldRules = { email: rules.email, password: rules.required };

describe("stillInvalid", () => {
  const summary = { email: "errors.required", password: "errors.required" } as const;

  it("entfernt behobene Felder aus der Zusammenfassung", () => {
    expect(stillInvalid(summary, { email: "a@b.de", password: "x" }, fieldRules)).toEqual({});
    expect(stillInvalid(summary, { email: "a@b.de", password: "" }, fieldRules)).toEqual({
      password: "errors.required",
    });
  });

  it("aktualisiert die Meldung bei weiterhin ungültigem Wert", () => {
    expect(stillInvalid(summary, { email: "kaputt", password: "" }, fieldRules).email).toBe(
      "errors.emailInvalid",
    );
  });

  it("fügt nie neue Felder hinzu", () => {
    expect(stillInvalid({}, { email: "", password: "" }, fieldRules)).toEqual({});
  });
});

describe("rules", () => {
  it("Passwort: Obergrenze 256 wie der Server", () => {
    expect(rules.newPassword("a".repeat(256), {})).toBeNull();
    expect(rules.newPassword("a".repeat(257), {})).toBe("errors.passwordLong");
    expect(rules.newPassword("a".repeat(11), {})).toBe("errors.passwordShort");
    expect(rules.password("a".repeat(257), {})).toBe("errors.passwordLong");
    expect(rules.password("x", {})).toBeNull();
  });
});

describe("collectErrors", () => {
  it("prüft nur die genannten Felder", () => {
    const all = { email: "", password: "" };
    expect(collectErrors(["password"], all, fieldRules)).toEqual({ password: "errors.required" });
    expect(collectErrors([], all, fieldRules)).toEqual({});
  });
});

describe("summaryEntries", () => {
  const labels = { email: "E-Mail", password: "Passwort" };
  it("erst ab zwei Fehlern", () => {
    expect(summaryEntries({ email: "errors.required" }, labels)).toEqual([]);
    expect(
      summaryEntries({ email: "errors.required", password: "errors.required" }, labels),
    ).toHaveLength(2);
  });
  it("ignoriert Einträge ohne Label (Phasenwechsel) und leere Werte", () => {
    expect(
      summaryEntries(
        { email: "errors.required", name: "errors.required", password: undefined },
        labels,
      ),
    ).toEqual([]);
  });
});
