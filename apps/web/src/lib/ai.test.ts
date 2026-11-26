import { describe, expect, it } from "vitest";
import { activityDetail, configSnippet, mcpUrl, DEFAULT_SCOPE, SCOPES } from "./ai.ts";

describe("KI-Zugang", () => {
  it("Adresse und Konfig-Beispiel nennen /mcp und den Platzhalter, nie einen echten Schlüssel", () => {
    expect(mcpUrl("https://hy.example.org")).toBe("https://hy.example.org/mcp");
    const json = configSnippet("https://hy.example.org/mcp");
    expect(JSON.parse(json).mcpServers.hysocial.args).toContain("https://hy.example.org/mcp");
    expect(json).toContain("hsmcp_...");
  });
  it("Standard ist die mittlere Stufe, die höchste ist nur eine Auswahl unter dreien", () => {
    expect(DEFAULT_SCOPE).toBe("draft");
    expect(SCOPES.map(([id]) => id)).toEqual(["read", "draft", "publish"]);
  });
  it("Details: Upload mit Art und Größe, bekannte Gründe übersetzbar, unbekannte als Code", () => {
    expect(activityDetail({ meta: { type: "video", bytes: 5 } }).upload).toEqual({
      type: "media.typeVideo",
      bytes: 5,
    });
    expect(activityDetail({ meta: { reason: "too_large" } })).toMatchObject({
      reason: "ai.denyBig",
      known: true,
    });
    expect(activityDetail({ meta: { required: "publish" } })).toMatchObject({ known: true });
    expect(activityDetail({ meta: { reason: "not_found" } })).toMatchObject({
      reason: "not_found",
      known: false,
    });
    expect(activityDetail({ meta: null })).toEqual({
      upload: undefined,
      reason: undefined,
      known: false,
    });
  });
});
