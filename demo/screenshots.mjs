// Screenshots der laufenden Demo-Instanz für README und Doku: docs/screenshots/*.png.
// Aufruf: pnpm demo:screenshots [Namensteil ...]  (ohne Argument alle, sonst nur passende Dateinamen)
// Nutzt das Playwright aus e2e/ mit dem installierten Google Chrome (kein Download). Nur lesend gegen die Demo,
// außer dem Theme-Wechsel für die Farbwelten (am Ende immer zurück auf "standard").
// Zugangsdaten werden nur aus demo/.data/credentials.txt gelesen und nie ausgegeben oder fotografiert.
// DEMO_DIR zeigt auf eine andere Demo (Wegwerf-Instanz mit eigenem .data und .run), siehe demo/run.mjs.
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { launchBrowser, login, sendJson, t } from "../e2e/lib.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DEMO = process.env.DEMO_DIR ?? join(ROOT, "demo");
const OUT = join(ROOT, "docs/screenshots");
const ONLY = process.argv.slice(2);

const ports = JSON.parse(readFileSync(join(DEMO, ".run/ports.json"), "utf8"));
const base = `http://localhost:${ports.proxy}`;
const creds = readFileSync(join(DEMO, ".data/credentials.txt"), "utf8");
const field = (re) => re.exec(creds)?.[1]?.trim() ?? "";
const email = field(/^E-Mail\s*[:=]\s*(.+)$/m);
const password = field(/^Passwort\s*[:=]\s*(.+)$/m);
if (!email || !password)
  throw new Error("Zugangsdaten in demo/.data/credentials.txt nicht lesbar.");

mkdirSync(OUT, { recursive: true });
const DESKTOP = { width: 1280, height: 800 };
const TABLET = { width: 820, height: 1180 };
const MOBILE = { width: 390, height: 844 };
const written = [];

/** Netzwerk-Ruhe, Schriften und alle Bilder geladen (Videos bis zum ersten Bild, sonst zeigt Chrome den Ladekreis). */
async function settle(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page
    .waitForFunction(
      () =>
        [...document.images].every((i) => i.complete && i.naturalWidth > 0) &&
        [...document.querySelectorAll("video")].every((v) => v.readyState >= 2),
      null,
      { timeout: 10_000 },
    )
    .catch(() => {});
  await page.waitForTimeout(300);
}

const wanted = (name) => !ONLY.length || ONLY.some((o) => name.includes(o));

async function shot(page, name, { full = false } = {}) {
  if (!wanted(name)) return;
  await settle(page);
  const file = join(OUT, `${name}.png`);
  // Ganze Seite über ein hohes Fenster statt fullPage: Seitenleiste und Leiste sind fixiert und würden sonst mittendrin stehen.
  const view = page.viewportSize();
  if (full)
    await page.setViewportSize({
      width: view.width,
      height: await page.evaluate(() => document.documentElement.scrollHeight),
    });
  await page.screenshot({ path: file });
  if (full) await page.setViewportSize(view);
  written.push([name, statSync(file).size]);
}

/** Geht auf die Seite und fotografiert; Pfade mit ?lang=de, damit die Sprache fest ist. */
async function visit(page, path, name, opts) {
  if (!wanted(name)) return;
  await page.goto(`${base}${path}${path.includes("?") ? "&" : "?"}lang=de`);
  await shot(page, name, opts);
}

const browser = await launchBrowser();
const ctxOpts = (extra = {}) => ({
  baseURL: base,
  locale: "de-DE",
  viewport: DESKTOP,
  deviceScaleFactor: 1,
  reducedMotion: "reduce",
  ...extra,
});
const phone = (extra = {}) =>
  ctxOpts({ viewport: MOBILE, isMobile: true, hasTouch: true, ...extra });

let admin;
try {
  // Anmeldung über das echte Formular, danach nur die Sitzung weitergeben.
  admin = await browser.newContext(ctxOpts());
  const loginPage = await admin.newPage();
  await visit(loginPage, "/login", "26-desktop-login");
  await login(loginPage, { base, email, password });
  const state = await admin.storageState();
  await loginPage.close();

  const getJson = async (path) => (await admin.request.get(`${base}${path}`)).json();
  const items = (await getJson("/api/media?limit=100")).items;
  const pub = (await getJson("/api/public/media?limit=100")).items;
  const notes = (await getJson("/api/public/notes")).items;
  const firstOf = (type) => pub.find((i) => i.type === type)?.publicId;
  const reel = pub.find((i) => i.title === "Wellen am Abend")?.publicId ?? firstOf("reel");
  const podcast = pub.find((i) => i.title.startsWith("Folge 1"))?.publicId ?? firstOf("podcast");
  const note = (notes.find((n) => [...n.body].length >= 190) ?? notes[0])?.publicId;
  const editId = items.find((i) => i.title === "Herbstlaub")?.id ?? items[0]?.id;
  const collection = (await getJson("/api/public/collections")).items[0]?.publicId;
  if (!reel || !podcast || !note || !collection || !editId)
    throw new Error("Demo-Inhalte unvollständig: Reel, Podcast, Gedanke oder Sammlung fehlt.");

  // ---------- Öffentlich, mobil, hell (ohne Anmeldung) ----------
  const pubMobile = await browser.newContext(phone());
  const m = await pubMobile.newPage();
  await visit(m, "/", "01-mobil-start");
  await visit(m, `/feed?start=${reel}`, "02-mobil-feed");
  await visit(m, "/videos", "03-mobil-videos");
  await visit(m, "/images", "04-mobil-bilder");
  await visit(m, `/podcast/${podcast}`, "05-mobil-podcast");
  await visit(m, "/notes", "06-mobil-gedanken");
  await visit(m, `/n/${note}`, "07-mobil-gedanke");
  await visit(m, "/more", "08-mobil-mehr");
  await visit(m, "/search?q=herbst", "09-mobil-suche");
  await visit(m, `/c/${collection}`, "10-mobil-sammlung");
  await pubMobile.close();

  // ---------- Öffentlich, Tablet und Desktop: Start und Feed ----------
  for (const [size, view, first] of [
    ["tablet", TABLET, 11],
    ["desktop", DESKTOP, 13],
  ]) {
    const ctx = await browser.newContext(ctxOpts({ viewport: view }));
    const p = await ctx.newPage();
    await visit(p, "/", `${first}-${size}-start`);
    await visit(p, `/feed?start=${reel}`, `${first + 1}-${size}-feed`);
    await ctx.close();
  }

  // ---------- Verwaltung, mobil ----------
  const admMobile = await browser.newContext(phone({ storageState: state }));
  const a = await admMobile.newPage();
  await visit(a, "/admin/media", "15-mobil-admin-medien");
  if (wanted("16-mobil-admin-neu") || wanted("17-mobil-admin-gedanke")) {
    const plus = () =>
      a
        .getByRole("navigation", { name: t("adminBar.label") })
        .getByRole("button", { name: t("adminBar.new") });
    await a.goto(`${base}/admin/media?lang=de`);
    await plus().click();
    await a.locator("dialog[open]").waitFor();
    await shot(a, "16-mobil-admin-neu");
    await a.getByRole("button", { name: t("newSheet.note") }).click();
    const text = "Heute früh Nebel über dem See. Kein Plan, kein Termin, nur Kaffee.";
    await a.locator("dialog[open]").getByRole("textbox").fill(text); // wird nie gespeichert
    await shot(a, "17-mobil-admin-gedanke");
  }
  await visit(a, "/admin/settings", "18-mobil-admin-einstellungen", { full: true });
  await admMobile.close();

  // ---------- Verwaltung, Desktop ----------
  const adm = await browser.newContext(ctxOpts({ storageState: state }));
  const d = await adm.newPage();
  await visit(d, "/admin/media", "19-desktop-admin-medien");
  // Einstellungen: nur bis vor die Wiederherstellungscodes fotografieren, die Seite zeigt sie nur nach Aktion.
  await visit(d, "/admin/settings", "20-desktop-admin-einstellungen", { full: true });
  await visit(d, "/admin", "27-desktop-admin-uebersicht", { full: true });
  await visit(d, "/admin/data", "28-desktop-admin-daten", { full: true });
  await visit(d, "/admin/share", "29-desktop-admin-teilen", { full: true });
  await adm.close();

  // ---------- Dunkelmodus, mobil ----------
  const dark = await browser.newContext(phone({ colorScheme: "dark" }));
  const k = await dark.newPage();
  await visit(k, "/", "21-mobil-dunkel-start");
  await visit(k, "/notes", "22-mobil-dunkel-gedanken");
  await dark.close();

  // ---------- Farbwelten (Theme ist eine Instanzeinstellung; zum Schluss zurück auf standard) ----------
  const setTheme = (theme) => sendJson(admin, base, "PATCH", "/api/settings/site", { theme });
  const skin = await browser.newContext(phone());
  const s = await skin.newPage();
  try {
    for (const [i, theme] of ["standard", "warm", "kontrast"].entries()) {
      if (!wanted(`${23 + i}-mobil-farbwelt-${theme}`)) continue;
      await setTheme(theme);
      await visit(s, "/", `${23 + i}-mobil-farbwelt-${theme}`);
    }
  } finally {
    await setTheme("standard");
  }
  await skin.close();
} finally {
  await browser.close();
}

const total = written.reduce((n, [, s]) => n + s, 0);
for (const [name, size] of written)
  process.stdout.write(`${name}.png  ${Math.round(size / 1024)} KB\n`);
process.stdout.write(`${written.length} Bilder, ${(total / 1048576).toFixed(1)} MB\n`);
