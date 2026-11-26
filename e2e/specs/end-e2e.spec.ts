// End-E2E-Runde (Browser-Anteil), Plan docs/plans/M3-betrieb.md. Docker, Caddy, Installer, Podcast-Validatoren und
// Instanz-Umzug brauchen mehr als einen Browser und stehen nicht hier (siehe docs/plans/e2e-ergebnis.md).
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "playwright/test";
import {
  allTypesOn,
  api,
  axeSerious,
  cfg,
  ensurePublic,
  fixture,
  foreignHost,
  label,
  login,
  openUpload,
  PNG,
  scenario,
  setSite,
  settled,
  t,
  uploadMedia,
} from "./helpers.ts";

// Jeder Test meldet sich selbst an; ein Fehler verdeckt die übrigen nicht.
test.describe.configure({ mode: "default" });

const publicFirst = async (page: Page, type?: string) => {
  const a = await api(page);
  const q = type ? `?type=${type}` : "";
  return (
    (await (await a.get(`/api/public/media${q}`)).json()) as { items: { publicId: string }[] }
  ).items[0]!.publicId;
};

test("Wiederherstellungscode einlösen (Code einmalig)", async ({ page, browser }) => {
  const { base, email } = cfg();
  await login(page);
  await page.goto("/admin/settings?tab=security&lang=de");
  await page.getByRole("button", { name: t("account.codesRegenerate") }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByLabel(label("reauth.password")).fill(cfg().password);
  await dialog.getByRole("button", { name: t("reauth.confirm") }).click();
  await expect(page.locator("ol.codes li").first()).toBeVisible();
  const codes = await page.locator("ol.codes li").allTextContents();
  expect(codes.length).toBeGreaterThan(3);
  await page.getByLabel(t("setup.recoveryConfirm")).check();
  await page.getByRole("button", { name: t("account.codesDone") }).click();

  const redeem = async (code: string) => {
    const ctx = await browser.newContext({ baseURL: base, locale: "de-DE" });
    const p = await ctx.newPage();
    await p.goto("/login/recovery?lang=de");
    await p.getByLabel(label("recovery.email")).fill(email);
    await p.getByLabel(label("recovery.code")).fill(code.trim());
    await p.getByRole("button", { name: t("recovery.submit"), exact: true }).click();
    return { ctx, p };
  };
  const first = await redeem(codes[0]!);
  await expect(first.p.getByText(t("recovery.successTitle"))).toBeVisible();
  await first.ctx.close();
  const again = await redeem(codes[0]!);
  await expect(again.p.getByText(t("recovery.successTitle"))).toHaveCount(0);
  await expect(again.p.getByText(t("errors.recoveryInvalid"))).toBeVisible();
  await expect(again.p.getByLabel(label("recovery.code"))).toHaveAttribute("aria-invalid", "true");
  await again.ctx.close();
});

test("Passwort-Reset: ohne Mail-Einrichtung nicht ausführbar", async ({ page }) => {
  const res = await page.goto("/reset?lang=de");
  expect(res?.status()).toBeLessThan(500);
  test.skip(
    true,
    "/reset mit Token braucht konfigurierten Mailversand (SMTP); der Link kommt nur per Mail",
  );
});

test("Verwaltung: Upload mit Abbruch und Fortsetzen nach Reload", async ({ page, context }) => {
  await login(page);
  // Teilbare Datei: gültiger MP4-Anfang, danach Füllbytes (der Upload prüft nur Typ und Größe)
  const big = Buffer.concat([fixture("reel.mp4"), Buffer.alloc(40 * 1024 * 1024)]);
  // tus erkennt die Datei am Fingerabdruck (Name, Größe, Änderungszeit): ein Puffer bekäme bei jeder Auswahl eine neue Zeit.
  const dir = mkdtempSync(join(tmpdir(), "hysocial-resume-"));
  const file = join(dir, "resume.mp4");
  writeFileSync(file, big);
  page.on("dialog", (d) => void d.accept()); // beforeunload bei unfertigem Upload
  await openUpload(page);
  await page
    .getByRole("button", { name: t("media.typeVideo"), exact: true })
    .first()
    .click();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: 3 * 1024 * 1024,
  });
  await page.locator("#upload-input").setInputFiles(file);
  const bar = page.getByRole("progressbar", { name: "resume.mp4" });
  await expect(bar).toBeVisible();
  // erst nach dem ersten Stück (8 MiB = rund 20 %) pausieren, sonst steht der Server noch bei 0
  await expect
    .poll(async () => Number(await bar.getAttribute("aria-valuenow")), { timeout: 30_000 })
    .toBeGreaterThan(25);
  await page.getByRole("button", { name: t("upload.pauseAria", { name: "resume.mp4" }) }).click();
  await expect(page.getByText(t("upload.paused")).first()).toBeVisible();
  // Reload: Hinweis auf den unterbrochenen Upload, gleiche Datei erneut wählen setzt fort
  await openUpload(page); // frische Seite: der unterbrochene Upload ist nur noch im Speicher des Browsers
  await expect(page.getByText(t("upload.resumeHint", { name: "resume.mp4" }))).toBeVisible();
  await page
    .getByRole("button", { name: t("media.typeVideo"), exact: true })
    .first()
    .click();
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  const offsets: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "PATCH" && r.url().includes("/api/uploads/"))
      offsets.push(r.headers()["upload-offset"] ?? "");
  });
  await page.locator("#upload-input").setInputFiles(file);
  await expect(page.getByText(t("upload.done"))).toBeVisible({ timeout: 60_000 });
  expect(Number(offsets[0])).toBeGreaterThan(0); // setzt beim Server-Stand fort, nicht bei 0
  rmSync(dir, { recursive: true, force: true });
  // Aufräumen: Verarbeitung der Füllbytes darf scheitern, der Eintrag wird entfernt
  const a = await api(page);
  const items = (
    (await (await a.get("/api/media")).json()) as { items: { id: string; title: string }[] }
  ).items;
  for (const m of items.filter((i) => i.title.startsWith("resume")))
    await a.send("DELETE", `/api/media/${m.id}`);
});

test("Verwaltung: Abbrechen mit Rückfrage, Eintrag verschwindet", async ({ page, context }) => {
  await login(page);
  const big = Buffer.concat([fixture("reel.mp4"), Buffer.alloc(30 * 1024 * 1024)]);
  page.on("dialog", (d) => void d.accept());
  await openUpload(page);
  await page
    .getByRole("button", { name: t("media.typeVideo"), exact: true })
    .first()
    .click();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: 1024 * 1024,
  });
  await page
    .locator("#upload-input")
    .setInputFiles({ name: "abbruch.mp4", mimeType: "video/mp4", buffer: big });
  await expect(page.getByRole("progressbar", { name: "abbruch.mp4" })).toBeVisible();
  await page.getByRole("button", { name: t("upload.cancelAria", { name: "abbruch.mp4" }) }).click();
  const ask = page.getByRole("group", { name: t("upload.cancelAsk") });
  await expect(ask).toBeVisible();
  await expect(ask.getByRole("button", { name: t("upload.cancelNo") })).toBeFocused();
  await ask.getByRole("button", { name: t("upload.cancelNo") }).click();
  await page.getByRole("button", { name: t("upload.cancelAria", { name: "abbruch.mp4" }) }).click();
  await page.getByRole("button", { name: t("upload.cancelYes") }).click();
  await expect(page.getByText("abbruch.mp4")).toHaveCount(0);
});

test("Öffentliche Seiten: Start mit Kategoriereihen, Filter, Direktlinks und Tags", async ({
  page,
  browser,
}) => {
  await login(page);
  const a = await api(page);
  await allTypesOn(page);
  await ensurePublic(a, "image", 1);
  await ensurePublic(a, "reel", 1);
  await ensurePublic(a, "video", 1);
  await ensurePublic(a, "podcast", 1);
  const m = await uploadMedia(a, {
    title: "E2E-Tag-Bild",
    type: "image",
    ext: "png",
    data: PNG,
    extra: { tags: ["e2e-tag"] },
  });
  const anon = await browser.newPage({ baseURL: cfg().base });
  await anon.goto("/?lang=de");
  // Navigation: Start, Tweets, Mehr; "Feed" ist kein Punkt mehr
  const nav = anon.getByRole("navigation", { name: t("shell.navLabel") });
  for (const key of ["shell.tabHome", "shell.tabNotes", "shell.tabMore"] as const)
    await expect(nav.getByRole("link", { name: t(key), exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Feed", exact: true })).toHaveCount(0);
  // "Alles": je Kategorie eine Reihe mit "Alle ... ansehen"
  for (const name of ["Bilder", "Reels", "Videos", "Podcasts"])
    await expect(anon.getByRole("region", { name, exact: true })).toBeVisible();
  await expect(anon.getByRole("button", { name: t("mosaic.chipAll") })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // Direktlinks rendern Start mit dem passenden Filter; jeder Filter ist ein Feed
  for (const [path, card] of [
    ["/images", ".feed .post[data-type=image]"],
    ["/reels", ".feed .post[data-type=reel]"],
    ["/videos", ".feed .post[data-type=video]"],
    ["/podcast", ".eps .ep"],
  ] as const) {
    const res = await anon.goto(`${path}?lang=de`);
    expect(res?.status(), path).toBe(200);
    await expect(anon.locator(card).first(), path).toBeVisible();
  }
  const feed = await anon.goto("/feed?lang=de");
  expect(feed?.status()).toBe(200);
  await expect(anon.getByRole("region", { name: "Bilder", exact: true })).toBeVisible();
  await anon.goto("/tag/e2e-tag?lang=de");
  await expect(anon.getByText(m.title).first()).toBeVisible();
  // Die alte Typ-Adresse leitet zur Podcast-Seite
  await anon.goto("/podcasts?lang=de");
  expect(new URL(anon.url()).pathname).toBe("/podcast");
  await anon.close();
});

test("Mehr laden im Bilder-Feed", async ({ page, browser }) => {
  await login(page);
  await allTypesOn(page);
  await ensurePublic(await api(page), "image", 25);
  const anon = await browser.newPage({ baseURL: cfg().base });
  await anon.goto("/images?lang=de");
  const cards = anon.locator(".feed .post[data-type=image]");
  await expect(cards.first()).toBeVisible();
  const first = await cards.count();
  // Nachladen beim Scrollen, ohne Knopf
  await expect
    .poll(async () => {
      await anon.locator(".feed").evaluate((f) => f.scrollTo({ top: f.scrollHeight }));
      return cards.count();
    })
    .toBeGreaterThan(first);
  await anon.close();
});

test("Reel-Feed: Snap, stummer Autoplay, Ton, Tastatur, Tempo, Vollbild, kein Loop", async ({
  page,
  browser,
}) => {
  await login(page);
  await allTypesOn(page);
  await ensurePublic(await api(page), "reel", 3);
  const anon = await browser.newPage({
    baseURL: cfg().base,
    viewport: { width: 390, height: 844 },
  });
  await anon.goto("/reels?lang=de");
  await anon.waitForLoadState("networkidle"); // die Insel muss hydriert sein, bevor die Folie aktiv wird
  const slides = anon.locator(".feed .post.pl");
  await expect(slides.first()).toHaveClass(/is-active/);
  const video = slides.first().locator("video");
  expect(await anon.locator(".feed").evaluate((f) => getComputedStyle(f).scrollSnapType)).toMatch(
    /y mandatory/,
  );
  // Autoplay stumm, ohne Loop
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  expect(await video.evaluate((v: HTMLVideoElement) => [v.loop, v.muted])).toEqual([false, true]);
  // Ton über die Player-Leiste im Medium
  await slides
    .first()
    .locator(".pbar")
    .getByRole("button", { name: t("reel.unmute") })
    .click();
  expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(false);
  // Tastatur im Feed: nächste Folie, Tempo, kein Wraparound am Anfang
  await anon.locator(".feed").focus();
  await anon.keyboard.press("ArrowDown");
  await expect(slides.nth(1)).toHaveClass(/is-active/);
  await expect(slides.first().locator("video")).toHaveJSProperty("paused", true);
  await anon.keyboard.press(">");
  expect(
    await slides
      .nth(1)
      .locator("video")
      .evaluate((v: HTMLVideoElement) => v.playbackRate),
  ).toBe(1.25);
  await anon.keyboard.press("ArrowUp");
  await anon.keyboard.press("ArrowUp");
  await expect(slides.first()).toHaveClass(/is-active/);
  // Nach dem Ende: Pause mit Replay, kein Loop, kein Wechsel zum nächsten Beitrag
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = Math.max(0, v.duration - 0.3);
  });
  await expect(slides.first()).toHaveAttribute("data-state", "ended", { timeout: 20_000 });
  expect(await video.evaluate((v: HTMLVideoElement) => [v.ended, v.loop])).toEqual([true, false]);
  await expect(slides.first()).toHaveClass(/is-active/);
  expect(await axeSerious(anon, ".feed-view")).toEqual([]);
  await anon.close();
});

test("Tempo-Schieberegler und Vollbild-Knopf im Player", async ({ page, browser }) => {
  await login(page);
  await allTypesOn(page);
  await ensurePublic(await api(page), "video", 1);
  const anon = await browser.newPage({ baseURL: cfg().base });
  await anon.goto(`/p/${await publicFirst(page, "video")}?lang=de`);
  const bar = anon.locator(".pbar");
  // Tempo: ein Regler mit sieben Rasten im Sheet, Wirkung sofort, Wert als aria-valuetext
  await bar.getByRole("button", { name: /Geschwindigkeit/ }).click();
  const dialog = anon.locator("dialog[open]");
  const slider = dialog.getByRole("slider", { name: t("player.speedTitle") });
  await expect(slider).toHaveAttribute("aria-valuetext", /1/);
  await slider.focus();
  await anon.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", /1,25/);
  expect(await anon.locator("video").evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(1.25);
  expect(await axeSerious(anon, "dialog[open]")).toEqual([]);
  await anon.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(bar.getByRole("button", { name: /Geschwindigkeit/ })).toContainText("1,25");
  // Vollbild: vierter Knopf der Leiste, Wechsel von "Vollbild" zu "Vollbild beenden"
  const full = bar.getByRole("button", { name: t("stream.fullscreen"), exact: true });
  await full.click();
  await expect(bar.getByRole("button", { name: t("stream.fullscreenExit") })).toBeVisible();
  await anon.evaluate(() => document.exitFullscreen().catch(() => undefined));
  await anon.close();
});

test("Player auf Beitragsseiten: kein Autoplay, kein Loop", async ({ page, browser }) => {
  await login(page);
  const a = await api(page);
  await allTypesOn(page);
  await ensurePublic(a, "video", 1);
  await ensurePublic(a, "podcast", 1);
  const anon = await browser.newPage({ baseURL: cfg().base });
  for (const [type, tag] of [
    ["video", "video"],
    ["podcast", "audio"],
  ] as const) {
    await anon.goto(`/p/${await publicFirst(page, type)}?lang=de`);
    const el = anon.locator(tag).first();
    // Der Feed-Player steuert über eigene Knöpfe (keine nativen Controls)
    await expect(anon.getByRole("button", { name: t("reel.play") }).first()).toBeVisible();
    await anon.waitForTimeout(1200);
    expect(
      await el.evaluate((v: HTMLMediaElement) => [v.autoplay, v.loop, v.paused, v.controls]),
      type,
    ).toEqual([false, false, true, false]);
  }
  await anon.close();
});

test("Teilen-Sheet mit Einbetten-Dialog: öffnen, Fokus, Esc, Fokus zurück", async ({
  page,
  browser,
}) => {
  await login(page);
  const a = await api(page);
  await ensurePublic(a, "image", 1);
  await setSite(page, { embedPolicy: "any" });
  const post = await publicFirst(page, "image");
  const anon = await browser.newPage({ baseURL: cfg().base });
  await anon.goto(`/p/${post}?lang=de`);
  const trigger = anon.getByRole("button", { name: t("stream.share") });
  await trigger.focus();
  await anon.keyboard.press("Enter");
  const dialog = anon.locator("dialog[open]");
  await expect(dialog.getByRole("heading", { name: t("shareSheet.title") })).toBeVisible();
  await settled(anon);
  expect(await axeSerious(anon, "dialog[open]")).toEqual([]);
  // Einbetten ist ein eigener Dialog mit iframe-Code und Größen
  await dialog.getByRole("button", { name: t("embed.button") }).click();
  const embed = anon.locator("dialog[open]").last();
  await expect(embed.getByRole("heading", { name: t("embed.title") })).toBeVisible();
  await expect(embed.getByLabel(t("embed.codeLabel"))).toHaveValue(/<iframe/);
  await settled(anon);
  expect(await axeSerious(anon, "dialog[open]:last-of-type")).toEqual([]);
  await anon.keyboard.press("Escape");
  await anon.keyboard.press("Escape");
  await expect(anon.locator("dialog[open]")).toHaveCount(0);
  await expect(trigger).toBeFocused();
  // Embed aus: das Sheet bietet kein Einbetten an
  await setSite(page, { embedPolicy: "off" });
  await anon.reload();
  await anon.getByRole("button", { name: t("stream.share") }).click();
  await expect(
    anon.locator("dialog[open]").getByRole("button", { name: t("embed.button") }),
  ).toHaveCount(0);
  await setSite(page, { embedPolicy: "any" });
  await anon.close();
});

test("Einbetten: embedPolicy any, list, off auf fremdem Ursprung", async ({ page, browser }) => {
  const { base } = cfg();
  await login(page);
  const a = await api(page);
  await ensurePublic(a, "video", 1);
  const post = await publicFirst(page, "video");
  const host = await foreignHost([`${base}/embed/${post}`]);
  const origin = new URL(host.url).origin;
  const seen = async () => {
    const ctx = await browser.newContext({ locale: "de-DE" });
    const g = await ctx.newPage();
    const urls: string[] = [];
    const cookies: string[] = [];
    g.on("request", (r) => urls.push(r.url()));
    g.on("response", (r) => {
      if (r.url().startsWith(base) && r.headers()["set-cookie"]) cookies.push(r.url());
    });
    await g.goto(host.url);
    await g.waitForTimeout(1500);
    const frame = g
      .frames()
      .find((f) => f.url().includes("/embed/") || f.url().startsWith("chrome-error"));
    const loaded = !!frame && !frame.url().startsWith("chrome-error");
    const playing = loaded
      ? await frame!
          .locator("video")
          .first()
          .evaluate((v: HTMLVideoElement) => !v.paused)
          .catch(() => false)
      : false;
    await ctx.close();
    return { loaded, playing, urls, cookies };
  };
  try {
    await setSite(page, { embedPolicy: "any" });
    const any = await seen();
    expect(any.loaded, "any: eingebettet").toBe(true);
    expect(any.playing, "kein Autoplay").toBe(false);
    expect(any.cookies, "keine Cookies").toEqual([]);
    expect(any.urls.filter((u) => !u.startsWith(base) && !u.startsWith(origin))).toEqual([]);
    expect(any.urls.filter((u) => u.includes("/api/internal/hit"))).toEqual([]);

    await setSite(page, { embedPolicy: "list", embedOrigins: ["https://beispiel.example"] });
    expect((await seen()).loaded, "list ohne den Ursprung: gesperrt").toBe(false);
    await setSite(page, { embedPolicy: "list", embedOrigins: [origin] });
    expect((await seen()).loaded, "list mit dem Ursprung: erlaubt").toBe(true);

    await setSite(page, { embedPolicy: "off" });
    expect((await seen()).loaded, "off: gesperrt").toBe(false);
  } finally {
    await setSite(page, { embedPolicy: "any" });
    await host.close();
  }
});

test("Sichtbarkeit am Dateipfad", async ({ page, browser }) => {
  const { base } = cfg();
  await login(page);
  const a = await api(page);
  const m = await uploadMedia(a, {
    title: `E2E-Datei-${Date.now()}`,
    type: "video",
    ext: "mp4",
    data: fixture("reel.mp4"),
  });
  const anon = await browser.newContext({ baseURL: base });
  const get = (path: string, headers: Record<string, string> = {}) =>
    anon.request.get(path, { headers });
  const file = `/api/files/${m.publicId}/web`;
  const set = (data: object) => a.send("PATCH", `/api/media/${m.id}`, { data });
  const signed = async () => {
    const d = (await (await a.get(`/api/media/${m.id}`)).json()) as {
      files: { variant: string; url: string }[];
    };
    return d.files.find((f) => f.variant === "web")!.url;
  };

  await set({ visibility: "public" });
  expect((await get(file)).status()).toBe(200);
  const part = await get(file, { range: "bytes=1000-" });
  expect(part.status()).toBe(206);
  await set({ visibility: "unlisted" });
  expect((await get(file)).status()).toBe(200);
  await set({ visibility: "password", password: "e2e-passwort-1" });
  expect((await get(file)).status()).toBe(404);
  const url = await signed();
  expect((await get(url)).status(), "signiert").toBe(200);
  expect((await get(url.replace(/sig=[^&]+/, "sig=00"))).status(), "Signatur verändert").toBe(404);
  await set({ visibility: "private" });
  expect((await get(file)).status()).toBe(404);
  expect((await get(`/api/files/${m.publicId}/original`)).status()).toBe(404);
  await anon.close();
  await a.send("DELETE", `/api/media/${m.id}`);
});

test("Statistik mit realen Aufrufen: eindeutige Besuche, plays=1, Teilabruf zählt nicht", async ({
  page,
  browser,
}) => {
  const { base } = cfg();
  await login(page);
  const a = await api(page);
  const m = await uploadMedia(a, {
    title: `E2E-Stat-${Date.now()}`,
    type: "video",
    ext: "mp4",
    data: fixture("reel.mp4"),
  });
  const stats = async () =>
    (
      (await (await a.get(`/api/stats?mediaId=${m.id}`)).json()) as {
        total: { views: number; plays: number };
      }
    ).total;
  const agent = (n: number) =>
    `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/13${n}.0.0.0 Safari/537.36`;
  const ua = agent(0);
  const ctx = await browser.newContext({ baseURL: base, userAgent: ua, locale: "de-DE" });
  const g = await ctx.newPage();
  // Derselbe Besucher zählt je Beitrag einmal (30 Minuten): Neuladen erhöht nichts
  for (let i = 0; i < 3; i++) await g.goto(`/p/${m.publicId}?lang=de`);
  await expect.poll(async () => (await stats()).views).toBe(1);
  await g.waitForTimeout(800);
  expect((await stats()).views).toBe(1);
  // Ein anderer Besucher (anderer User-Agent) zählt zusätzlich
  const other = await browser.newContext({ baseURL: base, userAgent: agent(1), locale: "de-DE" });
  await (await other.newPage()).goto(`/p/${m.publicId}?lang=de`);
  await expect.poll(async () => (await stats()).views).toBe(2);
  await other.close();
  // Wiedergaben: das Laden der Seite holt die Datei bereits (je Besucher einmal), ein weiterer Abruf desselben Besuchers zählt nicht
  await g.waitForTimeout(800);
  const plays = (await stats()).plays;
  await ctx.request.get(`/api/files/${m.publicId}/web`, { headers: { "user-agent": ua } });
  await g.waitForTimeout(800);
  expect((await stats()).plays).toBe(plays);
  // Ein neuer Besucher zählt einmal; ein Teilabruf ab Byte 1000 zählt nicht
  await ctx.request.get(`/api/files/${m.publicId}/web`, { headers: { "user-agent": agent(2) } });
  await expect.poll(async () => (await stats()).plays).toBe(plays + 1);
  await ctx.request.get(`/api/files/${m.publicId}/web`, {
    headers: { "user-agent": agent(3), range: "bytes=1000-" },
  });
  await g.waitForTimeout(800);
  expect((await stats()).plays).toBe(plays + 1);
  await ctx.close();
  await a.send("DELETE", `/api/media/${m.id}`);
});

test("Layout-Punkte: Überschrift 768 px, Kopfzeile 1024 px, Sammlung als Feed, data-focus-first", async ({
  page,
  browser,
}) => {
  const { base } = cfg();
  await login(page);
  const a = await api(page);
  await allTypesOn(page);
  await ensurePublic(a, "image", 3);
  // Sammlungen zeigen nur öffentliche, fertige Beiträge
  const items = (
    (await (await a.get("/api/media")).json()) as {
      items: { id: string; visibility: string; status: string }[];
    }
  ).items
    .filter((i) => i.visibility === "public" && i.status === "ready")
    .slice(0, 3);
  const col = (await (
    await a.send("POST", "/api/collections", {
      data: { title: `E2E-Raster-${Date.now()}`, visibility: "public" },
    })
  ).json()) as { id: string; publicId: string };
  await a.send("PUT", `/api/collections/${col.id}/items`, {
    data: { mediaIds: items.map((i) => i.id) },
  });
  const post = await publicFirst(page);
  const anon = await browser.newContext({ baseURL: base, locale: "de-DE" });
  const p = await anon.newPage();
  const problems: string[] = [];

  // Überschrift bei 768 px: h1 liegt im Fenster, nichts abgeschnitten
  await p.setViewportSize({ width: 768, height: 1024 });
  for (const path of [
    "/",
    "/c",
    `/c/${col.publicId}`,
    `/p/${post}`,
    "/more",
    "/search",
    "/login",
    "/gibt-es-nicht",
  ]) {
    await p.goto(`${path}${path.includes("?") ? "&" : "?"}lang=de`);
    const h = await p
      .locator("main h1")
      .first()
      .evaluate((e) => {
        const r = e.getBoundingClientRect();
        return {
          l: r.left,
          r: r.right,
          hidden: r.width <= 1,
          clipped: e.scrollWidth > e.clientWidth + 1,
          over: document.documentElement.scrollWidth > innerWidth + 1,
        };
      });
    if (h.hidden) continue; // Feeds und Beitragsseiten führen ihre h1 nur für Hilfstechnik
    if (h.l < 0 || h.r > 768 || h.clipped || h.over)
      problems.push(`h1 768px ${path}: ${JSON.stringify(h)}`);
  }

  // Kopfzeile bei 1024 px: Suche und Konto sichtbar, kein Überlauf, eine Zeile
  await p.setViewportSize({ width: 1024, height: 800 });
  await p.goto("/?lang=de");
  const nav = await p
    .locator("header.stop .cluster a, header.stop .cluster button")
    .evaluateAll((els) =>
      els
        .filter((e) => e.checkVisibility())
        .map((e) => {
          const r = e.getBoundingClientRect();
          return {
            t: (e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 20),
            vis: r.width > 0 && r.right <= innerWidth && r.left >= 0,
          };
        }),
    );
  if (nav.length === 0) problems.push("Kopf 1024px: weder Suche noch Anmeldung gefunden");
  for (const n of nav) if (!n.vis) problems.push(`Kopf 1024px: ${n.t} nicht vollständig sichtbar`);
  const headerH = await p
    .locator("header.stop")
    .first()
    .evaluate((e) => e.getBoundingClientRect().height);
  if (headerH > 80)
    problems.push(`Kopf 1024px: ${Math.round(headerH)} px hoch (umbricht mehrfach?)`);

  // Sammlung: die Beiträge stehen als Feed untereinander (kein Mosaik)
  await p.goto(`/c/${col.publicId}?lang=de`);
  const n = await p.locator("main .post").count();
  if (n !== 3) problems.push(`Sammlung: ${n} statt 3 Beiträgen im Feed`);

  // data-focus-first: 404-Seite setzt den Fokus auf die Überschrift, Fokusring sichtbar
  await p.goto("/gibt-es-nicht?lang=de");
  const focused = await p.evaluate(
    () =>
      document.activeElement?.tagName +
      ":" +
      document.activeElement?.hasAttribute("data-focus-first"),
  );
  if (focused !== "H1:true") problems.push(`data-focus-first: Fokus liegt auf ${focused}`);
  await anon.close();
  await a.send("DELETE", `/api/collections/${col.id}`);
  expect(problems).toEqual([]);
});

test("Passwortseite: Gate, falsches Passwort, Entsperren (UI)", async ({ page, browser }) => {
  const { base } = cfg();
  await login(page);
  const a = await api(page);
  const m = await uploadMedia(a, {
    title: `E2E-Gate-${Date.now()}`,
    type: "image",
    ext: "png",
    data: PNG,
    visibility: "password",
    extra: { password: "gate-passwort-1" },
  });
  const anon = await browser.newContext({ baseURL: base, locale: "de-DE" });
  const p = await anon.newPage();
  await p.goto(`/p/${m.publicId}?lang=de`);
  await expect(p.getByRole("heading", { name: t("visibility.gateNeutralTitle") })).toBeVisible();
  expect(await axeSerious(p)).toEqual([]);
  await p.getByLabel(label("visibility.gatePassword")).fill("falsch-falsch-1");
  await p.getByRole("button", { name: t("visibility.gateSubmit") }).click();
  await expect(p.getByText(t("visibility.gateWrong"))).toBeVisible();
  await expect(p.getByLabel(label("visibility.gatePassword"))).toBeFocused();
  await p.getByLabel(label("visibility.gatePassword")).fill("gate-passwort-1");
  await p.keyboard.press("Enter");
  await expect(p.getByRole("heading", { name: m.title, level: 2 })).toBeVisible();
  await anon.close();
  await a.send("DELETE", `/api/media/${m.id}`);
});

// W1, W2 und H1 bis H4 sind im Repo nicht einzeln beschrieben (die Ergebnisdokumente nennen sie nicht): erst die Beschreibung, dann das Szenario.
scenario("Offene M1/M2-Befunde verifizieren", [
  "W1 Suchindex-Abgleich, W2 oEmbed rich, H1 bis H4",
  "PUT items mit fremder Medien-ID, Last über 40 parallele Anfragen",
]);

test("404-Seite im Verwaltungsbereich", async ({ page }) => {
  await login(page);
  const res = await page.goto("/admin/unbekannt?lang=de");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: t("notFound.title") })).toBeVisible();
  await expect(page.getByRole("link", { name: t("notFound.home") })).toBeVisible();
});
