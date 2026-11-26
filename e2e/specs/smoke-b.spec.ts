// Rauchtest B (Browser-Teil), Plan docs/plans/M3-betrieb.md. Läuft gegen eine Testinstanz mit Besitzer (flow.spec.ts legt ihn an).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "playwright/test";
import { api, axeSerious, cfg, countMedia, ensurePublic, label, login, t } from "./helpers.ts";

// Jeder Test meldet sich selbst an; ein Fehler verdeckt die übrigen nicht.
test.describe.configure({ mode: "default" });

/** Drückt Tab, bis das Element den Fokus hat (höchstens 60 Schritte); so wird nur mit der Tastatur navigiert. */
async function tabTo(page: Page, selector: string) {
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return;
  }
  throw new Error(`Per Tab nicht erreichbar: ${selector}`);
}

/** Gültiges Export-Archiv: lädt es über die API (ein Ticket, Passwort-Re-Auth). */
async function exportArchive(page: Page) {
  const a = await api(page);
  const reauth = { "x-reauth-password": encodeURIComponent(cfg().password) };
  // Es läuft immer nur ein Export; direkt nach einem anderen kann der Server noch "busy" melden: kurz erneut versuchen.
  for (let i = 0; i < 10; i++) {
    const r = await a.send("POST", "/api/export/ticket", { headers: reauth });
    if (r.status() === 200) {
      const { ticket } = (await r.json()) as { ticket: string };
      const tar = await (await a.get(`/api/export/download?ticket=${ticket}`)).body();
      expect(tar.subarray(0, 13).toString()).toBe("manifest.json");
      return tar;
    }
    // Mehr als 5 Tickets je Stunde gibt es nicht (429): der Gesamtlauf braucht 3, ein zweiter Lauf binnen der Stunde nicht.
    test.skip(
      r.status() === 429,
      "Export-Ticket-Limit (5 je Stunde) erreicht, Lauf später wiederholen",
    );
    await new Promise((ok) => setTimeout(ok, 1500));
  }
  throw new Error("Export-Ticket nicht zu bekommen (busy)");
}

test("Einstellungen komplett per Tastatur bedienen: Reiter, Farbwelt, Hell/Dunkel, Schalter", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/settings?lang=de");
  const name = page.getByLabel(label("account.fieldName"));
  await name.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("E2E Tastatur");
  // Reiter: ein Tab-Stopp, Pfeiltaste wechselt und trägt ?tab= in die Adresse ein
  await page.getByRole("tab", { name: t("settings.tabProfile") }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: t("settings.tabLook") })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page).toHaveURL(/tab=look/);
  // Farbwelt: Radiogruppe per Tab erreichen, per Pfeiltaste wechseln
  await tabTo(page, '.skins input[type="radio"]');
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('.skins input[value="warm"]')).toBeChecked();
  // Hell/Dunkel/System: Schaltflächen mit aria-pressed, Enter schaltet
  await tabTo(page, '#panel-look [data-theme-set="dark"]');
  await page.keyboard.press("Enter");
  await expect(page.locator('#panel-look [data-theme-set="dark"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  // Inhalt: Zähl-Schalter per Leertaste
  await page.getByRole("tab", { name: t("settings.tabLook") }).focus();
  await page.keyboard.press("ArrowRight");
  const stats = page.getByRole("switch", { name: t("account.statsLabel") });
  await tabTo(page, 'button[role="switch"][aria-labelledby="stats-l"]');
  const was = await stats.isChecked();
  await page.keyboard.press("Space");
  expect(await stats.isChecked()).toBe(!was);
  await page.keyboard.press("Space");
  await tabTo(page, 'form.instance-form button[type="submit"]');
  await page.keyboard.press("Enter");
  // Meldung wird als Statusbereich angesagt
  await expect(
    page.locator('[aria-live="polite"]', { hasText: t("account.instanceSaved") }),
  ).toHaveCount(1);
  await expect(page.locator("html")).toHaveAttribute("data-skin", "warm");
  await page.evaluate(() => localStorage.removeItem("theme"));
  const a = await api(page);
  await a.send("PATCH", "/api/settings/site", {
    data: { theme: "standard", title: "E2E Instanz" },
  });
});

test("Re-Auth-Dialog: öffnen, falsches Passwort, Esc, Fokus zurück", async ({ page }) => {
  await login(page);
  await page.goto("/admin/data?lang=de");
  const start = page.getByRole("button", { name: t("export.start"), exact: true });
  await start.focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator("dialog[open]");
  await expect(dialog.getByRole("heading", { name: t("export.reauthTitle") })).toBeVisible();
  const pw = dialog.getByLabel(label("reauth.password"));
  await expect(pw).toBeFocused();
  // leer abschicken (Enter, die Schaltfläche ist bis zur Eingabe aria-disabled): Pflichtfeld-Meldung, Fokus bleibt im Feld
  await pw.press("Enter");
  await expect(dialog.getByText(t("errors.required"))).toBeVisible();
  await expect(pw).toBeFocused();
  // falsches Passwort: Fehlermeldung am Feld, Fokus im Feld, Feld geleert
  await pw.fill("falsches-passwort-123");
  await dialog.getByRole("button", { name: t("reauth.confirm") }).click();
  await expect(dialog.getByText(t("reauth.wrong"))).toBeVisible();
  await expect(pw).toBeFocused();
  await expect(pw).toHaveValue("");
  expect(await axeSerious(page, "dialog[open]")).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(t("export.cancelled"))).toBeVisible();
  await expect(start).toBeFocused();
});

test("Theme-Wechsel Hell/Dunkel/System × drei Themes: kein Überlauf, kein Flackern", async ({
  page,
  browser,
}) => {
  await login(page);
  await ensurePublic(await api(page), "image", 1);
  const a = await api(page);
  const post = (
    (await (await a.get("/api/public/media")).json()) as { items: { publicId: string }[] }
  ).items[0]!.publicId;
  const pages = ["/", `/p/${post}`, "/search", "/login"];
  const sizes = [
    { width: 375, height: 800 },
    { width: 768, height: 1024 },
    { width: 1280, height: 900 },
  ];
  const problems: string[] = [];
  try {
    for (const skin of ["standard", "warm", "kontrast"]) {
      await a.send("PATCH", "/api/settings/site", { data: { theme: skin } });
      for (const mode of ["light", "dark", "system"]) {
        for (const size of sizes) {
          const ctx = await browser.newContext({
            baseURL: cfg().base,
            locale: "de-DE",
            viewport: size,
            colorScheme: "light",
          });
          const p = await ctx.newPage();
          // Protokoll der Theme-Attribute und des ersten Paints, bevor die Seite läuft
          await p.addInitScript((m) => {
            if (m !== "system") localStorage.setItem("theme", m);
            const w = window as unknown as { __log: { t: number; v: string | null }[] };
            w.__log = [];
            new MutationObserver(() =>
              w.__log.push({
                t: performance.now(),
                v: document.documentElement.getAttribute("data-theme"),
              }),
            ).observe(document, {
              subtree: true, // <html> gibt es beim Init-Skript noch nicht
              attributes: true,
              attributeFilter: ["data-theme"],
            });
          }, mode);
          for (const path of pages) {
            await p.goto(`${path}${path.includes("?") ? "&" : "?"}lang=de`);
            const r = await p.evaluate(() => ({
              over: document.documentElement.scrollWidth > innerWidth + 1,
              skin: document.documentElement.dataset.skin,
              theme: document.documentElement.dataset.theme ?? null,
              paint: performance.getEntriesByName("first-paint")[0]?.startTime ?? Infinity,
              log: (window as unknown as { __log: { t: number }[] }).__log,
            }));
            const where = `${skin}/${mode}/${size.width}px ${path}`;
            if (r.over) problems.push(`${where}: waagerechter Überlauf`);
            if (r.skin !== skin) problems.push(`${where}: data-skin=${r.skin}`);
            if (r.theme !== (mode === "system" ? null : mode))
              problems.push(`${where}: data-theme=${r.theme}`);
            if (mode !== "system" && r.log.length === 0)
              problems.push(`${where}: Messung leer (Beobachter sah das Theme-Attribut nie)`);
            // Das Skript im Kopf setzt das Attribut vor dem ersten Paint; danach darf es sich nicht mehr ändern.
            if (r.log.some((e) => e.t > r.paint))
              problems.push(`${where}: Theme-Wechsel nach dem ersten Paint (Flackern)`);
          }
          await ctx.close();
        }
      }
    }
  } finally {
    await a.send("PATCH", "/api/settings/site", { data: { theme: "standard" } });
  }
  expect(problems).toEqual([]);
});

test("Export im Browser herunterladen (Fortschritt, Abbruch)", async ({ page }) => {
  await login(page);
  await page.goto("/admin/data?lang=de");
  const start = page.getByRole("button", { name: t("export.start"), exact: true });
  await start.click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByLabel(label("reauth.password")).fill(cfg().password);
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: t("reauth.confirm") }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.tar$/);
  const path = await file.path();
  expect(readFileSync(path).subarray(0, 13).toString()).toBe("manifest.json");
  await expect(page.getByText(t("export.started"))).toBeVisible();
  // zweiter Versuch, im Re-Auth-Dialog abgebrochen
  await page.getByRole("button", { name: t("export.again") }).click();
  await expect(page.locator("dialog[open]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText(t("export.cancelled"))).toBeVisible();
});

test("Import mit Fortschritt und Fehlerliste", async ({ page }) => {
  await login(page);
  const a = await api(page);
  const count = () => countMedia(a);
  await ensurePublic(a, "image", 1);
  const tar = await exportArchive(page);
  await page.goto("/admin/data?lang=de");
  const picker = page.locator('#import input[type="file"]');

  // defekt: Fehlerliste, nichts importiert
  await picker.setInputFiles({
    name: "kaputt.tar",
    mimeType: "application/x-tar",
    buffer: Buffer.from("das ist kein tar".repeat(40)),
  });
  await expect(page.getByRole("heading", { name: t("import.reportTitle") })).toBeVisible();
  await expect(page.getByText(t("import.errorNotArchive"))).toBeVisible();
  await expect(page.getByRole("button", { name: t("import.start") })).toHaveCount(0);
  await page.getByRole("button", { name: t("import.change") }).click();

  // gültig: Prüfbericht, Start, Re-Auth, Ergebnis
  const before = await count();
  // Puffer über 50 MB nimmt Playwright nicht: das Archiv geht als Datei hinein
  const dir = mkdtempSync(join(tmpdir(), "hysocial-import-"));
  const archive = join(dir, "export.tar");
  writeFileSync(archive, tar);
  await picker.setInputFiles(archive);
  await expect(page.getByText(t("import.reportOk"))).toBeVisible();
  expect(await axeSerious(page, "#import")).toEqual([]);
  await page.getByRole("button", { name: t("import.start") }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByLabel(label("reauth.password")).fill(cfg().password);
  await dialog.getByRole("button", { name: t("reauth.confirm") }).click();
  await expect(page.getByText(t("import.doneTitle"))).toBeVisible({ timeout: 30_000 });
  await expect.poll(count, { timeout: 30_000 }).toBeGreaterThan(before);
  rmSync(dir, { recursive: true, force: true });
});

test("Statistik: Diagramme, Medienart-Filter und Tabellenalternative", async ({
  page,
  browser,
}) => {
  await login(page);
  const a = await api(page);
  await ensurePublic(a, "image", 1);
  const post = (
    (await (await a.get("/api/public/media")).json()) as { items: { publicId: string }[] }
  ).items[0]!.publicId;
  // Besucher ohne Session: ansehen (die Inhaberin zählt nicht; derselbe Besucher zählt je Beitrag einmal)
  const guest = await browser.newContext({ baseURL: cfg().base, locale: "de-DE" });
  await (await guest.newPage()).goto(`/p/${post}?lang=de`);
  await guest.close();
  await page.goto("/admin/stats?lang=de");
  const views = page.getByRole("region", { name: t("stats.viewsUnique"), exact: true });
  await expect(views).toContainText(/\d/);
  // Diagramm ist ein Bild mit Textzusammenfassung, die Tabelle trägt die Werte
  await expect(views.getByRole("img")).toHaveAttribute("aria-label", /\d/);
  await page.getByText(t("stats.tableToggle")).click();
  const table = page.getByRole("table", { name: t("stats.tableCaption") });
  await expect(table).toBeVisible();
  const col = await table.locator("tbody tr td:nth-child(2)").allTextContents();
  const sum = col.reduce((s, v) => s + Number(v.replace(/\D/g, "")), 0);
  const shown = (await views.locator(".panel-head .muted").textContent()) ?? "";
  expect(Number(shown.replace(/\D/g, ""))).toBe(sum);
  expect(sum).toBeGreaterThanOrEqual(1);
  // Medienart-Filter: ein Filter wirkt auf die Summe (Bilder haben keine Wiedergaben), abgeschaltete Arten fehlen
  const type = page.getByRole("group", { name: t("stats.typeFilter") });
  await type.getByRole("button", { name: t("mosaic.chipImages"), exact: true }).click();
  await expect(
    type.getByRole("button", { name: t("mosaic.chipImages"), exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("region", { name: t("stats.playsUnique"), exact: true }).getByRole("img"),
  ).toHaveCount(0);
  expect(await axeSerious(page, "main")).toEqual([]);
});

test("Backup „Jetzt sichern“", async ({ page }) => {
  await login(page);
  await page.goto("/admin/data?lang=de");
  const rows = () =>
    page
      .getByRole("table", { name: t("backup.listLabel") })
      .locator("tbody tr")
      .count();
  await expect(page.getByRole("heading", { name: t("backup.title") })).toBeVisible();
  const run = page.getByRole("button", { name: t("backup.runNow") });
  await expect(run).toBeVisible();
  const before = await rows();
  await run.click();
  await expect(
    page.getByText(t("backupLoc.runDoneAt", { place: t("backupLoc.placeServer") })),
  ).toBeVisible();
  // Name und Zeitstempel sind auf Sekunden genau: eine zweite Sicherung in derselben Sekunde ersetzt die erste
  await expect.poll(rows).toBeGreaterThanOrEqual(Math.max(before, 1));
});

test("Embed zählt nicht und lädt nichts von Dritten (Netzwerkprotokoll)", async ({
  page,
  browser,
}) => {
  const { base } = cfg();
  await login(page);
  const a = await api(page);
  await ensurePublic(a, "image", 1);
  const post = (
    (await (await a.get("/api/public/media")).json()) as { items: { publicId: string }[] }
  ).items[0]!.publicId;
  const ctx = await browser.newContext({ baseURL: base, locale: "de-DE" });
  const g = await ctx.newPage();
  const urls: string[] = [];
  g.on("request", (r) => urls.push(r.url()));
  await g.goto(`/embed/${post}?lang=de`);
  await g.waitForLoadState("networkidle");
  await ctx.close();
  expect(urls.filter((u) => u.includes("/api/internal/hit"))).toEqual([]);
  expect(urls.filter((u) => !u.startsWith(base))).toEqual([]);
});
