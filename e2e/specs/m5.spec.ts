// Überarbeitete Gestaltung und neue Funktionen (m5): Profil, Inhaltsarten, Titelbild, KI-Zugang (MCP), Sicherungsziel S3.
// Läuft gegen eine Testinstanz mit Besitzerin (flow.spec.ts legt sie an) und stellt die Einstellungen am Ende zurück.
import { expect, test, type Page } from "playwright/test";
import {
  allTypesOn,
  api,
  axeSerious,
  cfg,
  fixture,
  label,
  login,
  patchSite,
  PNG,
  solidPng,
  t,
  uploadMedia,
} from "./helpers.ts";

test.describe.configure({ mode: "default" });

/** Speichern der Einstellungen (ein Formular für alle Reiter) und auf die Bestätigung warten. */
async function save(page: Page) {
  await page.getByRole("button", { name: t("account.instanceSave"), exact: true }).click();
  await expect(page.getByText(t("account.instanceSaved"))).toBeVisible();
}

test("Profil: Kurztext, zwei Links und Profilbild erscheinen im Kopf der Seite", async ({
  page,
  browser,
}) => {
  const { base } = cfg();
  await login(page);
  await allTypesOn(page);
  await patchSite(page, { bio: "", links: [] });
  await page.goto("/admin/settings?lang=de");
  await page.getByLabel(label("profile.bio")).fill("Mein Content ohne Likes und Algorithmus.");
  await expect(page.getByText(t("profile.bioCount", { n: 40, max: 300 }))).toBeVisible();
  await page.getByRole("button", { name: t("profile.linkAdd") }).click();
  await page
    .getByLabel(t("profile.linkUrl", { n: 1 }), { exact: true })
    .fill("https://example.org");
  await page.getByLabel(t("profile.linkLabel", { n: 1 }), { exact: true }).fill("Webseite");
  await page.getByRole("button", { name: t("profile.linkAdd") }).click();
  await page
    .getByLabel(t("profile.linkUrl", { n: 2 }), { exact: true })
    .fill("mailto:hallo@example.org");
  // Ungültige Adresse: Fehler am Feld, nichts wird gespeichert
  await page
    .getByLabel(t("profile.linkUrl", { n: 2 }), { exact: true })
    .fill("javascript:alert(1)");
  await page.getByRole("button", { name: t("account.instanceSave"), exact: true }).click();
  await expect(page.getByText(t("profile.linkInvalid"))).toBeVisible();
  await expect(page.getByText(t("account.instanceSaved"))).toHaveCount(0);
  await page
    .getByLabel(t("profile.linkUrl", { n: 2 }), { exact: true })
    .fill("mailto:hallo@example.org");
  await save(page);

  // Profilbild: sofort gespeichert, rund und im Kopf sichtbar
  await page.locator("#avatar-file").setInputFiles({
    name: "avatar.png",
    mimeType: "image/png",
    buffer: solidPng(200, 200),
  });
  await expect(page.getByText(t("profile.avatarSaved"))).toBeVisible();

  const guest = await browser.newContext({ baseURL: base, locale: "de-DE" });
  const g = await guest.newPage();
  await g.goto("/?lang=de");
  const head = g.locator("main");
  await expect(head.getByText("Mein Content ohne Likes und Algorithmus.")).toBeVisible();
  await expect(head.getByRole("link", { name: "Webseite" })).toHaveAttribute(
    "href",
    "https://example.org/", // die API normalisiert die Adresse
  );
  await expect(head.getByRole("link", { name: /hallo@example\.org/ })).toHaveAttribute(
    "href",
    "mailto:hallo@example.org",
  );
  await expect(head.locator("img.avatar").first()).toBeVisible();
  expect((await guest.request.get(`${base}/api/public/avatar`)).status()).toBe(200);
  expect(await axeSerious(g)).toEqual([]);

  // Entfernen: das Bild ist weg, Bio und Links bleiben bis zum Löschen
  await page.reload();
  await page.getByRole("button", { name: t("profile.avatarRemove") }).click();
  await expect(page.getByText(t("profile.avatarRemoved"))).toBeVisible();
  expect((await guest.request.get(`${base}/api/public/avatar`)).status()).toBe(404);
  await guest.close();
  await patchSite(page, { bio: "", links: [] });
});

test("Inhaltsarten: Podcasts abschalten, Navigation und Routen reagieren, letzter Schalter gesperrt", async ({
  page,
  browser,
}) => {
  const { base } = cfg();
  await login(page);
  await allTypesOn(page);
  const guest = await browser.newContext({ baseURL: base, locale: "de-DE" });
  const g = await guest.newPage();
  const nav = g.getByRole("navigation", { name: t("shell.navLabel") });
  try {
    // Tweets aus: Navigationspunkt und Route fallen weg
    await patchSite(page, { notesEnabled: false });
    await g.goto("/?lang=de");
    await expect(nav.getByRole("link", { name: t("shell.tabNotes"), exact: true })).toHaveCount(0);
    expect((await g.goto("/notes?lang=de"))?.status()).toBe(404);
    await patchSite(page, { notesEnabled: true });
    await g.goto("/?lang=de");
    await expect(nav.getByRole("link", { name: t("shell.tabNotes"), exact: true })).toBeVisible();

    // Podcasts über die Oberfläche abschalten
    await page.goto("/admin/settings?tab=content&lang=de");
    await page.getByRole("switch", { name: t("mosaic.chipPodcasts"), exact: true }).click();
    await save(page);
    await g.goto("/?lang=de");
    const filter = g.getByRole("group", { name: t("mosaic.filterLabel") });
    await expect(filter.getByRole("button", { name: t("mosaic.chipPodcasts") })).toHaveCount(0);
    await expect(
      g.getByRole("region", { name: t("mosaic.chipPodcasts"), exact: true }),
    ).toHaveCount(0);
    await expect(filter.getByRole("button", { name: t("mosaic.chipImages") })).toBeVisible();
    const off = await g.goto("/podcast?lang=de");
    expect(off?.status()).toBe(404);
    await expect(
      g.getByRole("heading", { name: t("types.offTitle", { type: t("mosaic.chipPodcasts") }) }),
    ).toBeVisible();
    await g.goto("/more?lang=de");
    await expect(g.getByRole("link", { name: t("mosaic.chipPodcasts"), exact: true })).toHaveCount(
      0,
    );
    // Die Inhaberin sieht auf Start einen Hinweis mit Link zu den Einstellungen
    await page.goto("/?lang=de");
    await expect(page.getByRole("link", { name: t("types.ownerLink") })).toBeVisible();

    // Der letzte eingeschaltete Schalter ist gesperrt und nennt den Grund; die API lehnt "alles aus" ab
    await patchSite(page, {
      imagesEnabled: false,
      reelsEnabled: false,
      videosEnabled: false,
      podcastsEnabled: false,
      notesEnabled: true,
    });
    await page.goto("/admin/settings?tab=content&lang=de");
    await expect(
      page.getByRole("switch", { name: t("mosaic.chipNotes"), exact: true }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText(t("types.lastHint"))).toBeVisible();
    const a = await api(page);
    const none = await a.send("PATCH", "/api/settings/site", { data: { notesEnabled: false } });
    expect(none.status()).toBe(400);
  } finally {
    await allTypesOn(page);
    await guest.close();
  }
});

test("Titelbild: eigenes Bild hochladen, Fehler anzeigen, auf automatisch zurücksetzen", async ({
  page,
  browser,
}) => {
  const { base } = cfg();
  await login(page);
  await allTypesOn(page);
  const a = await api(page);
  const m = await uploadMedia(a, {
    title: `E2E-Titelbild-${Date.now()}`,
    type: "video",
    ext: "mp4",
    data: fixture("reel.mp4"),
  });
  const state = async () =>
    ((await (await a.get(`/api/media/${m.id}`)).json()) as { posterSource: string }).posterSource;
  try {
    await page.goto(`/admin/media/${m.id}?lang=de`);
    const panel = page.getByRole("region", { name: t("poster.title"), exact: true });
    await expect(panel.getByText(t("poster.stateAuto"), { exact: true })).toBeVisible();
    await expect(panel.getByRole("button", { name: t("poster.reset") })).toBeDisabled();
    const input = panel.locator('input[type="file"]');

    // Fehler: falsches Format und zu klein, mit Hinweis (role=alert), der Zustand bleibt automatisch
    await input.setInputFiles({
      name: "x.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("kein Bild"),
    });
    await expect(panel.getByText(t("poster.errFormat"))).toBeVisible();
    await input.setInputFiles({ name: "klein.png", mimeType: "image/png", buffer: PNG });
    await expect(panel.getByText(t("poster.errSmall", { min: 640 }))).toBeVisible();
    expect(await state()).toBe("auto");

    // Eigenes Bild (16:9, 1280 breit)
    await input.setInputFiles({
      name: "titel.png",
      mimeType: "image/png",
      buffer: solidPng(1280, 720, [200, 60, 60]),
    });
    await expect(panel.getByText(t("poster.stateCustom"), { exact: true })).toBeVisible();
    expect(await state()).toBe("custom");
    const guest = await browser.newContext({ baseURL: base });
    const file = await guest.request.get(`${base}/api/files/${m.publicId}/poster`);
    expect(file.status()).toBe(200);
    expect(file.headers()["content-type"]).toContain("image/jpeg");
    expect(await axeSerious(page, "#poster")).toEqual([]);

    // Zurücksetzen
    await panel.getByRole("button", { name: t("poster.reset") }).click();
    await expect(panel.getByText(t("poster.stateAuto"), { exact: true })).toBeVisible();
    expect(await state()).toBe("auto");
    await guest.close();
  } finally {
    await a.send("DELETE", `/api/media/${m.id}`);
  }
});

test("Sicherungsziel S3: Endpunkt im privaten Netz wird abgelehnt", async ({ page }) => {
  await login(page);
  await page.goto("/admin/data?lang=de");
  const box = page.getByRole("form", { name: t("backupLoc.title") });
  await box.getByRole("button", { name: t("backupLoc.s3"), exact: true }).click();
  await box.getByLabel(label("backupLoc.endpoint")).fill("http://192.168.1.10:9000");
  await box.getByLabel(label("backupLoc.bucket")).fill("sicherungen");
  await box.getByLabel(label("backupLoc.accessKey")).fill("AKIAEXAMPLE");
  await box.getByLabel(label("backupLoc.secret")).fill("geheim-geheim-geheim");
  await box.getByRole("button", { name: t("backupLoc.test"), exact: true }).click();
  await expect(box.getByText(t("backupLoc.reasonEndpointPrivate"))).toBeVisible();
  // Speichern bleibt gesperrt (erst nach erfolgreichem Test), das Ziel ist weiter "Dieser Server"
  await expect(box.getByRole("button", { name: t("backupLoc.save"), exact: true })).toBeDisabled();
  const a = await api(page);
  const res = await a.send("PUT", "/api/settings/backup", {
    data: {
      target: "s3",
      endpoint: "http://192.168.1.10:9000",
      region: "auto",
      bucket: "sicherungen",
      prefix: "",
      accessKey: "AKIAEXAMPLE",
      secret: "geheim-geheim-geheim",
    },
    headers: { "x-reauth-password": encodeURIComponent(cfg().password) },
  });
  expect(res.status()).toBe(400);
  const now = (await (await a.get("/api/settings/backup")).json()) as { target: string };
  expect(now.target).toBe("local");
  expect(await axeSerious(page, "#main")).toEqual([]);
});

test("KI-Zugang: aktivieren, Schlüssel mit Passwort, MCP-Aufrufe, Entwurf, widerrufen (401), aus (404)", async ({
  page,
}) => {
  const { base, password } = cfg();
  await login(page);
  await allTypesOn(page);
  const a = await api(page);
  await a.send("PATCH", "/api/settings/ai", { data: { enabled: false } });
  const mcp = (token: string | null, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: JSON.stringify(body),
    });
  const rpc = (id: number, method: string, params?: unknown) => ({
    jsonrpc: "2.0",
    id,
    method,
    params,
  });

  // Aus (Standard): die Adresse antwortet 404, auch ohne Schlüssel
  expect((await mcp(null, rpc(1, "initialize"))).status).toBe(404);

  await page.goto("/admin/settings?tab=ai&lang=de");
  await expect(page.getByText(t("ai.offNote"))).toBeVisible();
  await page.getByRole("switch", { name: t("ai.switchLabel") }).click();
  await expect(page.getByText(t("ai.enabled"))).toBeVisible();
  await expect(page.getByRole("button", { name: t("ai.newKey") })).toBeVisible();
  await expect(page.getByRole("textbox", { name: t("ai.serverLabel") })).toHaveValue(`${base}/mcp`);

  // Schlüssel erstellen: Name, Stufe "Lesen und Entwürfe" (Standard), Passwort; "Erstellen" ist bis dahin gesperrt
  await page.getByRole("button", { name: t("ai.newKey") }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByLabel(label("ai.fName")).fill("E2E-Agent");
  const create = dialog.getByRole("button", { name: t("ai.create") });
  await expect(create).toHaveAttribute("aria-disabled", "true");
  await expect(
    dialog.getByRole("radio", { name: new RegExp(t("ai.permPublish")) }),
  ).not.toBeChecked();
  await dialog.getByLabel(label("ai.fPassword")).fill(password);
  await create.click();
  await expect(dialog.getByText(t("ai.onceWarn"))).toBeVisible();
  const token = await dialog.getByLabel(t("ai.keyLabel")).inputValue();
  expect(token).toMatch(/^hsmcp_/);
  await dialog.getByRole("button", { name: t("ai.onceDone") }).click();
  await expect(dialog).toHaveCount(0);
  // Nach dem Schließen steht der Schlüssel nirgends mehr im Dokument, nur die letzten 4 Zeichen
  expect(await page.content()).not.toContain(token);
  await expect(page.getByText(t("ai.keyEnd", { last: token.slice(-4) })).first()).toBeAttached();
  expect(await axeSerious(page)).toEqual([]);

  // MCP: initialize, tools/list, tools/call
  const init = (await (
    await mcp(token, rpc(1, "initialize", { protocolVersion: "2025-06-18" }))
  ).json()) as {
    result: { serverInfo: { name: string } };
  };
  expect(init.result.serverInfo.name).toBe("hysocial");
  const list = (await (await mcp(token, rpc(2, "tools/list"))).json()) as {
    result: { tools: { name: string }[] };
  };
  const names = list.result.tools.map((x) => x.name);
  expect(names).toContain("upload_media_small");
  expect(names).toContain("get_profile");
  expect(names).not.toContain("publish_media"); // Stufe "Entwürfe": veröffentlichen gehört nicht dazu
  const profile = (await (
    await mcp(token, rpc(3, "tools/call", { name: "get_profile", arguments: {} }))
  ).json()) as { result: { isError?: boolean } };
  expect(profile.result.isError).toBeUndefined();
  const denied = (await (
    await mcp(token, rpc(4, "tools/call", { name: "publish_media", arguments: { id: "x" } }))
  ).json()) as { result?: { isError?: boolean }; error?: unknown };
  expect(denied.result?.isError === true || denied.error !== undefined).toBe(true);

  // Hochladen: ein Entwurf, privat, gekennzeichnet "von KI erstellt"
  const title = `E2E-KI-${Date.now()}`;
  const up = (await (
    await mcp(
      token,
      rpc(5, "tools/call", {
        name: "upload_media_small",
        arguments: {
          type: "image",
          filename: `${title}.png`,
          mimeType: "image/png",
          dataBase64: PNG.toString("base64"),
          title,
        },
      }),
    )
  ).json()) as { result: { isError?: boolean; content: { text: string }[] } };
  expect(up.result.isError).toBeUndefined();
  const made = JSON.parse(up.result.content[0]!.text) as { id: string; visibility: string };
  expect(made.visibility).toBe("private");
  const row = (await (await a.get(`/api/media/${made.id}`)).json()) as {
    visibility: string;
    createdVia: string;
  };
  expect(row).toMatchObject({ visibility: "private", createdVia: "ai" });
  const anonymous = await fetch(
    `${base}/api/public/media/${(JSON.parse(up.result.content[0]!.text) as { publicId: string }).publicId}`,
  );
  expect(anonymous.status).toBe(404); // ein Entwurf ist nicht öffentlich
  await page.goto("/admin/media?lang=de");
  await expect(page.getByText(t("ai.draftPill")).first()).toBeVisible();
  // Aktivitätsprotokoll: das Werkzeug steht mit Ergebnis darin
  await page.goto("/admin/settings?tab=ai&lang=de");
  await expect(page.getByText("upload_media_small").first()).toBeVisible();

  // Widerrufen: der nächste Aufruf bekommt 401
  await page
    .getByRole("button", { name: t("ai.revokeAria", { name: "E2E-Agent" }) })
    .first()
    .click();
  await page
    .locator("dialog[open]")
    .getByRole("button", { name: t("ai.revokeConfirm") })
    .click();
  await expect(page.getByText(t("ai.revoked"))).toBeVisible();
  const revoked = await mcp(token, rpc(6, "tools/list"));
  expect(revoked.status).toBe(401);
  expect(revoked.headers.get("www-authenticate")).toContain("Bearer");

  // Ausschalten: 404 für alle, auch für einen noch gültigen Schlüssel
  await page.getByRole("switch", { name: t("ai.switchLabel") }).click();
  await expect(page.getByText(t("ai.disabled"))).toBeVisible();
  expect((await mcp(token, rpc(7, "initialize"))).status).toBe(404);

  // Aufräumen: Entwurf löschen
  await a.send("DELETE", `/api/media/${made.id}`);
});
