import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import process from "node:process";
import { test, type BrowserContext, type Page } from "playwright/test";
import { login as loginForm, t } from "../lib.mjs";

export { t };

/** Test-Umgebung; Zugangsdaten nur aus der Umgebung. SETUP_TOKEN nur für die frische Instanz. */
export const cfg = () => ({
  base: process.env.BASE_URL ?? "",
  email: process.env.ADMIN_EMAIL ?? "",
  password: process.env.ADMIN_PASSWORD ?? "",
  setupToken: process.env.SETUP_TOKEN ?? "",
});

export const login = (page: Page) => loginForm(page, cfg());

/** 1x1-PNG: klein genug für jeden Lauf, groß genug für sharp. */
export const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/** API-Aufruf mit Session, CSRF und Origin wie der Browser (Zustandsänderungen brauchen beides). */
export async function api(page: Page) {
  const { base } = cfg();
  const me = await page.request.get(`${base}/api/auth/me`);
  const csrf = ((await me.json()) as { csrf: string }).csrf;
  const headers = { origin: base, "x-csrf-token": csrf };
  return {
    get: (path: string) => page.request.get(`${base}${path}`),
    send: (
      method: "POST" | "PUT" | "PATCH" | "DELETE",
      path: string,
      opts: Record<string, unknown> = {},
    ) =>
      page.request.fetch(`${base}${path}`, {
        method,
        ...opts,
        headers: { ...headers, ...(opts.headers as object) },
      }),
  };
}

/** Virtueller WebAuthn-Authenticator über CDP (nur Chromium). `remove()` räumt auf. */
export async function virtualAuthenticator(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return {
    credentials: async () =>
      (await cdp.send("WebAuthn.getCredentials", { authenticatorId })).credentials,
    remove: async () => {
      await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
      await cdp.send("WebAuthn.disable");
    },
  };
}

/** Kleiner Server auf zweitem Ursprung (anderer Port): bettet die übergebenen Adressen als iframe ein. */
export async function foreignHost(frames: string[]) {
  const server: Server = createServer((_req, res) => {
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(
      `<!doctype html><title>Fremde Seite</title>${frames.map((s, i) => `<iframe id="f${i}" src="${s}" width="400" height="300"></iframe>`).join("")}`,
    );
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}

/** Szenario ohne Ausführung: Titel und Schritte stehen im Bericht, bis es gebaut ist. */
export const scenario = (title: string, steps: string[]) =>
  test.fixme(
    title,
    { annotation: { type: "Schritte", description: steps.join(" → ") } },
    async () => {},
  );
