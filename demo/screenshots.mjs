// Screenshots der laufenden Demo-Instanz für README und Doku: docs/screenshots/*.png.
// Aufruf: pnpm demo:screenshots [Namensteil ...]  (ohne Argument alle, sonst nur passende Dateinamen)
// Nutzt das Playwright aus e2e/ mit dem installierten Google Chrome (kein Download). Nur lesend gegen die Demo,
// außer dem Theme-Wechsel für die Farbwelten (am Ende immer zurück auf "standard").
// Das Bild des KI-Zugangs (Datei "ki") ändert die Instanz: es schaltet den Zugang kurz ein, legt einen Schlüssel an und
// widerruft ihn danach. Deshalb läuft es nur gegen eine Wegwerf-Instanz (DEMO_DIR gesetzt) oder auf ausdrücklichen Namen.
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
  // Sheets und Übergänge fertig, sonst zeigt das Bild halb eingeblendete Flächen
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => 0))),
  );
  await page.waitForTimeout(300);
}

const wanted = (name) => !ONLY.length || ONLY.some((o) => name.includes(o));

async function shot(page, name, { full = false } = {}) {
  if (!wanted(name)) return;
  await settle(page);
  const file = join(OUT, `${name}.png`);
  // Ganze Seite über ein hohes Fenster statt fullPage: Navigation und Leisten sind fixiert und würden sonst mittendrin stehen.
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
  admin = await browser.newContext(phone());
  const loginPage = await admin.newPage();
  await visit(loginPage, "/login", "14-mobil-anmeldung");
  await login(loginPage, { base, email, password });
  const state = await admin.storageState();
  await loginPage.close();

  const getJson = async (path) => (await admin.request.get(`${base}${path}`)).json();
  const items = (await getJson("/api/media?limit=100")).items;
  const pub = (await getJson("/api/public/media?limit=100")).items;
  const notes = (await getJson("/api/public/notes")).items;
  const firstOf = (type) => pub.find((i) => i.type === type)?.publicId;
  const reel = pub.find((i) => i.title === "Wellen am Abend")?.publicId ?? firstOf("reel");
  const video = pub.find((i) => i.title === "Waldweg im Herbst")?.publicId ?? firstOf("video");
  const image = pub.find((i) => i.title === "Herbstlaub")?.publicId ?? firstOf("image");
  const podcast = pub.find((i) => i.title.startsWith("Folge 1"))?.publicId ?? firstOf("podcast");
  const note = (notes.find((n) => [...n.body].length >= 190) ?? notes[0])?.publicId;
  const editVideo = items.find((i) => i.title === "Waldweg im Herbst")?.id;
  const collection = (await getJson("/api/public/collections")).items[0]?.publicId;
  if (!reel || !video || !image || !podcast || !note || !collection || !editVideo)
    throw new Error(
      "Demo-Inhalte unvollständig: Reel, Video, Bild, Podcast, Tweet oder Sammlung fehlt.",
    );

  // ---------- Öffentlich, mobil, hell (ohne Anmeldung) ----------
  const pubMobile = await browser.newContext(phone());
  const m = await pubMobile.newPage();
  await visit(m, "/", "01-mobil-start");
  await visit(m, `/reels?start=${reel}`, "02-mobil-feed-reel");
  await visit(m, "/videos", "03-mobil-feed-video");
  await visit(m, "/images", "04-mobil-feed-bild");
  await visit(m, `/podcast/${podcast}`, "05-mobil-podcast");
  await visit(m, "/notes", "06-mobil-tweets");
  await visit(m, `/n/${note}`, "07-mobil-tweet");
  await visit(m, `/c/${collection}`, "08-mobil-sammlung");
  await visit(m, "/search?q=herbst", "09-mobil-suche");
  await visit(m, "/more", "10-mobil-mehr");
  // Teilen-Sheet und Einbetten-Dialog an einem Bild, Tempo-Sheet an einem Video
  if (wanted("11-mobil-teilen") || wanted("12-mobil-einbetten")) {
    await m.goto(`${base}/p/${image}?lang=de`);
    await m.getByRole("button", { name: t("stream.share") }).click();
    await m.locator("dialog[open]").waitFor();
    await shot(m, "11-mobil-teilen");
    await m
      .locator("dialog[open]")
      .getByRole("button", { name: t("embed.button") })
      .click();
    await shot(m, "12-mobil-einbetten");
  }
  if (wanted("13-mobil-tempo")) {
    await m.goto(`${base}/p/${video}?lang=de`);
    await m.getByRole("button", { name: /Geschwindigkeit/ }).click();
    await m.locator("dialog[open]").waitFor();
    await m.keyboard.press("ArrowRight");
    await m.keyboard.press("ArrowRight");
    await shot(m, "13-mobil-tempo");
  }
  await pubMobile.close();

  // ---------- Öffentlich, Tablet und Desktop ----------
  for (const [size, view, first] of [
    ["tablet", TABLET, 15],
    ["desktop", DESKTOP, 16],
  ]) {
    const ctx = await browser.newContext(ctxOpts({ viewport: view }));
    const p = await ctx.newPage();
    await visit(p, "/", `${first}-${size}-start`);
    if (size === "desktop") {
      await visit(p, `/videos?start=${video}`, "17-desktop-feed-video");
      await visit(p, "/login", "18-desktop-anmeldung");
    }
    await ctx.close();
  }

  // ---------- Dunkelmodus, mobil ----------
  const dark = await browser.newContext(phone({ colorScheme: "dark" }));
  const k = await dark.newPage();
  await visit(k, "/", "19-mobil-dunkel-start");
  await visit(k, "/notes", "20-mobil-dunkel-tweets");
  await visit(k, `/reels?start=${reel}`, "21-mobil-dunkel-feed-reel");
  await dark.close();

  // ---------- Farbwelten (Theme ist eine Instanzeinstellung; zum Schluss zurück auf standard) ----------
  const setTheme = (theme) => sendJson(admin, base, "PATCH", "/api/settings/site", { theme });
  const skin = await browser.newContext(phone());
  const s = await skin.newPage();
  try {
    for (const [i, theme] of ["warm", "kontrast"].entries()) {
      if (!wanted(`${22 + i}-mobil-farbwelt-${theme}`)) continue;
      await setTheme(theme);
      await visit(s, "/", `${22 + i}-mobil-farbwelt-${theme}`);
    }
  } finally {
    await setTheme("standard");
  }
  await skin.close();

  // ---------- Verwaltung, mobil ----------
  const admMobile = await browser.newContext(phone({ storageState: state }));
  const a = await admMobile.newPage();
  await visit(a, "/admin", "24-mobil-admin-uebersicht", { full: true });
  await visit(a, "/admin/media", "25-mobil-admin-beitraege");
  if (wanted("26-mobil-admin-neu")) {
    await a.goto(`${base}/admin?lang=de`); // mobil sitzt "Neu erstellen" in der Verwaltungsleiste
    await a
      .getByRole("button", { name: t("adminBar.new") })
      .first()
      .click();
    await a.locator("dialog[open]").waitFor();
    await shot(a, "26-mobil-admin-neu");
  }
  await visit(a, `/admin/media/${editVideo}`, "27-mobil-admin-beitrag-titelbild", { full: true });
  if (wanted("28-mobil-admin-tweet")) {
    await a.goto(`${base}/admin/notes?lang=de`);
    await a
      .getByRole("button", { name: t("composer.title") })
      .first()
      .click();
    await a.locator("dialog[open]").waitFor();
    // wird nie gespeichert
    await a
      .locator("dialog[open]")
      .getByRole("textbox")
      .fill("Heute früh Nebel über dem See. Kein Plan, kein Termin, nur Kaffee.");
    await shot(a, "28-mobil-admin-tweet");
  }
  await visit(a, "/admin/profile", "29-mobil-admin-profil", {
    full: true,
  });
  await admMobile.close();

  // ---------- Verwaltung, Desktop ----------
  const adm = await browser.newContext(ctxOpts({ storageState: state }));
  const d = await adm.newPage();
  await visit(d, "/admin", "30-desktop-admin-uebersicht", { full: true });
  await visit(d, "/admin/media", "31-desktop-admin-beitraege");
  await visit(d, `/admin/media/${editVideo}`, "32-desktop-admin-beitrag-titelbild", { full: true });
  await visit(d, "/admin/notes", "33-desktop-admin-tweets");
  await visit(d, "/admin/stats", "34-desktop-admin-statistik", { full: true });
  if (wanted("35-desktop-admin-daten")) {
    await d.goto(`${base}/admin/data?lang=de`);
    // Sicherungsziel mit S3-Feldern; es wird nichts eingegeben außer einer Beispieladresse und nichts gespeichert.
    await d.getByRole("button", { name: t("backupLoc.s3"), exact: true }).click();
    await d.getByLabel(/^Endpunkt/).fill("https://s3.example.com");
    await shot(d, "35-desktop-admin-daten", { full: true });
  }
  await visit(d, "/admin/profile", "36-desktop-admin-profil");
  await visit(d, "/admin/settings?tab=look", "37-desktop-admin-einstellungen-darstellung");
  await visit(d, "/admin/settings?tab=content", "38-desktop-admin-einstellungen-inhalt");
  await visit(d, "/admin/share", "40-desktop-admin-teilen", { full: true });
  await visit(d, "/admin/podcast", "41-desktop-admin-podcast", { full: true });

  // KI-Zugang: nur auf einer Wegwerf-Instanz oder auf ausdrücklichen Namen (ändert vorübergehend die Instanz, s. o.).
  if (wanted("39-desktop-admin-einstellungen-ki") && (process.env.DEMO_DIR || ONLY.length)) {
    const mcp = (token, id, method, params) =>
      fetch(`${base}/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      });
    let tokenId = "";
    try {
      await sendJson(admin, base, "PATCH", "/api/settings/ai", { enabled: true });
      const key = await sendJson(
        admin,
        base,
        "POST",
        "/api/settings/ai/tokens",
        { name: "Claude Desktop", scope: "draft", expiresInDays: 90 },
        { "x-reauth-password": encodeURIComponent(password) },
      );
      tokenId = key.id;
      // zwei lesende Aufrufe füllen das Aktivitätsprotokoll (ändern nichts)
      await mcp(key.token, 1, "tools/call", { name: "get_profile", arguments: {} });
      await mcp(key.token, 2, "tools/call", { name: "list_media", arguments: {} });
      await visit(d, "/admin/settings?tab=ai", "39-desktop-admin-einstellungen-ki", { full: true });
    } finally {
      if (tokenId) await sendJson(admin, base, "DELETE", `/api/settings/ai/tokens/${tokenId}`);
      await sendJson(admin, base, "PATCH", "/api/settings/ai", { enabled: false });
    }
  }
  await adm.close();
} finally {
  await browser.close();
}

const total = written.reduce((n, [, s]) => n + s, 0);
for (const [name, size] of written)
  process.stdout.write(`${name}.png  ${Math.round(size / 1024)} KB\n`);
process.stdout.write(`${written.length} Bilder, ${(total / 1048576).toFixed(1)} MB\n`);
