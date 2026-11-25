// Tastaturdurchlauf: Skip-Link, Tab-Folge, sichtbarer Fokus, kein Fokus-Fang, Dialoge per Esc.
// Exit 1 bei Verstoß, 2 bei fehlender Umgebung. Zusätzlich zu axe, nicht stattdessen.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { env, jsonGetter, launchBrowser, login, resolve, t } from "./lib.mjs";

const out = (s) => process.stdout.write(`${s}\n`);
const TABBABLE =
  'a[href],button,input:not([type=radio]):not([type=hidden]),select,textarea,summary,[tabindex]:not([tabindex="-1"])';

/** Im Browser: Beschreibung des fokussierten Elements samt Sichtbarkeit von Fokus und Element. */
const describeFocus = () => {
  const e = document.activeElement;
  if (!e || e === document.body || e === document.documentElement) return { body: true };
  const r = e.getBoundingClientRect();
  const s = getComputedStyle(e);
  e.dataset.kbSeen = String(Number(e.dataset.kbSeen ?? 0) + 1);
  return {
    key:
      e.tagName +
      (e.id ? `#${e.id}` : "") +
      `:${(e.getAttribute("aria-label") || e.textContent || e.getAttribute("href") || "").trim().slice(0, 40)}`,
    seen: Number(e.dataset.kbSeen),
    media: e.tagName === "VIDEO" || e.tagName === "AUDIO", // native Steuerleiste: mehrere Tab-Stopps in einem Element
    inViewport:
      r.width > 0 &&
      r.height > 0 &&
      r.bottom > 0 &&
      r.right > 0 &&
      r.top < innerHeight &&
      r.left < innerWidth,
    ring:
      (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) ||
      // Ring an der Pille (Filter-Chips): der Knopf ist größer als die sichtbare Pille, der Ring sitzt am ::before
      [getComputedStyle(e, "::before")].some(
        (b) => b.outlineStyle !== "none" && parseFloat(b.outlineWidth) > 0,
      ) ||
      s.boxShadow !== "none" ||
      // Ring am Behälter (z. B. Tag-Eingabe mit :focus-within) zählt als Fokusindikator
      [e.parentElement, e.parentElement?.parentElement].some((p) => {
        const c = p && p.matches(":focus-within") ? getComputedStyle(p) : null;
        return c && c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0;
      }),
  };
};

/**
 * Seiten mit data-focus-first (Suche, 404) legen den Fokus beim Laden mitten ins Dokument. Mit Shift+Tab zurück zum
 * ersten Bedienelement (dem Skip-Link); liefert true, wenn der Fokus dort steht (dann entfällt der erste Tab).
 */
async function toStart(page, maxTabs = 250) {
  if (!(await page.evaluate(() => Boolean(document.querySelector("[data-focus-first]")))))
    return false;
  for (let i = 0; i < maxTabs; i++) {
    const atStart = await page.evaluate(
      (sel) => document.activeElement === document.querySelector(sel),
      TABBABLE,
    );
    if (atStart) return true;
    await page.keyboard.press("Shift+Tab");
  }
  return false;
}

async function tabRun(page, maxTabs, problems, where) {
  const keys = new Set();
  let steps = 0;
  if (await toStart(page, maxTabs)) await page.evaluate(describeFocus); // Skip-Link zählt als besucht
  for (; steps < maxTabs; steps++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(describeFocus);
    if (f.body) break; // Fokus verlässt die Seite: Zyklus vollständig
    if (f.seen > (f.media ? 12 : 1)) {
      if (f.seen > (f.media ? 13 : 2)) problems.push(`${where}: Fokus-Fang bei ${f.key}`);
      break;
    }
    keys.add(f.key);
    if (!f.inViewport) problems.push(`${where}: Fokus nicht sichtbar im Fenster: ${f.key}`);
    if (!f.ring && !f.media) problems.push(`${where}: kein Fokusindikator: ${f.key}`);
  }
  if (steps >= maxTabs) problems.push(`${where}: nach ${maxTabs} Tabs kein Ende der Tab-Folge`);
  const rest = await page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)].filter(
        (n) =>
          n.checkVisibility({ visibilityProperty: true }) && // geschlossene Menüs (visibility:hidden) zählen nicht
          !n.closest("dialog:not([open]),[inert]") &&
          !n.dataset.kbSeen &&
          !n.disabled &&
          n.getAttribute("aria-hidden") !== "true",
      ).length,
    TABBABLE,
  );
  return { stops: keys.size, unreached: rest };
}

async function skipLink(page, problems, where) {
  if (!(await toStart(page))) await page.keyboard.press("Tab");
  const link = page.getByRole("link", { name: t("app.skipToContent") });
  const box = await link.boundingBox().catch(() => null);
  const focused = await link.evaluate((n) => n === document.activeElement).catch(() => false);
  if (!focused) return problems.push(`${where}: erster Tab trifft nicht den Skip-Link`);
  if (!box || box.width < 1 || box.height < 1 || box.y + box.height <= 0)
    return problems.push(`${where}: Skip-Link bei Fokus nicht sichtbar`);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  // Ohne Bedienelemente im Hauptbereich (z. B. ungültiger Einrichtungslink) landet der Fokus zu Recht dahinter.
  const inMain = await page.evaluate(
    (sel) =>
      Boolean(document.activeElement?.closest("main,#main")) ||
      document.activeElement?.id === "main" ||
      (globalThis.location.hash === "#main" &&
        // nur sichtbare, aktive Elemente zählen (leerer Feed: gesperrte Pfeil-Knöpfe sind kein Fokusziel)
        ![...document.querySelectorAll(`main :is(${sel}), #main :is(${sel})`)].some(
          (n) => !n.disabled && n.checkVisibility({ visibilityProperty: true }),
        )),
    TABBABLE,
  );
  if (!inMain) problems.push(`${where}: Skip-Link bringt den Fokus nicht in #main`);
}

async function dialogCheck(page, trigger, problems, where) {
  const button = page.getByRole("button", { name: t(trigger), exact: true }).first();
  if (!(await button.count())) return problems.push(`${where}: Auslöser "${t(trigger)}" fehlt`);
  await button.focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator("dialog[open]");
  // Manche Dialoge öffnen erst nach einer Server-Antwort (Re-Auth beim Export).
  await dialog.waitFor({ timeout: 3000 }).catch(() => {});
  if (!(await dialog.count())) return problems.push(`${where}: Dialog öffnet nicht per Tastatur`);
  // Fokus auf der Browser-Oberfläche (activeElement = body) ist bei modalen Dialogen normal; ein Element außerhalb nicht.
  const outside = () =>
    page.evaluate(() => {
      const e = document.activeElement;
      return Boolean(e && e !== document.body && !e.closest("dialog[open]"));
    });
  const inside = () =>
    page.evaluate(() => Boolean(document.activeElement?.closest("dialog[open]")));
  if (!(await inside())) problems.push(`${where}: Fokus startet nicht im Dialog`);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    if (await outside()) return problems.push(`${where}: Fokus verlässt den Dialog (Tab ${i + 1})`);
  }
  if (!(await inside())) await page.keyboard.press("Tab"); // aus der Browser-Oberfläche zurück in den Dialog
  await page.keyboard.press("Escape");
  if (await dialog.count()) return problems.push(`${where}: Esc schließt den Dialog nicht`);
  if (!(await button.evaluate((n) => n === document.activeElement)))
    problems.push(`${where}: Fokus kehrt nach Esc nicht zum Auslöser zurück`);
}

async function main() {
  const cfg = env();
  const spec = JSON.parse(readFileSync(new URL("./routes.json", import.meta.url), "utf8"));
  const kb = spec.keyboard;
  const browser = await launchBrowser();
  const problems = [];
  const notes = [];
  try {
    const first = await browser.newContext({ locale: "de-DE" });
    await login(await first.newPage(), cfg);
    const state = await first.storageState();
    const getJson = jsonGetter(first, cfg.base);
    for (const vp of spec.viewports.filter((v) => kb.viewports.includes(v.name))) {
      const open = (auth) =>
        browser.newContext({
          locale: "de-DE",
          viewport: vp,
          ...(auth ? { storageState: state } : {}),
        });
      for (const route of spec.routes) {
        const path = await resolve(route, getJson);
        if (!path) continue;
        const where = `${route.name} ${vp.name}px`;
        const ctx = await open(route.auth);
        const page = await ctx.newPage();
        const sep = path.includes("?") ? "&" : "?";
        await page.goto(`${cfg.base}${path}${sep}lang=de`, { waitUntil: "load" });
        await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
        if (!route.noSkipLink) {
          await skipLink(page, problems, where);
          await page.goto(`${cfg.base}${path}${sep}lang=de`, { waitUntil: "load" }); // ohne #main: frischer Start für die Tab-Folge
        }
        const r = await tabRun(page, kb.maxTabs, problems, where);
        if (r.unreached)
          notes.push(
            `${where}: ${r.unreached} Elemente nicht per Tab erreicht (prüfen: Absicht oder Fokus-Fang?)`,
          );
        for (const d of kb.dialogs.filter((x) => x.route === route.name)) {
          await page.goto(`${cfg.base}${path}${sep}lang=de`, { waitUntil: "load" });
          await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
          await dialogCheck(page, d.trigger, problems, `${where} Dialog ${d.trigger}`);
        }
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
  }
  const lines = [
    `Tastaturdurchlauf: ${problems.length} Verstöße, ${notes.length} Hinweise`,
    ...problems.map((p) => `[Verstoß] ${p}`),
    ...notes.map((n) => `[Hinweis] ${n}`),
  ];
  mkdirSync(cfg.out, { recursive: true });
  const file = join(cfg.out, `keyboard-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
  writeFileSync(file, `${lines.join("\n")}\n`);
  out(lines.slice(0, 1).join("\n"));
  out(`Bericht: ${file}`);
  process.exit(problems.length ? 1 : 0);
}

await main();
