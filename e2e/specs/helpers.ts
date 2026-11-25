import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import process from "node:process";
import { test, type BrowserContext, type Page } from "playwright/test";
import { label, login as loginForm, t } from "../lib.mjs";

export { label, t };

/** Test-Umgebung; Zugangsdaten nur aus der Umgebung. SETUP_TOKEN nur für die frische Instanz. */
export const cfg = () => ({
  base: process.env.BASE_URL ?? "",
  email: process.env.ADMIN_EMAIL ?? "",
  password: process.env.ADMIN_PASSWORD ?? "",
  setupToken: process.env.SETUP_TOKEN ?? "",
});

export const login = (page: Page) => loginForm(page, cfg());

/** Öffnet über "+" der Admin-Leiste das Upload-Sheet (Foto oder Video, bei type "podcast" die Podcast-Folge); danach ist #upload-input da. */
export async function openUpload(page: Page, type: "media" | "podcast" = "media") {
  await page
    .getByRole("navigation", { name: t("adminBar.label") })
    .getByRole("button", { name: t("adminBar.new") })
    .click();
  await page.getByRole("button", { name: t(`newSheet.${type}`) }).click();
}

/** 1x1-PNG: klein genug für jeden Lauf, groß genug für sharp. */
export const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/** API-Aufruf mit Session, CSRF und Origin wie der Browser (Zustandsänderungen brauchen beides). */
export async function api(page: Page) {
  const { base } = cfg();
  const me = await page.request.get(`${base}/api/auth/me`);
  const csrf = ((await me.json()) as { csrf: string }).csrf;
  const headers = { origin: base, "x-csrf-token": csrf };
  return {
    get: (path: string) => page.request.get(`${base}${path}`),
    send: (
      method: "POST" | "PUT" | "PATCH" | "DELETE",
      path: string,
      opts: Record<string, unknown> = {},
    ) =>
      page.request.fetch(`${base}${path}`, {
        method,
        ...opts,
        headers: { ...headers, ...(opts.headers as object) },
      }),
  };
}

/** Virtueller WebAuthn-Authenticator über CDP (nur Chromium). `remove()` räumt auf. */
export async function virtualAuthenticator(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return {
    credentials: async () =>
      (await cdp.send("WebAuthn.getCredentials", { authenticatorId })).credentials,
    remove: async () => {
      await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
      await cdp.send("WebAuthn.disable");
    },
  };
}

/** Kleiner Server auf zweitem Ursprung (anderer Port): bettet die übergebenen Adressen als iframe ein. */
export async function foreignHost(frames: string[]) {
  const server: Server = createServer((_req, res) => {
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(
      `<!doctype html><title>Fremde Seite</title>${frames.map((s, i) => `<iframe id="f${i}" src="${s}" width="400" height="300"></iframe>`).join("")}`,
    );
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://localhost:${port}/`, // embedOrigins erlaubt http nur für localhost
    close: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}

const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

/** axe (WCAG 2.2 AA) auf dem aktuellen Seitenzustand, z. B. mit offenem Dialog; liefert "regel: Ziel" je schwerem Verstoß. */
export async function axeSerious(page: Page, include?: string) {
  await page.addScriptTag({ content: AXE });
  const res = await page.evaluate(
    ([sel]) =>
      (
        globalThis as unknown as {
          axe: {
            run: (
              c: unknown,
              o: unknown,
            ) => Promise<{
              violations: { id: string; impact: string; nodes: { target: unknown[] }[] }[];
            }>;
          };
        }
      ).axe.run(sel ? { include: [sel] } : document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      }),
    [include],
  );
  return res.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

/** Zahl aller eigenen Beiträge: die API liefert Seiten zu 24, also den Cursor ablaufen. */
export async function countMedia(a: Awaited<ReturnType<typeof api>>): Promise<number> {
  let n = 0;
  for (let cursor = ""; ;) {
    const page = (await (await a.get(`/api/media${cursor}`)).json()) as {
      items: unknown[];
      nextCursor: string | null;
    };
    n += page.items.length;
    if (!page.nextCursor) return n;
    cursor = `?cursor=${encodeURIComponent(page.nextCursor)}`;
  }
}

export const fixture = (name: string) =>
  readFileSync(new URL(`../fixtures/${name}`, import.meta.url));

type Api = Awaited<ReturnType<typeof api>>;
type Row = { id: string; publicId: string; title: string; status: string; type: string };

/** tus-Upload über die API (ein PATCH), wartet bis der Worker fertig ist, setzt die Sichtbarkeit. Wirft bei failed oder Zeitüberschreitung. */
export async function uploadMedia(
  a: Api,
  o: {
    title: string;
    type: "image" | "reel" | "video" | "podcast";
    ext: string;
    data: Buffer;
    visibility?: string;
    extra?: Record<string, unknown>;
  },
): Promise<Row> {
  const tus = { "tus-resumable": "1.0.0" };
  const meta = Object.entries({ type: o.type, filename: `${o.title}.${o.ext}` })
    .map(([k, v]) => `${k} ${Buffer.from(v).toString("base64")}`)
    .join(",");
  const c = await a.send("POST", "/api/uploads", {
    headers: { ...tus, "upload-length": String(o.data.length), "upload-metadata": meta },
  });
  if (c.status() !== 201) throw new Error(`Upload anlegen ${c.status()}`);
  const id = c.headers()["location"]!.split("/").pop();
  const p = await a.send("PATCH", `/api/uploads/${id}`, {
    data: o.data,
    headers: { ...tus, "upload-offset": "0", "content-type": "application/offset+octet-stream" },
  });
  if (p.status() !== 204) throw new Error(`Upload senden ${p.status()}`);
  for (let i = 0; i < 120; i++) {
    const row = ((await (await a.get("/api/media")).json()) as { items: Row[] }).items.find(
      (m) => m.title === o.title,
    );
    if (row?.status === "failed") throw new Error(`Verarbeitung fehlgeschlagen: ${o.title}`);
    if (row?.status === "ready") {
      const u = await a.send("PATCH", `/api/media/${row.id}`, {
        data: { visibility: o.visibility ?? "public", ...o.extra },
      });
      if (!u.ok()) throw new Error(`Sichtbarkeit ${u.status()}`);
      return row;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Zeitüberschreitung: ${o.title}`);
}

/** Sorgt für mindestens `count` öffentliche Beiträge des Typs (Testdaten für Raster, Reels, Player). */
export async function ensurePublic(
  a: Api,
  type: "image" | "reel" | "video" | "podcast",
  count: number,
) {
  const have = async () =>
    ((await (await a.get(`/api/public/media?type=${type}`)).json()) as { items: unknown[] }).items
      .length;
  const file = {
    image: ["png", PNG],
    reel: ["mp4", fixture("reel.mp4")],
    video: ["mp4", fixture("reel.mp4")],
    podcast: ["mp3", fixture("pod.mp3")],
  } as const;
  const [ext, data] = file[type];
  for (let n = await have(); n < count; n++)
    await uploadMedia(a, { title: `E2E-${type}-${Date.now()}-${n}`, type, ext, data });
}

/** Einstellungen der Instanz (PUT ersetzt alles, nur die übergebenen Felder weichen vom Standard ab). */
export async function setSite(page: Page, body: Record<string, unknown>) {
  const a = await api(page);
  const r = await a.send("PUT", "/api/settings/site", {
    data: { title: "E2E Instanz", ...body },
  });
  if (!r.ok()) throw new Error(`PUT /api/settings/site → ${r.status()}`);
}

/** Szenario ohne Ausführung: Titel und Schritte stehen im Bericht, bis es gebaut ist. */
export const scenario = (title: string, steps: string[]) =>
  test.fixme(
    title,
    { annotation: { type: "Schritte", description: steps.join(" → ") } },
    async () => {},
  );
