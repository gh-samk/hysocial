import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { chromium } from "playwright";

const de = JSON.parse(
  readFileSync(new URL("../packages/i18n/src/de.json", import.meta.url), "utf8"),
);
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Text aus dem deutschen Katalog ("login.submit"); so brechen die Prüfungen nicht an Textänderungen. */
export const t = (key, params = {}) =>
  String(key.split(".").reduce((o, k) => o?.[k], de) ?? key).replace(/\{(\w+)\}/g, (m, k) =>
    k in params ? String(params[k]) : m,
  );

/** Label-Muster: Pflichtfelder hängen " (Pflichtfeld)" an den zugänglichen Namen; so trifft "Passwort" nicht "Passwort wiederholen". */
export const label = (key) =>
  new RegExp(`^${t(key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?: \\(.*\\))?$`);

/** Browserkanal: E2E_CHANNEL=chrome (Standard, installiertes Google Chrome), msedge oder chromium (gebündelt, `pnpm e2e:install`). */
export const channel = process.env.E2E_CHANNEL || "chrome";

/** Startet den Browser des gewählten Kanals; fehlt er, klare Meldung statt Download (Exit 2). */
export async function launchBrowser() {
  try {
    return await chromium.launch(channel === "chromium" ? {} : { channel });
  } catch (e) {
    process.stderr.write(
      `Browser "${channel}" nicht startbar (${String(e.message).split("\n")[0]}).\nInstalliere Google Chrome oder nutze das gebündelte Chromium: pnpm e2e:install, danach E2E_CHANNEL=chromium. Es wird nichts automatisch geladen.\n`,
    );
    process.exit(2);
  }
}

/** Umgebung lesen. Ohne BASE_URL oder Zugangsdaten: klare Meldung, Exit 2. Nur localhost, außer ALLOW_REMOTE=1. */
export function env({ credentials = true } = {}) {
  const miss = ["BASE_URL", ...(credentials ? ["ADMIN_EMAIL", "ADMIN_PASSWORD"] : [])].filter(
    (k) => !process.env[k],
  );
  if (miss.length) {
    process.stderr.write(
      `Abbruch: ${miss.join(", ")} fehlt. Beispiel:\n  BASE_URL=http://localhost:4321 ADMIN_EMAIL=… ADMIN_PASSWORD=… pnpm a11y\n` +
        "Die Zugangsdaten gehören einer Testinstanz und stehen nie im Repo.\n",
    );
    process.exit(2);
  }
  const base = new URL(process.env.BASE_URL);
  if (!LOCAL.has(base.hostname) && process.env.ALLOW_REMOTE !== "1") {
    process.stderr.write(
      `Abbruch: BASE_URL zeigt auf ${base.hostname}. Geprüft wird nur gegen localhost-Testinstanzen (ALLOW_REMOTE=1 hebt das für eigene Testsysteme auf).\n`,
    );
    process.exit(2);
  }
  return {
    base: base.origin,
    email: process.env.ADMIN_EMAIL ?? "",
    password: process.env.ADMIN_PASSWORD ?? "",
    // Berichte liegen bewusst außerhalb des Repos (nie im Git-Tracking); A11Y_OUT überschreibt.
    out: process.env.A11Y_OUT ?? join(tmpdir(), "hysocial-a11y"),
  };
}

/** Anmelden über das Formular (kein Umweg an der CSRF-Prüfung vorbei). */
export async function login(page, { base, email, password }) {
  await page.goto(`${base}/login?lang=de`);
  await page.getByLabel(label("login.email")).fill(email);
  await page.getByLabel(label("login.password")).fill(password);
  await page.getByRole("button", { name: t("login.submit"), exact: true }).click();
  await page.waitForURL("**/admin**", { timeout: 15_000 }).catch(() => {
    throw new Error(
      "Anmeldung fehlgeschlagen: Test-Zugangsdaten prüfen (nur die Fehlermeldung, nie das Passwort, wird gezeigt).",
    );
  });
}

/** Platzhalter {post}, {postReel}, {postVideo}, {postPodcast}, {collection}, {note}, {adminMedia}, {adminVideo} aus der API; null, wenn die Instanz dafür nichts hat. */
const SOURCES = {
  post: ["/api/public/media", "publicId"],
  postReel: ["/api/public/media?type=reel", "publicId"],
  postVideo: ["/api/public/media?type=video", "publicId"],
  postPodcast: ["/api/public/media?type=podcast", "publicId"],
  collection: ["/api/public/collections", "publicId"],
  note: ["/api/public/notes", "publicId"],
  adminMedia: ["/api/media", "id"],
  adminVideo: ["/api/media?type=video&status=ready", "id"],
};
export async function resolve(route, getJson) {
  let path = route.path;
  for (const [key, [api, field]] of Object.entries(SOURCES)) {
    if (!path.includes(`{${key}}`)) continue;
    const v = (await getJson(api))?.items?.[0]?.[field];
    if (!v) return null;
    path = path.replace(`{${key}}`, v);
  }
  return path;
}

/** JSON-Abruf mit der Session des Kontexts; Ergebnisse je Pfad gemerkt. */
export function jsonGetter(context, base) {
  const memo = new Map();
  return async (path) => {
    if (!memo.has(path)) {
      const r = await context.request.get(`${base}${path}`);
      memo.set(path, r.ok() ? await r.json() : null);
    }
    return memo.get(path);
  };
}

/** Zustandsändernder API-Aufruf mit Session, CSRF und Origin (wie der Browser); wirft bei Fehlstatus. */
export async function sendJson(context, base, method, path, data, headers = {}) {
  const me = await (await context.request.get(`${base}/api/auth/me`)).json();
  const r = await context.request.fetch(`${base}${path}`, {
    method,
    data,
    headers: { origin: base, "x-csrf-token": me.csrf, ...headers },
  });
  if (!r.ok()) throw new Error(`${method} ${path} → ${r.status()}`);
  return r.json().catch(() => null);
}
