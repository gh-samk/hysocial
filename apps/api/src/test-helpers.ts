import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "@hysocial/db";
import { createApp, type AppEnv } from "./app.ts";
import type { SendMail } from "./mail.ts";

export const ORIGIN = "https://hy.example.com";
export const env: AppEnv = {
  METRICS_TOKEN: "metrics-token-1234567",
  SETUP_TOKEN: "setup-token-1234567",
  SESSION_SECRET: "session-secret-1234567",
  CONFIG_KEY: "config-key-1234567890",
  APP_URL: `${ORIGIN}/`,
  COOKIE_SECURE: true,
  DATA_DIR: mkdtempSync(join(tmpdir(), "hy-data-")),
  MAX_UPLOAD_MB: 1,
};
// Simuliert Caddy: Socket-Peer ist privat, X-Forwarded-For trägt die Client-IP.
const socket = { incoming: { socket: { remoteAddress: "10.0.0.2" } } };

export function setup(opts: { sendMail?: SendMail; env?: Partial<AppEnv> } = {}) {
  const db = openDb(":memory:");
  const app = createApp({ ...env, ...opts.env }, db, opts);
  /** JSON-Anfrage mit passendem Origin; ip/cookie/csrf optional. */
  const call = (
    method: string,
    path: string,
    body?: unknown,
    o: {
      ip?: string;
      cookie?: string;
      csrf?: string;
      origin?: string | null;
      headers?: Record<string, string>;
    } = {},
  ) =>
    app.request(
      path,
      {
        method,
        headers: {
          "content-type": "application/json",
          ...(o.origin === null ? {} : { origin: o.origin ?? ORIGIN }),
          "x-forwarded-for": o.ip ?? "203.0.113.1",
          ...(o.cookie ? { cookie: o.cookie } : {}),
          ...(o.csrf ? { "x-csrf-token": o.csrf } : {}),
          ...o.headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      socket,
    );
  return { db, app, call };
}

/** "name=value" aus Set-Cookie, direkt als Cookie-Header nutzbar. */
export const cookieOf = (res: Response) => res.headers.get("set-cookie")?.split(";")[0] ?? "";

export const OWNER = { name: "Sam", email: "sam@example.com", password: "correct horse battery" };

/** Legt den Besitzer per Passwort-Setup an. */
export async function createOwner(t: ReturnType<typeof setup>) {
  const res = await t.call("POST", "/api/setup", {
    token: env.SETUP_TOKEN,
    method: "password",
    ...OWNER,
  });
  const json = (await res.json()) as { recoveryCodes: string[]; csrf: string };
  return { res, cookie: cookieOf(res), ...json };
}
