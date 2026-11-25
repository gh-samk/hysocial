// Screenshots der laufenden Demo-Instanz für README und Doku: docs/screenshots/*.png.
// Aufruf: pnpm demo:screenshots [Namensteil ...]  (ohne Argument alle, sonst nur passende Dateinamen)
// Nutzt das Playwright aus e2e/ mit dem installierten Google Chrome (kein Download). Nur lesend gegen die Demo,
// außer dem Theme-Wechsel für die Farbwelten (am Ende immer zurück auf "standard").
// Zugangsdaten werden nur aus demo/.data/credentials.txt gelesen und nie ausgegeben oder fotografiert.
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { launchBrowser, login, sendJson, t } from "../e2e/lib.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "docs/screenshots");
const ONLY = process.argv.slice(2);

const ports = JSON.parse(readFileSync(join(ROOT, "demo/.run/ports.json"), "utf8"));
const base = `http://localhost:${ports.proxy}`;
const creds = readFileSync(join(ROOT, "demo/.data/credentials.txt"), "utf8");
const field = (re) => re.exec(creds)?.[1]?.trim() ?? "";
const email = field(/^E-Mail\s*[:=]\s*(.+)$/m);
const password = field(/^Passwort\s*[:=]\s*(.+)$/m);
if (!email || !password)
  throw new Error("Zugangsdaten in demo/.data/credentials.txt nicht lesbar.");

mkdirSync(OUT, { recursive: true });
const DESKTOP = { width: 1280, height: 800 };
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

async function shot(page, name, { full = false } = {}) {
  if (ONLY.length && !ONLY.some((o) => name.includes(o))) return;
  await settle(page);
  const file = join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: full });
  written.push([name, statSync(file).size]);
}

/** Geht auf die Seite und fotografiert; Pfade mit ?lang=de, damit die Sprache fest ist. */
async function visit(page, path, name, opts) {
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

let admin;
try {
  // Anmeldung über das echte Formular, danach nur die Sitzung weitergeben.
  admin = await browser.newContext(ctxOpts());
  const loginPage = await admin.newPage();
  await visit(loginPage, "/login", "17-login");
  await login(loginPage, { base, email, password });
  const state = await admin.storageState();
  await loginPage.close();

  const getJson = async (path) => (await admin.request.get(`${base}${path}`)).json();
  const items = (await getJson("/api/media?limit=100")).items;
  const pub = (await getJson("/api/public/media?limit=100")).items;
  const firstOf = (type) => pub.find((i) => i.type === type)?.publicId;
  const img = pub.find((i) => i.title === "Herbstlaub")?.publicId ?? firstOf("image");
  const video = firstOf("video");
  const podcast = pub.find((i) => i.title.startsWith("Folge 1"))?.publicId ?? firstOf("podcast");
  const protectedPost = items.find((i) => i.visibility === "password")?.publicId;
  const editId = items.find((i) => i.title === "Herbstlaub")?.id ?? items[0].id;
  const colls = (await getJson("/api/collections")).items ?? [];
  const mixed = pub.length && (await getJson("/api/public/collections")).items[0].publicId;
  const mixedAdmin = colls.find((c) => c.title === "Ruhige Momente")?.id ?? colls[0]?.id;
  if (!img || !video || !podcast || !protectedPost || !mixed || !mixedAdmin || !editId)
    throw new Error(
      "Demo-Inhalte unvollständig: Beitrag, Video, Podcast, Passwort, Sammlung fehlt.",
    );

  // ---------- Öffentlich, Desktop, hell ----------
  const pubCtx = await browser.newContext(ctxOpts());
  const p = await pubCtx.newPage();
  await visit(p, "/", "01-start");
  await visit(p, "/images", "02-bilder");
  await visit(p, "/reels", "03-reels");
  if (!ONLY.length || ONLY.some((o) => "04-reel-vollbild".includes(o))) {
    await p.getByRole("button", { name: t("reel.open") }).click();
    await p.locator("dialog.reel-dialog video").first().waitFor({ state: "visible" });
    await shot(p, "04-reel-vollbild");
  }
  await visit(p, "/videos", "05-videos");
  await visit(p, "/podcasts", "06-podcasts");
  await visit(p, `/p/${img}`, "07-beitrag-bild");
  await visit(p, `/p/${video}`, "08-beitrag-video");
  await visit(p, `/p/${podcast}`, "09-beitrag-podcast");
  if (!ONLY.length || ONLY.some((o) => "10-teilen-dialog".includes(o))) {
    await p.goto(`${base}/p/${img}?lang=de`);
    await p
      .getByRole("button", { name: t("share.open"), exact: true })
      .first()
      .click();
    await p.locator("dialog[open]").waitFor();
    await shot(p, "10-teilen-dialog");
  }
  await visit(p, "/c", "11-sammlungen");
  await visit(p, `/c/${mixed}`, "12-sammlung");
  await visit(p, "/search?q=herbst", "13-suche");
  await visit(p, "/tag/natur", "14-tag");
  await visit(p, `/p/${protectedPost}`, "15-passwort");
  const emb = await pubCtx.newPage();
  await emb.setViewportSize({ width: 720, height: 420 }); // Einbettung: Größe eines iframes, nicht einer Seite
  await visit(emb, `/embed/${video}`, "16-embed");
  await visit(p, "/gibt-es-nicht", "25-404");
  await pubCtx.close();

  // ---------- Verwaltung, Desktop, hell ----------
  const adm = await browser.newContext(ctxOpts({ storageState: state }));
  const a = await adm.newPage();
  await visit(a, "/admin", "18-admin-uebersicht", { full: true });
  await visit(a, "/admin/media", "19-admin-medien", { full: true });
  await visit(a, `/admin/media/${editId}`, "20-admin-beitrag", { full: true });
  await visit(a, "/admin/collections", "21-admin-sammlungen");
  await visit(a, `/admin/collections/${mixedAdmin}`, "22-admin-sammlung-bearbeiten", {
    full: true,
  });
  await visit(a, "/admin/share", "23-admin-teilen", { full: true });
  await visit(a, "/admin/data", "24-admin-daten", { full: true });
  // Einstellungen: nur bis vor die Wiederherstellungscodes fotografieren, die Seite zeigt sie nur nach Aktion.
  await visit(a, "/admin/settings", "26-admin-einstellungen", { full: true });
  await adm.close();

  // ---------- Dunkelmodus ----------
  const dark = await browser.newContext(ctxOpts({ storageState: state, colorScheme: "dark" }));
  const d = await dark.newPage();
  await visit(d, "/", "27-dunkel-start");
  await visit(d, `/p/${video}`, "28-dunkel-beitrag");
  await visit(d, "/admin", "29-dunkel-admin");
  await dark.close();

  // ---------- Farbwelten (Theme ist eine Instanzeinstellung; zum Schluss zurück auf standard) ----------
  const setTheme = (theme) => sendJson(admin, base, "PATCH", "/api/settings/site", { theme });
  const skin = await browser.newContext(ctxOpts());
  const s = await skin.newPage();
  try {
    for (const [i, theme] of ["standard", "warm", "kontrast"].entries()) {
      await setTheme(theme);
      await visit(s, "/", `${30 + i}-farbwelt-${theme}`);
    }
  } finally {
    await setTheme("standard");
  }
  await skin.close();

  // ---------- Mobil ----------
  const mob = await browser.newContext(
    ctxOpts({ storageState: state, viewport: MOBILE, isMobile: true, hasTouch: true }),
  );
  const m = await mob.newPage();
  await visit(m, "/", "33-mobil-start");
  await visit(m, `/p/${img}`, "34-mobil-beitrag");
  await m.goto(`${base}/admin?lang=de`);
  await m.getByRole("button", { name: t("admin.menu") }).click();
  await m.locator("#drawer").waitFor({ state: "visible" });
  await shot(m, "35-mobil-admin-menue");
  await mob.close();
} finally {
  await browser.close();
}

const total = written.reduce((n, [, s]) => n + s, 0);
for (const [name, size] of written)
  process.stdout.write(`${name}.png  ${Math.round(size / 1024)} KB\n`);
process.stdout.write(`${written.length} Bilder, ${(total / 1048576).toFixed(1)} MB\n`);
