import { afterEach, describe, expect, it, vi } from "vitest";
import { adminGet, appOrigin, getMe } from "./server.ts";

const request = new Request("http://localhost/admin");
const reply = (status: number, body: unknown = {}) =>
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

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

describe("adminGet", () => {
  it("liefert Daten nur bei 2xx, den Status immer", async () => {
    reply(200, { a: 1 });
    expect(await adminGet(request, "/api/media")).toEqual({ status: 200, data: { a: 1 } });
    reply(404);
    expect(await adminGet(request, "/api/media/x")).toEqual({ status: 404, data: null });
  });

  it("Netzfehler ergibt Status 0", async () => {
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("down")));
    expect(await adminGet(request, "/api/media")).toEqual({ status: 0, data: null });
  });
});

describe("appOrigin", () => {
  it("nutzt ohne gültige APP_URL den eigenen Ursprung", () => {
    vi.stubEnv("APP_URL", "");
    expect(appOrigin(new URL("http://localhost:4321/admin"))).toBe("http://localhost:4321");
    vi.stubEnv("APP_URL", "https://hy.example.org/x");
    expect(appOrigin(new URL("http://localhost:4321/admin"))).toBe("https://hy.example.org");
  });
});
