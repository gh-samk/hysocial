import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  aiActivity,
  aiToken,
  collection,
  job,
  media,
  mediaTag,
  note,
  owner,
  purgeAi,
} from "@hysocial/db";
import { fixture } from "../media/test-fixture.ts";
import { env, ORIGIN, OWNER } from "../test-helpers.ts";
import { uploadDir } from "../uploads.ts";

const SOCKET = { incoming: { socket: { remoteAddress: "10.0.0.2" } } };
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(32)]);

async function setup() {
  const f = await fixture();
  const admin = (
    method: string,
    path: string,
    body?: unknown,
    reauth: string | null = OWNER.password,
  ) =>
    f.app.request(
      path,
      {
        method,
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: f.cookie,
          "x-csrf-token": f.csrf,
          "x-forwarded-for": "203.0.113.7",
          ...(reauth === null ? {} : { "x-reauth-password": encodeURIComponent(reauth) }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      SOCKET,
    );
  const enable = (enabled = true) => admin("PATCH", "/api/settings/ai", { enabled });
  const mint = async (scope: "read" | "draft" | "publish", over: Record<string, unknown> = {}) => {
    const res = await admin("POST", "/api/settings/ai/tokens", {
      name: "Test",
      scope,
      expiresInDays: 30,
      ...over,
    });
    return { res, ...((await res.json()) as { id: string; token: string }) };
  };
  const raw = (
    token: string | null,
    method: string,
    path: string,
    body?: BodyInit | Buffer,
    h: Record<string, string> = {},
  ) =>
    f.app.request(
      path,
      {
        method,
        headers: {
          "x-forwarded-for": "203.0.113.9",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...h,
        },
        body: body as BodyInit | undefined,
      },
      SOCKET,
    );
  const put = (token: string | null, path: string, body: Buffer) =>
    raw(token, "PUT", path, body, { "content-length": String(body.length) });
  const rpc = (
    token: string | null,
    method: string,
    params?: unknown,
    h: Record<string, string> = {},
  ) =>
    raw(token, "POST", "/mcp", JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...h,
    });
  const call = async (token: string, name: string, args: unknown = {}) => {
    const j = (await (await rpc(token, "tools/call", { name, arguments: args })).json()) as {
      result?: { isError?: boolean; content: { text: string }[] };
      error?: { code: number };
    };
    return {
      rpc: j,
      isError: j.result?.isError ?? false,
      data: j.result ? JSON.parse(j.result.content[0]!.text) : null,
    };
  };
  await enable();
  return { ...f, admin, enable, mint, raw, put, rpc, call };
}

afterEach(() => vi.restoreAllMocks());

describe("Freigabe und Schlüssel", () => {
  it("Standard aus: /mcp antwortet 404, auch mit gültigem Schlüssel; an: 401 ohne Schlüssel", async () => {
    const t = await setup();
    const { token } = await t.mint("read");
    await t.enable(false);
    expect((await t.rpc(token, "ping")).status).toBe(404);
    expect((await t.raw(null, "GET", "/mcp")).status).toBe(404);
    expect((await (await t.admin("GET", "/api/settings/ai")).json()).enabled).toBe(false);
    await t.enable(true);
    expect((await t.rpc(token, "ping")).status).toBe(200);
    const none = await t.rpc(null, "ping");
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toMatch(/^Bearer/);
  });

  it("ungültiger, abgelaufener und widerrufener Schlüssel: 401", async () => {
    const t = await setup();
    expect((await t.rpc("hsmcp_falsch", "ping")).status).toBe(401);
    const old = await t.mint("read");
    t.db
      .update(aiToken)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(aiToken.id, old.id))
      .run();
    expect((await t.rpc(old.token, "ping")).status).toBe(401);
    const gone = await t.mint("read");
    expect((await t.admin("DELETE", `/api/settings/ai/tokens/${gone.id}`)).status).toBe(204);
    expect((await t.rpc(gone.token, "ping")).status).toBe(401);
    const tokens = (await (await t.admin("GET", "/api/settings/ai/tokens")).json()).items;
    expect(tokens.map((x: { status: string }) => x.status).sort()).toEqual(["expired", "revoked"]);
  });

  it("Erstellen braucht Re-Auth; Klartext nur einmal, in DB, Liste und Logs nie", async () => {
    const t = await setup();
    const spies = (["log", "error", "warn"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const body = { name: "Agent", scope: "draft", expiresInDays: null };
    expect((await t.admin("POST", "/api/settings/ai/tokens", body, null)).status).toBe(403);
    expect(
      (await t.admin("POST", "/api/settings/ai/tokens", body, "falsches-passwort")).status,
    ).toBe(403);
    for (const bad of [
      { ...body, scope: "root" },
      { ...body, name: "x".repeat(61) },
      { ...body, expiresInDays: 7 },
      { ...body, extra: 1 },
    ])
      expect((await t.admin("POST", "/api/settings/ai/tokens", bad)).status).toBe(400);
    const { res, token } = await t.mint("draft", { expiresInDays: null });
    expect(res.status).toBe(201);
    expect(token).toMatch(/^hsmcp_[\w-]{43}$/);
    await t.call(token, "get_profile");
    await t.rpc("hsmcp_" + "x".repeat(43), "ping");
    const row = t.db.select().from(aiToken).get()!;
    expect(row.last4).toBe(token.slice(-4));
    expect(JSON.stringify(t.db.select().from(aiToken).all())).not.toContain(token);
    expect(JSON.stringify(t.db.select().from(aiActivity).all())).not.toContain(token);
    expect(
      JSON.stringify(await (await t.admin("GET", "/api/settings/ai/tokens")).json()),
    ).not.toContain(token);
    expect(JSON.stringify(spies.flatMap((s) => s.mock.calls))).not.toContain(token);
  });

  it("Origin und Host: fremde Herkunft 403, eigene und fehlende erlaubt", async () => {
    const t = await setup();
    const { token } = await t.mint("read");
    expect((await t.rpc(token, "ping", undefined, { origin: "https://evil.example" })).status).toBe(
      403,
    );
    expect((await t.rpc(token, "ping", undefined, { origin: "null" })).status).toBe(403);
    expect((await t.rpc(token, "ping", undefined, { host: "evil.example" })).status).toBe(403);
    expect(
      (await t.rpc(token, "ping", undefined, { origin: ORIGIN, host: "hy.example.com" })).status,
    ).toBe(200);
    expect(
      (await t.raw(null, "OPTIONS", "/mcp", undefined, { origin: "https://evil.example" })).status,
    ).toBe(403);
  });

  it("Rate-Limit je Schlüssel: 429 mit Retry-After", async () => {
    const t = await setup();
    const { token } = await t.mint("read");
    for (let i = 0; i < 60; i++) expect((await t.rpc(token, "ping")).status).toBe(200);
    const res = await t.rpc(token, "ping");
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

describe("JSON-RPC", () => {
  it("Rundlauf: initialize, initialized, tools/list, tools/call, ping; Fehlerfälle", async () => {
    const t = await setup();
    const { token } = await t.mint("read");
    const init = await (
      await t.rpc(token, "initialize", {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "x", version: "1" },
      })
    ).json();
    expect(init.result).toMatchObject({
      protocolVersion: "2025-03-26",
      capabilities: { tools: {} },
      serverInfo: { name: "hysocial" },
    });
    const note = await t.raw(
      token,
      "POST",
      "/mcp",
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
      { "content-type": "application/json" },
    );
    expect(note.status).toBe(202);
    const list = await (await t.rpc(token, "tools/list")).json();
    const names = list.result.tools.map((x: { name: string }) => x.name);
    expect(names).toContain("get_profile");
    expect(list.result.tools[0].inputSchema.type).toBe("object");
    const prof = await t.call(token, "get_profile");
    expect(prof.isError).toBe(false);
    expect(prof.data.enabledTypes).toContain("image");
    expect((await (await t.rpc(token, "ping")).json()).result).toEqual({});
    expect((await (await t.rpc(token, "nope")).json()).error.code).toBe(-32601);
    expect((await t.call(token, "gibt_es_nicht")).rpc.error?.code).toBe(-32602);
    expect(
      (await t.raw(token, "POST", "/mcp", "[]", { "content-type": "application/json" })).status,
    ).toBe(400);
    expect((await t.raw(token, "POST", "/mcp", "{kaputt")).status).toBe(400);
    expect((await t.raw(token, "GET", "/mcp")).status).toBe(405);
    const info = await t.call(token, "instance_info");
    expect(info.data).toMatchObject({ scope: "read", limits: { noteMaxChars: 200 } });
  });

  it("Stufen: tools/list gefiltert, tools/call erzwingt sie unabhängig davon", async () => {
    const t = await setup();
    const read = await t.mint("read");
    const draft = await t.mint("draft");
    const pub = await t.mint("publish");
    const names = async (tok: string) =>
      ((await (await t.rpc(tok, "tools/list")).json()).result.tools as { name: string }[]).map(
        (x) => x.name,
      );
    expect(await names(read.token)).not.toContain("create_note");
    expect(await names(draft.token)).toContain("create_note");
    expect(await names(draft.token)).not.toContain("publish_media");
    expect(await names(pub.token)).toContain("publish_media");
    const denied = await t.call(read.token, "create_note", { text: "hallo" });
    expect(denied).toMatchObject({
      isError: true,
      data: { error: "forbidden", requiredScope: "draft" },
    });
    expect(
      (
        await t.call(draft.token, "publish_media", {
          id: crypto.randomUUID(),
          visibility: "public",
        })
      ).data.error,
    ).toBe("forbidden");
    expect(t.db.select().from(note).all()).toHaveLength(0);
    const log = t.db.select().from(aiActivity).all();
    expect(log.filter((l) => l.result === "denied")).toHaveLength(2);
  });
});

describe("Entwürfe", () => {
  it("create_note: immer privat; Regeln der Notes-API; Protokoll ohne Inhalt", async () => {
    const t = await setup();
    const { token, id } = await t.mint("draft");
    const ok = await t.call(token, "create_note", { text: "Geheimer Gedanke" });
    expect(ok.data).toMatchObject({ visibility: "private", body: "Geheimer Gedanke" });
    expect(t.db.select().from(note).get()).toMatchObject({
      createdVia: "ai",
      createdByTokenId: id,
    });
    expect((await t.call(token, "create_note", { text: "x".repeat(201) })).isError).toBe(true);
    expect((await t.call(token, "create_note", { text: "a", visibility: "public" })).isError).toBe(
      true,
    );
    expect(JSON.stringify(t.db.select().from(aiActivity).all())).not.toContain("Geheimer");
    expect(t.db.select().from(note).all()).toHaveLength(1);
  });

  it("upload_media_small: Entwurf privat, created_via ai, Job und Datei; Grenzfälle", async () => {
    const t = await setup();
    const { token, id: tokenId } = await t.mint("draft");
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#c33" } })
      .png()
      .toBuffer();
    const up = (over: Record<string, unknown>) =>
      t.call(token, "upload_media_small", {
        type: "image",
        filename: "../../etc/Foto.png",
        mimeType: "image/png",
        dataBase64: png.toString("base64"),
        ...over,
      });
    const ok = await up({ tags: ["Reise"], description: "d" });
    expect(ok.isError).toBe(false);
    const m = t.db.select().from(media).where(eq(media.id, ok.data.id)).get()!;
    expect(m).toMatchObject({
      visibility: "private",
      createdVia: "ai",
      createdByTokenId: tokenId,
      status: "processing",
      title: "etcFoto",
      type: "image",
    });
    expect(existsSync(join(uploadDir(env), m.id))).toBe(true);
    expect(t.db.select().from(job).where(eq(job.mediaId, m.id)).all()).toHaveLength(1);
    expect(
      t.db
        .select()
        .from(mediaTag)
        .where(eq(mediaTag.mediaId, m.id))
        .all()
        .map((x) => x.tag),
    ).toEqual(["reise"]);
    const before = t.db.select().from(media).all().length;
    expect(
      (await up({ dataBase64: Buffer.alloc(1_200_000, 1).toString("base64") })).data.error,
    ).toBe("too_large"); // MAX_UPLOAD_MB = 1
    expect(
      (await up({ dataBase64: Buffer.from("das ist kein bild, sondern text").toString("base64") }))
        .data.error,
    ).toBe("unsupported_format");
    expect((await up({ type: "video" })).data.error).toBe("unsupported_format"); // PNG als Video
    expect(
      (
        await t.call(token, "upload_media_small", {
          type: "video",
          filename: "a.mp4",
          mimeType: "video/mp4",
          dataBase64: MP4.toString("base64"),
        })
      ).isError,
    ).toBe(false);
    expect((await up({ dataBase64: "###" })).data.error).toBe("invalid_arguments");
    expect((await up({ season: 2 })).data.error).toBe("invalid_arguments"); // Podcast-Feld an Bild
    expect((await up({ visibility: "public" })).data.error).toBe("invalid_arguments");
    expect(t.db.select().from(media).all().length).toBe(before + 1);
    const meta = t.db
      .select()
      .from(aiActivity)
      .all()
      .map((l) => l.meta)
      .join();
    expect(meta).not.toContain("Foto");
  });

  it("Tageslimit je Schlüssel", async () => {
    const t = await setup();
    const { token } = await t.mint("draft");
    const args = {
      type: "video",
      filename: "a.mp4",
      mimeType: "video/mp4",
      dataBase64: MP4.toString("base64"),
    };
    for (let i = 0; i < 20; i++)
      expect((await t.call(token, "upload_media_small", args)).isError).toBe(false);
    expect((await t.call(token, "upload_media_small", args)).data.error).toBe("daily_upload_limit");
  }, 30_000);

  it("Tageslimit zählt Notizen mit und lässt sich durch Löschen nicht umgehen", async () => {
    const t = await setup();
    const { token } = await t.mint("publish");
    const args = {
      type: "video",
      filename: "a.mp4",
      mimeType: "video/mp4",
      dataBase64: MP4.toString("base64"),
    };
    const first = (await t.call(token, "create_note", { text: "n" })).data;
    for (let i = 0; i < 19; i++)
      expect((await t.call(token, "upload_media_small", args)).isError).toBe(false);
    expect((await t.call(token, "delete_note", { id: first.id })).data).toEqual({ deleted: true });
    const mid = t.db.select().from(media).all()[0]!.id;
    await t.call(token, "delete_media", { id: mid, confirm: true });
    expect((await t.call(token, "create_note", { text: "x" })).data.error).toBe(
      "daily_upload_limit",
    );
    expect((await t.call(token, "upload_media_small", args)).data.error).toBe("daily_upload_limit");
  }, 30_000);

  it("Tageslimit hält bei parallelen Aufrufen (höchstens 20 Erfolge)", async () => {
    const t = await setup();
    const { token } = await t.mint("draft");
    const args = {
      type: "video",
      filename: "a.mp4",
      mimeType: "video/mp4",
      dataBase64: MP4.toString("base64"),
    };
    const res = await Promise.all(
      Array.from({ length: 30 }, () => t.call(token, "upload_media_small", args)),
    );
    expect(res.filter((r) => !r.isError)).toHaveLength(20);
    expect(res.filter((r) => r.data.error === "daily_upload_limit")).toHaveLength(10);
    expect(t.db.select().from(media).all()).toHaveLength(20);
  }, 30_000);

  it("Lesen wird nicht protokolliert, Schreiben schon", async () => {
    const t = await setup();
    const { token } = await t.mint("draft");
    await t.call(token, "list_collections");
    expect(t.db.select().from(aiActivity).all()).toHaveLength(0);
    await t.call(token, "create_note", { text: "n" });
    expect(t.db.select().from(aiActivity).all()).toHaveLength(1);
  });

  it("create_collection hat eine Obergrenze je Besitzer", async () => {
    const t = await setup();
    const { token } = await t.mint("draft");
    const ownerId = t.db.select().from(owner).get()!.id;
    const now = new Date();
    t.db
      .insert(collection)
      .values(
        Array.from({ length: 500 }, (_, i) => ({
          id: crypto.randomUUID(),
          ownerId,
          publicId: `c${i}`.padEnd(12, "x"),
          title: "c",
          description: "",
          visibility: "private" as const,
          createdAt: now,
          updatedAt: now,
        })),
      )
      .run();
    expect((await t.call(token, "create_collection", { title: "x" })).data.error).toBe(
      "collection_limit",
    );
  });

  it("Veröffentlichen beendet den KI-Entwurf dauerhaft", async () => {
    const t = await setup();
    const { token } = await t.mint("publish");
    const small = await t.call(token, "upload_media_small", {
      type: "video",
      filename: "a.mp4",
      mimeType: "video/mp4",
      dataBase64: MP4.toString("base64"),
    });
    const id = small.data.id;
    await t.call(token, "publish_media", { id, visibility: "public" });
    await t.call(token, "publish_media", { id, visibility: "private" });
    expect(t.db.select().from(media).where(eq(media.id, id)).get()!.createdVia).toBe("user");
    const { token: d } = await t.mint("draft");
    expect((await t.call(d, "delete_media", { id, confirm: true })).data.error).toBe("not_a_draft");
  });

  it("abgelaufene uploading-Zeilen zählen nicht zu den offenen Uploads; delete während PUT gibt 404", async () => {
    const t = await setup();
    const { token } = await t.mint("draft");
    const start = () =>
      t.call(token, "upload_media_start", { type: "video", filename: "x.mp4", size: MP4.length });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await start()).data.uploadId);
    expect((await start()).data.error).toBe("too_many_pending");
    t.db
      .update(media)
      .set({ createdAt: new Date(Date.now() - 20 * 60_000) })
      .where(eq(media.id, ids[0]!))
      .run();
    const fresh = await start();
    expect(fresh.isError).toBe(false);
    // Datei verschwindet (delete_media) mitten im PUT: 404 statt 500
    const body = new ReadableStream<Uint8Array>({
      async start(ctrl) {
        ctrl.enqueue(MP4.subarray(0, 8));
        await new Promise((r) => setTimeout(r, 100));
        await rm(join(uploadDir(env), fresh.data.uploadId), { force: true });
        ctrl.enqueue(MP4.subarray(8));
        ctrl.close();
      },
    });
    const res = await t.app.request(
      new URL(fresh.data.uploadUrl).pathname,
      {
        method: "PUT",
        headers: {
          "x-forwarded-for": "203.0.113.9",
          authorization: `Bearer ${token}`,
          "content-length": String(MP4.length),
        },
        body,
        duplex: "half",
      } as RequestInit,
      SOCKET,
    );
    expect(res.status).toBe(404);
  }, 30_000);

  it("list_collections zeigt nur Sammlungen des Besitzers", async () => {
    const t = await setup();
    const { token } = await t.mint("read");
    const now = new Date();
    t.db
      .insert(owner)
      .values({ id: "o2", name: "X", email: "x@example.org", createdAt: now })
      .run();
    t.db
      .insert(collection)
      .values({
        id: "c2",
        ownerId: "o2",
        publicId: "aaaaaaaaaaaaaaaa",
        title: "Fremd",
        createdAt: now,
        updatedAt: now,
      })
      .run();
    expect((await t.call(token, "list_collections")).data.items).toEqual([]);
  });

  it("großer Upload: start, PUT (einmalig, genaue Länge, nur eigener Schlüssel), finish", async () => {
    const t = await setup();
    const a = await t.mint("draft");
    const b = await t.mint("draft");
    const start = await t.call(a.token, "upload_media_start", {
      type: "video",
      filename: "Clip.mp4",
      size: MP4.length,
    });
    const { uploadId, uploadUrl } = start.data;
    const path = new URL(uploadUrl).pathname;
    expect(uploadUrl).toBe(`${ORIGIN}/mcp/uploads/${uploadId}`);
    expect((await t.call(a.token, "upload_media_finish", { uploadId })).data.error).toBe(
      "upload_incomplete",
    );
    expect((await t.put(null, path, MP4)).status).toBe(401);
    expect((await t.put(b.token, path, MP4)).status).toBe(404);
    expect((await t.put(a.token, path, Buffer.concat([MP4, MP4]))).status).toBe(400);
    const put = await t.put(a.token, path, MP4);
    expect(put.status).toBe(200);
    expect((await t.put(a.token, path, MP4)).status).toBe(409);
    const fin = await t.call(a.token, "upload_media_finish", {
      uploadId,
      title: "Mein Clip",
      tags: ["a"],
    });
    expect(fin.data).toMatchObject({ status: "processing", visibility: "private" });
    const m = t.db.select().from(media).where(eq(media.id, uploadId)).get()!;
    expect(m).toMatchObject({ title: "Mein Clip", createdVia: "ai", status: "processing" });
    expect(t.db.select().from(job).where(eq(job.mediaId, uploadId)).all()).toHaveLength(1);
    // falsche Bytes zum Typ: abgelehnt und Zeile weg; zu groß angekündigt: abgelehnt
    const s2 = await t.call(a.token, "upload_media_start", {
      type: "image",
      filename: "x.png",
      size: MP4.length,
    });
    const bad = await t.put(a.token, new URL(s2.data.uploadUrl).pathname, MP4);
    expect(bad.status).toBe(400);
    expect(t.db.select().from(media).where(eq(media.id, s2.data.uploadId)).get()).toBeUndefined();
    expect(
      (
        await t.call(a.token, "upload_media_start", {
          type: "video",
          filename: "x.mp4",
          size: 2 * 1024 * 1024,
        })
      ).data.error,
    ).toBe("too_large");
    // abgelaufene Adresse
    const s3 = await t.call(a.token, "upload_media_start", {
      type: "video",
      filename: "y.mp4",
      size: MP4.length,
    });
    t.db
      .update(media)
      .set({ createdAt: new Date(Date.now() - 20 * 60_000) })
      .where(eq(media.id, s3.data.uploadId))
      .run();
    expect((await t.put(a.token, new URL(s3.data.uploadUrl).pathname, MP4)).status).toBe(404);
    // Lesestufe darf nicht hochladen
    const r = await t.mint("read");
    expect((await t.put(r.token, path, MP4)).status).toBe(403);
  });

  it("draft darf Entwürfe von KI ändern und löschen, fremde Beiträge nicht; Sichtbarkeit nie", async () => {
    const t = await setup();
    const { token, id: tokenId } = await t.mint("draft");
    const mine = t.add({ createdVia: "ai", createdByTokenId: tokenId, title: "KI" });
    const theirs = t.add({ title: "Meiner", visibility: "public" });
    expect(
      (await t.call(token, "update_draft_metadata", { id: mine, title: "Neu", tags: ["x"] })).data
        .title,
    ).toBe("Neu");
    const no = await t.call(token, "update_draft_metadata", { id: theirs, title: "Hack" });
    expect(no.data.error).toBe("not_a_draft");
    expect(
      (await t.call(token, "update_draft_metadata", { id: mine, visibility: "public" })).isError,
    ).toBe(true);
    expect((await t.call(token, "update_draft_metadata", { id: mine })).isError).toBe(true);
    expect(t.db.select().from(media).where(eq(media.id, theirs)).get()!.title).toBe("Meiner");
    expect((await t.call(token, "delete_media", { id: theirs, confirm: true })).data.error).toBe(
      "not_a_draft",
    );
    expect((await t.call(token, "delete_media", { id: mine })).isError).toBe(true);
    expect((await t.call(token, "delete_media", { id: mine, confirm: true })).data).toEqual({
      deleted: true,
    });
    expect(t.db.select().from(media).where(eq(media.id, mine)).get()).toBeUndefined();
    const log = t.db.select().from(aiActivity).all();
    expect(log.some((l) => l.tool === "delete_media" && l.result === "denied")).toBe(true);
  });

  it("Sammlungen: draft nur mit KI-Entwürfen und privaten Sammlungen", async () => {
    const t = await setup();
    const { token, id: tokenId } = await t.mint("draft");
    const mine = t.add({ createdVia: "ai", createdByTokenId: tokenId });
    const theirs = t.add({ visibility: "public" });
    const col = (await t.call(token, "create_collection", { title: "Satz" })).data;
    expect(col.visibility).toBe("private");
    expect(
      (await t.call(token, "add_to_collection", { collectionId: col.id, mediaId: mine })).data,
    ).toEqual({ added: true });
    expect(
      (await t.call(token, "add_to_collection", { collectionId: col.id, mediaId: mine })).data,
    ).toEqual({ added: false });
    expect(
      (await t.call(token, "add_to_collection", { collectionId: col.id, mediaId: theirs })).data
        .error,
    ).toBe("not_a_draft");
    expect((await t.call(token, "get_collection", { id: col.id })).data.items).toHaveLength(1);
    expect(
      (await t.call(token, "remove_from_collection", { collectionId: col.id, mediaId: mine })).data,
    ).toEqual({ removed: true });
  });
});

describe("Veröffentlichen und Lesen", () => {
  it("publish darf veröffentlichen, ändern, löschen; Passwort-Beiträge bleiben", async () => {
    const t = await setup();
    const { token, id: tokenId } = await t.mint("publish");
    const draft = t.add({ createdVia: "ai", createdByTokenId: tokenId });
    const pw = t.add({ visibility: "password", passwordHash: "hash" });
    const own = t.add({ title: "Eigen", visibility: "public" });
    expect(
      (await t.call(token, "publish_media", { id: draft, visibility: "unlisted" })).data.visibility,
    ).toBe("unlisted");
    expect(
      (await t.call(token, "publish_media", { id: pw, visibility: "public" })).data.error,
    ).toBe("password_protected");
    expect(
      (await t.call(token, "update_media_metadata", { id: own, title: "Neu" })).data.title,
    ).toBe("Neu");
    expect((await t.call(token, "get_media", { id: pw })).data).toMatchObject({
      hasPassword: true,
    });
    expect(JSON.stringify((await t.call(token, "get_media", { id: pw })).data)).not.toContain(
      "hash",
    );
    expect((await t.call(token, "delete_media", { id: own, confirm: true })).data).toEqual({
      deleted: true,
    });
    const n = (await t.call(token, "create_note", { text: "weg" })).data;
    expect((await t.call(token, "delete_note", { id: n.id })).data).toEqual({ deleted: true });
  });

  it("Leselisten, Filter, Statistik, Suche", async () => {
    const t = await setup();
    const { token } = await t.mint("read");
    t.add({ title: "Alpha Reise", visibility: "public" });
    t.add({ createdVia: "ai", title: "Entwurf" });
    const all = await t.call(token, "list_media", { limit: 1 });
    expect(all.data.items).toHaveLength(1);
    expect(all.data.nextCursor).toBeTruthy();
    expect((await t.call(token, "list_media", { createdVia: "ai" })).data.items).toHaveLength(1);
    expect((await t.call(token, "list_media", { limit: 51 })).isError).toBe(true);
    expect((await t.call(token, "list_media", { cursor: "kaputt" })).isError).toBe(true);
    expect((await t.call(token, "get_stats", { days: 7 })).data.total).toEqual({
      views: 0,
      plays: 0,
    });
    expect((await t.call(token, "search", { q: "Reise" })).data.items).toBeDefined();
    expect((await t.call(token, "list_notes")).data.items).toEqual([]);
    expect((await t.call(token, "list_collections")).data.items).toEqual([]);
  });
});

describe("Oberfläche und Wartung", () => {
  it("Verwaltungsliste: createdBy, draft, Filter, Zähler; Sammelaktionen nur für KI-Entwürfe", async () => {
    const t = await setup();
    const { id: tokenId } = await t.mint("draft");
    const a = t.add({ createdVia: "ai", createdByTokenId: tokenId });
    const b = t.add({ createdVia: "ai", createdByTokenId: tokenId });
    const user = t.add({ title: "Eigen" });
    const list = await (await t.req("GET", "/api/media?created_via=ai", undefined, true)).json();
    expect(list.items).toHaveLength(2);
    expect(list.draftCount).toBe(2);
    expect(list.items[0]).toMatchObject({
      createdVia: "ai",
      draft: true,
      createdBy: { via: "ai", tokenName: "Test" },
    });
    expect((await (await t.admin("GET", "/api/settings/ai")).json()).aiDrafts).toBe(2);
    const pub = await t.admin("POST", "/api/media/bulk", { action: "publish", ids: [a, user] });
    expect(await pub.json()).toEqual({ done: 1, skipped: 1 });
    expect(t.db.select().from(media).where(eq(media.id, a)).get()!.visibility).toBe("public");
    expect(t.db.select().from(media).where(eq(media.id, user)).get()!.visibility).toBe("private"); // unverändert
    const del = await t.admin("POST", "/api/media/bulk", { action: "discard", all: true });
    expect(await del.json()).toEqual({ done: 1, skipped: 0 }); // a ist veröffentlicht, nur b ist noch Entwurf
    expect(t.db.select().from(media).where(eq(media.id, b)).get()).toBeUndefined();
    expect(t.db.select().from(media).where(eq(media.id, user)).get()).toBeDefined();
    expect((await t.admin("POST", "/api/media/bulk", { action: "discard" })).status).toBe(400);
  });

  it("Aktivitätsprotokoll: höchstens 20, Bereinigung nach 90 Tagen", async () => {
    const t = await setup();
    const { token, id } = await t.mint("read");
    for (let i = 0; i < 25; i++) await t.call(token, "get_profile", { x: 1 }); // Fehlaufrufe werden protokolliert, Lesen nicht
    const act = (await (await t.admin("GET", "/api/settings/ai/activity")).json()).items;
    expect(act).toHaveLength(20);
    expect(act[0]).toMatchObject({
      tool: "get_profile",
      result: "error",
      tokenName: "Test",
      meta: { reason: "invalid_arguments" },
    });
    t.db
      .update(aiActivity)
      .set({ at: new Date(Date.now() - 91 * 86_400_000) })
      .run();
    t.db
      .update(aiToken)
      .set({ revokedAt: new Date(Date.now() - 91 * 86_400_000) })
      .where(eq(aiToken.id, id))
      .run();
    expect(purgeAi(t.db)).toBeGreaterThan(0);
    expect(t.db.select().from(aiToken).all()).toHaveLength(0);
    expect(t.db.select().from(aiActivity).all()).toHaveLength(0);
  });
});
