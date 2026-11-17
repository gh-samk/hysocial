import { afterEach, describe, expect, it, vi } from "vitest";
import { getMe } from "./server.ts";

const request = new Request("http://localhost/admin");
const reply = (status: number, body: unknown = {}) =>
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe("getMe", () => {
  it("5xx ist ein Fehler, keine abgelaufene Sitzung", async () => {
    reply(503);
    expect(await getMe(request)).toBe("error");
  });

  it("Netzfehler ist ein Fehler", async () => {
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("down")));
    expect(await getMe(request)).toBe("error");
  });

  it("401 heißt nicht angemeldet", async () => {
    reply(401);
    expect(await getMe(request)).toBe("none");
  });

  it("200 liefert das Konto", async () => {
    const me = { name: "Sam", email: "sam@example.com", csrf: "x" };
    reply(200, me);
    expect(await getMe(request)).toEqual(me);
  });
});
