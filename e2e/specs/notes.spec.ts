// Tweets: einschalten (Einstellungen, Inhalt), schreiben (200 gegen 201 Zeichen), Liste, Einzelseite, Link-Tweet, Feeds,
// Verwaltung (Tabelle mit Modal), abschalten. Läuft gegen eine Testinstanz mit Besitzer (flow.spec.ts legt ihn an);
// räumt auf und lässt den Bereich abgeschaltet zurück.
import { expect, test, type Page } from "playwright/test";
import { allTypesOn, api, axeSerious, cfg, label, login, t } from "./helpers.ts";

test.describe.configure({ mode: "serial" });

const text200 = "a".repeat(200);
let publicId = "";

/** Schalter "Tweets" in den Einstellungen (Reiter Inhalt) setzen und speichern. */
async function setNotes(page: Page, on: boolean) {
  await page.goto("/admin/settings?tab=content&lang=de");
  const box = page.getByRole("switch", { name: t("mosaic.chipNotes"), exact: true });
  if ((await box.isChecked()) === on) return; // schon im Zielzustand: nichts zu speichern
  await box.setChecked(on);
  await page.getByRole("button", { name: t("account.instanceSave"), exact: true }).click();
  await expect(page.getByText(t("account.instanceSaved"))).toBeVisible();
}

/** Alle Tweets löschen (Ausgangslage und Aufräumen). */
async function clearNotes(page: Page) {
  const a = await api(page);
  const items = ((await (await a.get("/api/notes")).json()) as { items: { id: string }[] }).items;
  for (const n of items) await a.send("DELETE", `/api/notes/${n.id}`);
}

test("Tweets einschalten: Navigation und Verwaltung zeigen sie", async ({ page }) => {
  await login(page);
  await clearNotes(page);
  await allTypesOn(page, false);
  await setNotes(page, true);
  await page.goto("/?lang=de");
  await expect(
    page.getByRole("navigation", { name: t("shell.navLabel") }).getByRole("link", {
      name: t("shell.tabNotes"),
    }),
  ).toBeVisible();
  await page.goto("/admin/notes?lang=de");
  await expect(page.getByRole("heading", { name: t("adminNav.notes"), level: 1 })).toBeVisible();
});

test("Schreiben: 200 Zeichen gehen, 201 nicht (auch Emoji je Codepunkt)", async ({ page }) => {
  await login(page);
  await page.goto("/notes?lang=de");
  await page.getByRole("button", { name: t("composer.placeholder") }).click();
  const dialog = page.locator("dialog[open]");
  const field = dialog.getByLabel(label("composer.fieldLabel"));
  await expect(field).toBeFocused();
  const publish = dialog.getByRole("button", { name: t("composer.publish") });
  await expect(publish).toBeDisabled();
  expect(await axeSerious(page, "dialog[open]")).toEqual([]);

  await field.fill(`${text200}b`);
  await expect(dialog.getByText(t("composer.counter", { count: 201, max: 200 }))).toBeVisible();
  await expect(dialog.getByText(t("composer.tooLong", { over: 1, max: 200 }))).toBeVisible();
  await expect(publish).toBeDisabled();
  await field.fill("😀".repeat(201));
  await expect(publish).toBeDisabled();
  await field.fill("1\n2\n3\n4\n5\n6\n7");
  await expect(dialog.getByText(t("composer.tooManyLines", { max: 6 }))).toBeVisible();
  await expect(publish).toBeDisabled();

  await field.fill(text200);
  await expect(dialog.getByText(t("composer.counter", { count: 200, max: 200 }))).toBeVisible();
  await expect(publish).toBeEnabled();
  await publish.click();
  await expect(dialog).toHaveCount(0);
  // der Text steht auch im noch nicht ausgehängten Editor (Textfeld): nur die Liste zählt
  await expect(page.locator(".post-text", { hasText: text200 }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: t("composer.placeholder") })).toBeFocused();
});

test("Verwerfen-Rückfrage bei ungespeichertem Text", async ({ page }) => {
  await login(page);
  await page.goto("/notes?lang=de");
  await page.getByRole("button", { name: t("composer.placeholder") }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByLabel(label("composer.fieldLabel")).fill("Entwurf");
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("heading", { name: t("composer.discardTitle") })).toBeVisible();
  await expect(dialog.getByRole("button", { name: t("composer.discardKeep") })).toBeFocused();
  await dialog.getByRole("button", { name: t("composer.discardConfirm") }).click();
  await expect(dialog).toHaveCount(0);
});

test("Liste, Einzelseite, Link-Tweet und private Tweets für Gäste", async ({ page, browser }) => {
  const { base } = cfg();
  await login(page);
  const a = await api(page);
  const make = async (body: string, visibility: string) =>
    (await (await a.send("POST", "/api/notes", { data: { body, visibility } })).json()) as {
      publicId: string;
    };
  const mine = (await (await a.get("/api/notes")).json()) as {
    items: { publicId: string; body: string }[];
  };
  publicId = mine.items.find((n) => n.body === text200)!.publicId;
  const unlisted = await make("Nur mit Link-Tweet", "unlisted");
  const priv = await make("Privater Tweet", "private");

  const guest = await browser.newContext({ baseURL: base, locale: "de-DE" });
  const g = await guest.newPage();
  await g.goto("/notes?lang=de");
  await expect(g.getByRole("heading", { name: t("notes.title"), level: 1 })).toBeVisible();
  await expect(g.getByText(text200)).toBeVisible();
  await expect(g.getByText("Nur mit Link-Tweet")).toHaveCount(0);
  await expect(g.getByText("Privater Tweet")).toHaveCount(0);
  await expect(g.getByRole("button", { name: t("composer.placeholder") })).toHaveCount(0);
  await expect(g.locator('link[rel="alternate"][type="application/rss+xml"]')).toHaveAttribute(
    "href",
    /\/feed\/notes\.xml$/,
  );
  expect(await axeSerious(g)).toEqual([]);

  const res = await g.goto(`/n/${publicId}?lang=de`);
  expect(res?.status()).toBe(200);
  await expect(g.getByText(text200)).toBeVisible();
  expect(await g.locator('script[type="application/ld+json"]').textContent()).toContain(
    "SocialMediaPosting",
  );
  await expect(g.locator('meta[name="robots"]')).toHaveCount(0);
  expect(await axeSerious(g)).toEqual([]);

  const u = await g.goto(`/n/${unlisted.publicId}?lang=de`);
  expect(u?.status()).toBe(200);
  await expect(g.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  expect(u?.headers()["x-robots-tag"]).toContain("noindex");
  await expect(g.locator('script[type="application/ld+json"]')).toHaveCount(0);

  const p = await g.goto(`/n/${priv.publicId}?lang=de`);
  expect(p?.status()).toBe(404);
  expect((await g.goto("/n/gibtesnicht?lang=de"))?.status()).toBe(404);

  // Besitzerin sieht Link-Tweets in der Liste, mit Hinweis
  await page.goto("/notes?lang=de");
  await expect(page.getByText("Nur mit Link-Tweet")).toBeVisible();
  await expect(page.getByText(t("notes.unlistedHint"))).toBeVisible();

  // RSS und Sitemap: nur öffentliche Tweets, kein enclosure
  const rss = await (await g.request.get(`${base}/feed/notes.xml`)).text();
  expect(rss).toContain(`/n/${publicId}`);
  expect(rss).not.toContain(unlisted.publicId);
  expect(rss).not.toContain("enclosure");
  const map = await (await g.request.get(`${base}/sitemap.xml`)).text();
  expect(map).toContain(`/n/${publicId}`);
  expect(map).not.toContain(unlisted.publicId);
  await guest.close();
});

test("Verwaltung: Tabelle mit Uhrzeit, bearbeiten im Modal, Sichtbarkeit ändern, löschen mit Bestätigung", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/notes?lang=de");
  const table = page.getByRole("table", { name: t("notes.listLabel") });
  await expect(table).toBeVisible();
  await expect(table.locator("tbody time").first()).toHaveText(/\d{2}:\d{2}/); // Datum mit Uhrzeit
  expect(await axeSerious(page)).toEqual([]);
  const row = table.getByRole("row").filter({ hasText: "Nur mit Link-Tweet" });
  await row.getByRole("button", { name: t("notes.edit") }).click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog.getByRole("heading", { name: t("composer.editTitle") })).toBeVisible();
  await expect(dialog.getByLabel(label("composer.fieldLabel"))).toBeFocused();
  await dialog.getByLabel(label("composer.fieldLabel")).fill("Geändert");
  await dialog.getByRole("button", { name: t("visibility.private"), exact: true }).click();
  await dialog.getByRole("button", { name: t("composer.save") }).click();
  await expect(dialog).toHaveCount(0);
  const changed = table.getByRole("row").filter({ hasText: "Geändert" });
  await expect(changed.getByText(t("visibility.private"))).toBeVisible();

  await changed.getByRole("button", { name: t("notes.delete") }).click();
  await expect(dialog.getByRole("heading", { name: t("notes.deleteTitle") })).toBeVisible();
  await dialog.getByRole("button", { name: t("notes.deleteConfirm") }).click();
  await expect(table.getByText("Geändert")).toHaveCount(0);
  await expect(page.getByText(t("notes.deleted"))).toBeAttached();
});

test("Ausschalten: Navigation, Seiten und Feed fallen weg, Daten bleiben", async ({
  page,
  browser,
}) => {
  const { base } = cfg();
  await login(page);
  await setNotes(page, false);
  const guest = await browser.newContext({ baseURL: base, locale: "de-DE" });
  const g = await guest.newPage();
  const list = await g.goto("/notes?lang=de");
  expect(list?.status()).toBe(404);
  await expect(
    g.getByRole("heading", { name: t("types.offTitle", { type: t("mosaic.chipNotes") }) }),
  ).toBeVisible();
  expect((await g.goto(`/n/${publicId}?lang=de`))?.status()).toBe(404);
  expect((await g.request.get(`${base}/feed/notes.xml`)).status()).toBe(404);
  expect(await (await g.request.get(`${base}/sitemap.xml`)).text()).not.toContain("/n/");
  await g.goto("/?lang=de");
  await expect(
    g.getByRole("navigation", { name: t("shell.navLabel") }).getByRole("link", {
      name: t("shell.tabNotes"),
    }),
  ).toHaveCount(0);
  await guest.close();
  // Daten bleiben: nach dem erneuten Einschalten sind die Tweets noch da; danach aufräumen
  const a = await api(page);
  await a.send("PATCH", "/api/settings/site", { data: { notesEnabled: true } });
  const left = (await (await a.get("/api/notes")).json()) as { items: unknown[] };
  expect(left.items.length).toBeGreaterThan(0);
  await clearNotes(page);
  await a.send("PATCH", "/api/settings/site", { data: { notesEnabled: false } });
});
