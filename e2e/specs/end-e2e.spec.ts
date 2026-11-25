// End-E2E-Runde (Browser-Anteil), Plan docs/plans/M3-betrieb.md. Docker, Caddy, Installer, Podcast-Validatoren und
// Instanz-Umzug brauchen mehr als einen Browser und stehen nicht hier (siehe docs/plans/e2e-ergebnis.md).
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "playwright/test";
import {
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
  await page.goto("/admin/settings?lang=de");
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
  await page.goto("/admin/media?lang=de");
  await openUpload(page);
  await page
    .getByRole("radio", { name: t("media.typeVideo") })
    .first()
    .check();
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
  await page
    .getByRole("button", { name: t("upload.pause") })
    .first()
    .click();
  await expect(page.getByText(t("upload.paused")).first()).toBeVisible();
  // Reload: Hinweis auf den unterbrochenen Upload, gleiche Datei erneut wählen setzt fort
  await page.reload();
  await openUpload(page);
  await expect(page.getByText(t("upload.resumeHint", { name: "resume.mp4" }))).toBeVisible();
  await page
    .getByRole("radio", { name: t("media.typeVideo") })
    .first()
    .check();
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
  await page.goto("/admin/media?lang=de");
  await openUpload(page);
  await page
    .getByRole("radio", { name: t("media.typeVideo") })
    .first()
    .check();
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
  await page
    .getByRole("button", { name: t("upload.cancel") })
    .first()
    .click();
  const ask = page.getByRole("group", { name: t("upload.cancelAsk") });
  await expect(ask).toBeVisible();
  await expect(ask.getByRole("button", { name: t("upload.cancelNo") })).toBeFocused();
  await ask.getByRole("button", { name: t("upload.cancelNo") }).click();
  await page
    .getByRole("button", { name: t("upload.cancel") })
    .first()
    .click();
  await page.getByRole("button", { name: t("upload.cancelYes") }).click();
  await expect(page.getByText("abbruch.mp4")).toHaveCount(0);
});

test("Öffentliche Seiten: Typ-Bereiche und Tags", async ({ page, browser }) => {
  await login(page);
  const a = await api(page);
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
  for (const [path, card] of [
    ["/feed", ".feed [data-step]"],
    ["/images", ".feed .fcard"],
    ["/reels", ".feed .slide"],
    ["/videos", ".feed .vcard"],
    ["/podcast", ".eps .ep"],
    ["/tag/e2e-tag", ".media-grid a"],
  ] as const) {
    const res = await anon.goto(`${path}?lang=de`);
    expect(res?.status(), path).toBe(200);
    await expect(anon.locator("main h1"), path).toHaveCount(1);
    await expect(anon.locator(card).first(), path).toBeVisible();
  }
  await expect(anon.getByText(m.title).first()).toBeVisible();
  // Die alte Typ-Adresse leitet zur Podcast-Seite
  await anon.goto("/podcasts?lang=de");
  expect(new URL(anon.url()).pathname).toBe("/podcast");
  await anon.close();
});

test("Mehr laden im Bilder-Feed", async ({ page, browser }) => {
  await login(page);
  await ensurePublic(await api(page), "image", 25);
  const anon = await browser.newPage({ baseURL: cfg().base });
  await anon.goto("/images?lang=de");
  const cards = anon.locator(".feed .fcard");
  await expect(cards).toHaveCount(24);
  // Nachladen beim Scrollen, ohne Knopf; Link-Fallback ohne JS: ?cursor=
  await anon.locator(".feed").evaluate((f) => f.scrollTo({ top: f.scrollHeight }));
  await expect.poll(() => cards.count()).toBeGreaterThan(24);
  await anon.close();
});

test("Reel-Feed: Snap, stummer Autoplay, Ton per Tippen, Tastatur, kein Loop", async ({
  page,
  browser,
}) => {
  await login(page);
  await ensurePublic(await api(page), "reel", 3);
  const anon = await browser.newPage({
    baseURL: cfg().base,
    viewport: { width: 390, height: 844 },
  });
  await anon.goto("/reels?lang=de");
  const slides = anon.locator(".feed .slide");
  await expect(slides.first()).toHaveClass(/is-active/);
  const video = slides.first().locator("video");
  expect(await anon.locator(".feed").evaluate((f) => getComputedStyle(f).scrollSnapType)).toMatch(
    /y mandatory/,
  );
  // Autoplay stumm, ohne Loop
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  expect(await video.evaluate((v: HTMLVideoElement) => [v.loop, v.muted])).toEqual([false, true]);
  // Ton per Rail-Knopf
  await slides
    .first()
    .locator(".rail")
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

test("Player auf Beitragsseiten: kein Autoplay, kein Loop", async ({ page, browser }) => {
  await login(page);
  const a = await api(page);
  await ensurePublic(a, "video", 1);
  await ensurePublic(a, "podcast", 1);
  const anon = await browser.newPage({ baseURL: cfg().base });
  for (const [type, tag] of [
    ["video", "video"],
    ["podcast", "audio"],
  ] as const) {
    await anon.goto(`/p/${await publicFirst(page, type)}?lang=de`);
    const el = anon.locator(tag).first();
    // Audio hat einen eigenen Player (keine nativen Controls), das Video die nativen
    if (type === "video") await expect(el).toBeVisible();
    else await expect(anon.getByRole("button", { name: t("reel.play") })).toBeVisible();
    await anon.waitForTimeout(1200);
    expect(
      await el.evaluate((v: HTMLMediaElement) => [v.autoplay, v.loop, v.paused, v.controls]),
      type,
    ).toEqual([false, false, true, type === "video"]);
  }
  await anon.close();
});

test("Teilen-Dialog: öffnen, Fokus, Esc, Fokus zurück", async ({ page, browser }) => {
  await login(page);
  const a = await api(page);
  await ensurePublic(a, "image", 1);
  await setSite(page, { embedPolicy: "any" });
  const post = await publicFirst(page, "image");
  const anon = await browser.newPage({ baseURL: cfg().base });
  await anon.goto(`/p/${post}?lang=de`);
  const trigger = anon.getByRole("button", { name: t("share.open") });
  await trigger.focus();
  await anon.keyboard.press("Enter");
  const dialog = anon.locator("dialog[open]");
  await expect(dialog.getByRole("heading", { name: t("share.dialogTitle") })).toBeVisible();
  await expect(dialog.locator(".copy-field button").first()).toBeFocused();
  await expect(dialog.getByText("<iframe", { exact: false })).toBeVisible();
  expect(await axeSerious(anon, "dialog[open]")).toEqual([]);
  await anon.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  // Embed aus: der Dialog zeigt keinen Einbettungscode mehr
  await setSite(page, { embedPolicy: "off" });
  await anon.reload();
  await anon.getByRole("button", { name: t("share.open") }).click();
  await expect(
    anon.locator("dialog[open]").getByRole("heading", { name: t("share.embedSectionTitle") }),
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

test("Statistik mit realen Aufrufen: views=3, plays=1, Teilabruf zählt nicht", async ({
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
  const ua =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
  const ctx = await browser.newContext({ baseURL: base, userAgent: ua, locale: "de-DE" });
  const g = await ctx.newPage();
  for (let i = 0; i < 3; i++) await g.goto(`/p/${m.publicId}?lang=de`);
  await expect.poll(async () => (await stats()).views).toBe(3);
  await ctx.request.get(`/api/files/${m.publicId}/web`, { headers: { "user-agent": ua } });
  await expect.poll(async () => (await stats()).plays).toBe(1);
  await ctx.request.get(`/api/files/${m.publicId}/web`, {
    headers: { "user-agent": ua, range: "bytes=1000-" },
  });
  await g.waitForTimeout(800);
  expect((await stats()).plays).toBe(1);
  await ctx.close();
  await a.send("DELETE", `/api/media/${m.id}`);
});

test("Offene STATUS-Punkte: Überschrift 768 px, Kopf-Navigation 1024 px, Sammlungs-Raster mit Nummern, data-focus-first", async ({
  page,
  browser,
}) => {
  const { base } = cfg();
  await login(page);
  const a = await api(page);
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
    "/search",
    "/login",
    "/gibt-es-nicht",
  ]) {
    await p.goto(`${path}${path.includes("?") ? "&" : "?"}lang=de`);
    const h = await p
      .locator("h1")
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
    if (h.hidden) continue; // die Startseite versteckt ihre h1 nur optisch
    if (h.l < 0 || h.r > 768 || h.clipped || h.over)
      problems.push(`h1 768px ${path}: ${JSON.stringify(h)}`);
  }

  // Kopf-Navigation bei 1024 px: alle Einträge sichtbar, kein Überlauf, per Tab erreichbar
  await p.setViewportSize({ width: 1024, height: 800 });
  await p.goto("/?lang=de");
  const nav = await p.locator("header a, header button").evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return {
        t: (e.textContent ?? "").trim().slice(0, 20),
        vis: r.width > 0 && r.right <= innerWidth && r.left >= 0,
      };
    }),
  );
  for (const n of nav) if (!n.vis) problems.push(`Kopf 1024px: ${n.t} nicht vollständig sichtbar`);
  const headerH = await p
    .locator("header")
    .first()
    .evaluate((e) => e.getBoundingClientRect().height);
  if (headerH > 140)
    problems.push(`Kopf 1024px: ${Math.round(headerH)} px hoch (umbricht mehrfach?)`);

  // Sammlungs-Raster mit Nummern
  await p.goto(`/c/${col.publicId}?lang=de`);
  const list = p.locator("ol.media-grid");
  if ((await list.count()) !== 1)
    problems.push("Sammlung: kein nummeriertes Raster (ol.media-grid)");
  else {
    const n = await list.locator("> li").count();
    if (n !== 3) problems.push(`Sammlung: ${n} statt 3 Einträgen`);
    // Die Nummer steht als Text vor dem Titel (list-style ist none)
    const first = await list.locator("> li").first().innerText();
    if (!/^\s*1\b/.test(first))
      problems.push(`Sammlung: Eintrag 1 trägt keine Nummer: ${first.slice(0, 30)}`);
  }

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
  await expect(p.getByRole("heading", { name: m.title })).toBeVisible();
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
