import { eq } from "drizzle-orm";
import { instanceProfile, media, mediaFile } from "@hysocial/db";
import { describe, expect, it } from "vitest";
import { fixture } from "../media/test-fixture.ts";
import { ORIGIN } from "../test-helpers.ts";

type F = Awaited<ReturnType<typeof fixture>>;
const get = (f: F, url: string, extra = "") =>
  f.req("GET", `/api/oembed?url=${encodeURIComponent(url)}${extra}`);
const pid = (f: F, id: string) => f.db.select().from(media).where(eq(media.id, id)).get()!.publicId;

describe("oEmbed", () => {
  it("public und unlisted: gültiges oEmbed 1.0", async () => {
    const f = await fixture();
    for (const [visibility, type] of [
      ["public", "video"],
      ["unlisted", "image"],
    ] as const) {
      const id = f.add({ visibility, type, title: "Hallo" });
      const p = pid(f, id);
      const res = await get(f, `${ORIGIN}/p/${p}?lang=en`);
      expect(res.status).toBe(200);
      const j = (await res.json()) as Record<string, unknown>;
      expect(j).toMatchObject({
        version: "1.0",
        type: "rich",
        title: "Hallo",
        provider_url: ORIGIN,
        width: type === "image" ? 560 : 560,
        height: type === "image" ? 420 : 315,
      });
      expect(j.provider_name).toEqual(expect.any(String));
      expect(j.html).toContain(`src="${ORIGIN}/embed/${p}"`);
    }
  });

  it("Vorschaubild nur mit Maßen", async () => {
    const f = await fixture();
    const id = f.add({ visibility: "public", type: "video" });
    f.db
      .insert(mediaFile)
      .values({
        id: crypto.randomUUID(),
        ownerId: f.ownerId,
        mediaId: id,
        variant: "poster",
        storageKey: "k",
        mime: "image/jpeg",
        sizeBytes: 1,
        width: 640,
        height: 360,
      })
      .run();
    const p = pid(f, id);
    const j = (await (await get(f, `${ORIGIN}/p/${p}`)).json()) as Record<string, unknown>;
    expect(j).toMatchObject({
      thumbnail_url: `${ORIGIN}/api/files/${p}/poster`,
      thumbnail_width: 640,
      thumbnail_height: 360,
    });
  });

  it("maxwidth/maxheight verkleinern, vergrößern nie; Unsinn → 400", async () => {
    const f = await fixture();
    const p = pid(f, f.add({ visibility: "public", type: "video" }));
    const url = `${ORIGIN}/p/${p}`;
    expect(await (await get(f, url, "&maxwidth=280")).json()).toMatchObject({
      width: 280,
      height: 158,
    });
    expect(await (await get(f, url, "&maxheight=100&maxwidth=9999")).json()).toMatchObject({
      width: 178,
      height: 100,
    });
    expect(await (await get(f, url, "&maxwidth=9000")).json()).toMatchObject({
      width: 560,
      height: 315,
    });
    expect(await (await get(f, url, "&maxwidth=99999&maxheight=99999")).json()).toMatchObject({
      width: 560,
      height: 315,
    });
    for (const bad of ["0", "-5", "abc", "1.5", ""])
      expect((await get(f, url, `&maxwidth=${bad}`)).status).toBe(400);
  });

  it("alles andere ist 404 (nichts wird abgerufen)", async () => {
    const f = await fixture();
    const ok = pid(f, f.add({ visibility: "public" }));
    const mk = (over: object) => pid(f, f.add(over));
    const bad = [
      `${ORIGIN}/p/${mk({ visibility: "password", passwordHash: "x" })}`,
      `${ORIGIN}/p/${mk({ visibility: "private" })}`,
      `${ORIGIN}/p/${mk({ visibility: "public", status: "processing" })}`,
      `${ORIGIN}/p/aaaaaaaaaaaaaaaa`,
      `https://evil.example/p/${ok}`,
      `${ORIGIN}.evil.example/p/${ok}`,
      `https://user@evil.example/p/${ok}`,
      `${ORIGIN.replace("https://", "https://u:p@")}/p/${ok}`,
      `${ORIGIN}/p/../p/${ok}x`,
      `${ORIGIN}/p/%2e%2e/${ok}`,
      `${ORIGIN}/p/${ok}/x`,
      `${ORIGIN}/embed/${ok}`,
      `javascript:alert(1)//${ORIGIN}/p/${ok}`,
      "javascript:alert(1)",
      "/p/" + ok,
      "",
      "data:text/html,x",
    ];
    for (const u of bad) expect((await get(f, u)).status, u).toBe(404);
    expect((await get(f, `${ORIGIN}/p/${ok}`)).status).toBe(200);
  });

  it("format=xml → 501, ohne url → 400, Richtlinie off → 404", async () => {
    const f = await fixture();
    const url = `${ORIGIN}/p/${pid(f, f.add({ visibility: "public" }))}`;
    expect((await get(f, url, "&format=xml")).status).toBe(501);
    expect((await get(f, url, "&format=json")).status).toBe(200);
    expect((await f.req("GET", "/api/oembed")).status).toBe(400);
    expect(
      (await f.req("PUT", "/api/settings/site", { title: "T", embedPolicy: "off" }, true)).status,
    ).toBe(200);
    expect((await get(f, url)).status).toBe(404);
    expect(f.db.select().from(instanceProfile).get()?.embedPolicy).toBe("off");
  });

  it("bösartiger Titel bleibt im title-Attribut", async () => {
    const f = await fixture();
    const title = `"><script>alert(1)</script> onload="x`;
    const p = pid(f, f.add({ visibility: "public", title }));
    const j = (await (await get(f, `${ORIGIN}/p/${p}`)).json()) as { html: string };
    expect(j.html).not.toContain("<script");
    expect(j.html.match(/"/g)).toHaveLength(10);
    expect(j.html).toContain("&#34;&#62;&#60;script&#62;");
  });
});
