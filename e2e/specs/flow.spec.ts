// Ausführbarer Hauptpfad gegen BASE_URL: Setup → Login → Upload → Beitrag → Sichtbarkeit → Embed → Suche → Sammlung → Export/Import.
// Braucht Instanz mit laufendem Worker. Frische Instanz: SETUP_TOKEN setzen, sonst wird das Setup übersprungen.
import { expect, test } from "playwright/test";
import { api, cfg, countMedia, foreignHost, label, login, openUpload, PNG, t } from "./helpers.ts";

test.describe.configure({ mode: "serial" });

const title = `E2E-Bild-${Date.now()}`;
let mediaId = "";
let publicId = "";

test("Setup mit Einrichtungslink (nur frische Instanz)", async ({ page }) => {
  const { base, setupToken, email, password } = cfg();
  const status = await (await page.request.get(`${base}/api/setup-status`)).json();
  test.skip(!status.benoetigtSetup, "Instanz ist bereits eingerichtet");
  test.skip(!setupToken, "SETUP_TOKEN fehlt (Link aus dem Log der frischen Instanz)");
  await page.goto(`/setup?token=${encodeURIComponent(setupToken)}&lang=de`);
  await page.getByLabel(label("setup.name")).fill("E2E Besitzer");
  await page.getByLabel(label("setup.email")).fill(email);
  await page.getByRole("button", { name: t("app.continue") }).click();
  await page.locator('input[name="method"][value="password"]').check(); // Name "Passwort" träfe auch die Passkey-Karte (Teilstring der Beschreibung)
  await page.getByLabel(label("setup.password")).fill(password);
  await page.getByLabel(label("setup.passwordConfirm")).fill(password);
  await page.getByRole("button", { name: t("setup.createAccount") }).click();
  await expect(page.getByRole("heading", { name: t("setup.recoveryTitle") })).toBeVisible();
  await page.getByLabel(t("setup.recoveryConfirm")).check();
  await page.getByRole("button", { name: t("setup.recoveryDone") }).click();
  await expect(page.getByRole("heading", { name: t("setup.successTitle") })).toBeVisible();
});

test("Login", async ({ page }) => {
  await login(page);
  await expect(page).toHaveURL(/\/admin/);
});

test("Upload eines Bildes, Verarbeitung bis fertig", async ({ page }) => {
  await login(page);
  await page.goto("/admin/media?lang=de");
  await openUpload(page);
  await page
    .getByRole("radio", { name: t("media.typeImage") })
    .first()
    .check();
  await page
    .locator("#upload-input")
    .setInputFiles({ name: `${title}.png`, mimeType: "image/png", buffer: PNG });
  await expect(page.getByText(t("upload.done"))).toBeVisible({ timeout: 30_000 });
  const a = await api(page);
  await expect
    .poll(
      async () => {
        const items = (
          (await (await a.get("/api/media")).json()) as {
            items: { id: string; publicId: string; title: string; status: string }[];
          }
        ).items;
        const m = items.find((i) => i.title === title);
        if (m?.status === "ready") ({ id: mediaId, publicId } = m);
        return m?.status;
      },
      { timeout: 90_000, message: "Worker läuft? Medium wird nicht fertig" },
    )
    .toBe("ready");
});

test("Beitrag ansehen und Sichtbarkeit in allen vier Stufen", async ({ page, browser }) => {
  await login(page);
  const a = await api(page);
  const anon = await browser.newContext({ baseURL: cfg().base, locale: "de-DE" });
  const status = async () => (await anon.request.get(`/p/${publicId}`)).status();
  const set = (body: object) => a.send("PATCH", `/api/media/${mediaId}`, { data: body });

  expect((await set({ visibility: "public" })).ok()).toBe(true);
  expect(await status()).toBe(200);
  const view = await anon.newPage();
  await view.goto(`/p/${publicId}?lang=de`);
  await expect(view.getByRole("heading", { name: title })).toBeVisible();
  expect((await set({ visibility: "unlisted" })).ok()).toBe(true);
  expect(await status()).toBe(200);
  expect((await set({ visibility: "password", password: "e2e-passwort-1" })).ok()).toBe(true);
  expect(await status()).toBe(404); // neutrale Passwortseite: Status 404, nennt nichts vom Beitrag
  expect((await anon.request.get(`/api/public/media/${publicId}`)).status()).toBe(404);
  await view.goto(`/p/${publicId}?lang=de`);
  await expect(view.getByRole("heading", { name: t("visibility.gateNeutralTitle") })).toBeVisible();
  await view.getByLabel(label("visibility.gatePassword")).fill("falsch-falsch-1");
  await view.getByRole("button", { name: t("visibility.gateSubmit") }).click();
  await expect(view.getByText(t("visibility.gateWrong"))).toBeVisible();
  await view.getByLabel(label("visibility.gatePassword")).fill("e2e-passwort-1");
  await view.getByRole("button", { name: t("visibility.gateSubmit") }).click();
  await expect(view.getByRole("heading", { name: title })).toBeVisible();
  expect((await set({ visibility: "private" })).ok()).toBe(true);
  expect(await status()).toBe(404);
  expect((await set({ visibility: "public" })).ok()).toBe(true);
  await anon.close();
});

test("Embed in fremder Seite: lädt, zählt nicht; /p und /admin sind gesperrt", async ({
  page,
  browser,
}) => {
  const { base } = cfg();
  await login(page);
  const a = await api(page);
  const views = async () =>
    (
      (await (await a.get(`/api/stats?mediaId=${mediaId}`)).json()) as {
        total: { views: number | null };
      }
    ).total.views ?? 0;
  const before = await views();
  const host = await foreignHost([`${base}/embed/${publicId}`]);
  try {
    const guest = await browser.newPage();
    await guest.goto(host.url);
    const frame = guest.frameLocator("#f0");
    await expect(frame.locator("body")).not.toContainText(t("embed.unavailableTitle"));
    await guest.waitForTimeout(1500);
    expect(await views()).toBe(before);
    await guest.close();
  } finally {
    await host.close();
  }
  for (const path of [`/p/${publicId}`, "/admin", "/login"]) {
    const h = (await page.request.get(`${base}${path}`)).headers();
    expect(h["content-security-policy"] ?? "", path).toContain("frame-ancestors 'none'");
  }
});

test("Suche findet den öffentlichen Beitrag", async ({ browser }) => {
  const anon = await browser.newPage({ baseURL: cfg().base });
  await expect
    .poll(
      async () => {
        await anon.goto(`/search?q=${encodeURIComponent(title)}&lang=de`);
        return anon.getByText(title).count();
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0);
  await anon.close();
});

test("Sammlung anlegen, Beitrag aufnehmen, öffentlich ansehen", async ({ page, browser }) => {
  await login(page);
  const a = await api(page);
  const created = await a.send("POST", "/api/collections", {
    data: { title: `E2E-Sammlung-${Date.now()}`, visibility: "public" },
  });
  expect(created.status()).toBe(201);
  const col = (await created.json()) as { id: string; publicId: string; title: string };
  expect(
    (
      await a.send("PUT", `/api/collections/${col.id}/items`, { data: { mediaIds: [mediaId] } })
    ).ok(),
  ).toBe(true);
  const anon = await browser.newPage({ baseURL: cfg().base });
  await anon.goto(`/c/${col.publicId}?lang=de`);
  await expect(anon.getByRole("heading", { name: col.title })).toBeVisible();
  await expect(anon.getByText(title)).toBeVisible();
  await anon.close();
});

test("Export/Import-Rundlauf (additiv: Beitragszahl wächst)", async ({ page }) => {
  const { base, password } = cfg();
  await login(page);
  const a = await api(page);
  const count = () => countMedia(a);
  const before = await count();
  const reauth = { "x-reauth-password": encodeURIComponent(password) };
  const ticket = await a.send("POST", "/api/export/ticket", { headers: reauth });
  expect(ticket.status()).toBe(200);
  const dl = await a.get(
    `/api/export/download?ticket=${((await ticket.json()) as { ticket: string }).ticket}`,
  );
  expect(dl.status()).toBe(200);
  const tar = await dl.body();
  expect(tar.subarray(0, 13).toString()).toBe("manifest.json");
  const imp = await a.send("POST", "/api/import", {
    headers: { ...reauth, "content-type": "application/x-tar" },
    data: tar,
  });
  expect(imp.status(), base).toBe(201);
  await expect.poll(count, { timeout: 30_000 }).toBeGreaterThan(before);
});

test("404-Seite", async ({ page }) => {
  const res = await page.goto("/gibt-es-nicht?lang=de");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: t("notFound.title") })).toBeVisible();
});
