import { describe, expect, it } from "vitest";
import { createT } from "@hysocial/i18n";
import {
  classify,
  messageFor,
  settleCreate,
  pasteCheckPhase,
  setupCheckPhase,
  setupMessage,
  setupTokenFrom,
} from "./outcome.ts";

const r = (status: number, data: Record<string, unknown> = {}) => ({ status, data });
const t = createT("de");

describe("classify", () => {
  it.each([
    [r(0), "network"],
    [r(429, { error: "busy" }), "busy"],
    [r(429, { error: "rate_limited", minutes: 3 }), "limited"],
    [r(401), "unauthorized"],
    [r(403, { error: "csrf" }), "csrf"],
    [r(403), "server"],
    [r(410), "gone"],
    [r(400, { error: "link_invalid" }), "linkInvalid"],
    [r(400, { error: "invalid" }), "server"], // z. B. zu langes Passwort: kein "Link abgelaufen"
    [r(500), "server"],
  ] as const)("%j -> %s", (res, expected) => {
    expect(classify(res)).toBe(expected);
  });
});

describe("messageFor", () => {
  it("busy: ohne Minutenangabe", () => {
    expect(messageFor(t, r(429, { error: "busy" }))).toBe(t("errors.busy"));
    expect(messageFor(t, r(429, { error: "busy" }))).not.toMatch(/Minute/);
  });
  it("Limit: Singular bei 1, sonst Plural", () => {
    expect(messageFor(t, r(429, { error: "rate_limited", minutes: 1 }))).toContain("1 Minute ");
    expect(messageFor(t, r(429, { error: "rate_limited", minutes: 5 }))).toContain("5 Minuten");
  });
  it("csrf, Netz und Server", () => {
    expect(messageFor(t, r(403, { error: "csrf" }))).toBe(t("errors.wrongOrigin"));
    expect(messageFor(t, r(0))).toBe(t("errors.network"));
    expect(messageFor(t, r(502))).toBe(t("errors.server"));
  });
});

describe("setupCheckPhase", () => {
  it.each([
    [r(204), "account"],
    [r(200, { organisation: { name: "X", email: "x@example.de" } }), "account"],
    [r(410), "gone"],
    [r(0), "account"],
    [r(503), "account"],
    [r(403, { error: "csrf" }), "account"],
    [r(429, { error: "rate_limited", minutes: 2 }), "account"],
    [r(400), "invalid"],
    [r(401), "invalid"],
  ] as const)("%j -> %s", (res, expected) => {
    expect(setupCheckPhase(res)).toBe(expected);
  });
});

describe("setupMessage", () => {
  it("csrf: Setup-Text, sonst wie messageFor", () => {
    expect(setupMessage(t, r(403, { error: "csrf" }))).toBe(t("setup.wrongOrigin"));
    expect(setupMessage(t, r(403, { error: "csrf" }))).not.toBe(t("errors.wrongOrigin"));
    expect(setupMessage(t, r(0))).toBe(t("errors.network"));
  });
});

describe("settleCreate", () => {
  it.each([
    [true, 201, "adopt"],
    [true, 400, "ignore"],
    [false, 201, "adopt"],
    [false, 400, "handle"],
  ] as const)("veraltet=%s status=%s -> %s", (stale, status, expected) => {
    expect(settleCreate(stale, status)).toBe(expected);
  });
});

describe("setupTokenFrom", () => {
  it.each([
    ["https://hy.example.org/setup?token=abc123&lang=de", "abc123"],
    ["http://hy.example.org/setup?lang=de&token=abc123#x", "abc123"],
    ["  abc123  ", "abc123"],
    ["abc:123", "abc:123"], // Doppelpunkt: kein Schema, also das Token selbst
    ["a+b/c=", "a+b/c="],
    ["https://hy.example.org/setup?token=a+b", "a+b"], // "+" bleibt, wird nie zum Leerzeichen
    ["https://hy.example.org/setup?token=a%2Bb%3D", "a+b="],
    ["hy.example.org/setup?token=abc", "hy.example.org/setup?token=abc"], // ohne Schema: kein Link
    ["https://hy.example.org/setup", ""],
    ["https://hy.example.org/setup?token=%E0%A4%A", ""],
    ["", ""],
    ["   ", ""],
  ])("%j -> %j", (input, expected) => {
    expect(setupTokenFrom(input)).toBe(expected);
  });
});

describe("pasteCheckPhase", () => {
  it.each([
    [r(204), "account"],
    [r(200, { organisation: { name: "X", email: "x@example.de" } }), "account"],
    [r(403, { error: "token_invalid" }), "paste"], // Server lehnt ab: zurück zum Einfügen
    [r(410), "gone"],
  ] as const)("%j -> %s", (res, expected) => {
    expect(pasteCheckPhase(res)).toBe(expected);
  });
});
