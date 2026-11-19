// A11y-Lauf: axe (WCAG 2.2 AA) über alle Ansichten aus routes.json × Hell/Dunkel × 375/768/1280 px.
// Aufruf: pnpm a11y (siehe docs/a11y-checklist.md). Exit 1 bei serious|critical, 2 bei fehlender Umgebung.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import process from "node:process";
import { env, jsonGetter, launchBrowser, login, resolve, sendJson } from "./lib.mjs";

const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const BLOCKING = new Set(["serious", "critical"]);
const out = (s) => process.stdout.write(`${s}\n`);

async function scan(page) {
  await page.addScriptTag({ content: AXE });
  return page.evaluate(
    (tags) => globalThis.axe.run(document, { runOnly: { type: "tag", values: tags } }),
    TAGS,
  );
}

const slim = (r) => ({
  violations: r.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    helpUrl: v.helpUrl,
    nodes: v.nodes.length,
    targets: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
  })),
  needsReview: r.incomplete.length,
});

/** Beweist, dass der Lauf Fehler findet: absichtlich defekte Seite, axe muss die drei Regeln melden. */
async function selfCheck() {
  const html = `<!doctype html><html lang="de"><title>x</title><main>
    <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
    <button></button>
    <p style="color:#bbb;background:#fff">Zu wenig Kontrast</p></main>`;
  const browser = await launchBrowser();
  const page = await browser.newPage();
  await page.setContent(html);
  const ids = new Set(slim(await scan(page)).violations.map((v) => v.id));
  await browser.close();
  const missing = ["image-alt", "button-name", "color-contrast"].filter((id) => !ids.has(id));
  out(
    missing.length
      ? `Selbstprüfung FEHLGESCHLAGEN, nicht gefunden: ${missing.join(", ")}`
      : "Selbstprüfung ok: axe findet die absichtlichen Fehler.",
  );
  process.exit(missing.length ? 1 : 0);
}

async function main() {
  const cfg = env();
  const spec = JSON.parse(readFileSync(new URL("./routes.json", import.meta.url), "utf8"));
  const browser = await launchBrowser();
  const results = [];
  const skipped = [];
  try {
    const first = await browser.newContext({ locale: "de-DE" });
    await login(await first.newPage(), cfg);
    const state = await first.storageState();
    const getJson = jsonGetter(first, cfg.base);
    // Farbwelten (standard, warm, kontrast) sind eine Instanz-Einstellung; am Ende wieder "standard".
    for (const skin of spec.themes ?? ["standard"]) {
      await sendJson(first, cfg.base, "PATCH", "/api/settings/site", { theme: skin });
      for (const scheme of spec.schemes) {
        for (const vp of spec.viewports) {
          const ctx = {
            anon: await browser.newContext({ locale: "de-DE", colorScheme: scheme, viewport: vp }),
            auth: await browser.newContext({
              locale: "de-DE",
              colorScheme: scheme,
              viewport: vp,
              storageState: state,
            }),
          };
          for (const route of spec.routes) {
            const path = await resolve(route, getJson);
            if (!path) {
              if (!skipped.some((s) => s.route === route.name))
                skipped.push({ route: route.name, why: "keine Daten auf der Instanz" });
              continue;
            }
            const page = await (route.auth ? ctx.auth : ctx.anon).newPage();
            const sep = path.includes("?") ? "&" : "?";
            const res = await page.goto(`${cfg.base}${path}${sep}lang=de`, { waitUntil: "load" });
            await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {}); // Inseln hydrieren lassen
            results.push({
              route: route.name,
              path,
              viewport: vp.name,
              skin,
              scheme,
              status: res?.status() ?? 0,
              ...slim(await scan(page)),
            });
            await page.close();
          }
          await ctx.anon.close();
          await ctx.auth.close();
        }
      }
    }
    await sendJson(first, cfg.base, "PATCH", "/api/settings/site", { theme: "standard" });
  } finally {
    await browser.close();
  }

  const all = results.flatMap((r) =>
    r.violations.map((v) => ({ ...v, where: `${r.route} ${r.viewport}px ${r.skin}/${r.scheme}` })),
  );
  const blocking = all.filter((v) => BLOCKING.has(v.impact));
  const lines = [
    `A11y-Bericht (axe ${TAGS.join(", ")})`,
    `Instanz: ${cfg.base} · ${results.length} Seitenläufe · ${all.length} Verstöße, davon ${blocking.length} serious/critical`,
    ...skipped.map((s) => `Übersprungen: ${s.route} (${s.why})`),
    "",
    ...all
      .sort((a, b) => Number(BLOCKING.has(b.impact)) - Number(BLOCKING.has(a.impact)))
      .map(
        (v) =>
          `[${v.impact}] ${v.id} @ ${v.where}: ${v.help} (${v.nodes}x) ${v.targets.join(" | ")}`,
      ),
  ];
  mkdirSync(cfg.out, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = join(cfg.out, `a11y-${stamp}`);
  writeFileSync(
    `${base}.json`,
    JSON.stringify(
      { generated: new Date().toISOString(), base: cfg.base, skipped, results },
      null,
      2,
    ),
  );
  writeFileSync(`${base}.txt`, `${lines.join("\n")}\n`);
  out(lines.slice(0, 2).join("\n"));
  out(`Bericht: ${base}.json und ${base}.txt`);
  process.exit(blocking.length ? 1 : 0);
}

if (process.argv.includes("--self-check")) await selfCheck();
else await main();
