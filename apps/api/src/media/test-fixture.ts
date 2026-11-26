import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { media, owner } from "@hysocial/db";
import { localStorage } from "@hysocial/storage";
import { createApp } from "../app.ts";
import { createOwner, env, ORIGIN, setup } from "../test-helpers.ts";
import { publicId } from "./domain.ts";

/** Besitzer, App mit Storage, HTTP-Helfer (öffentlich/Verwaltung) und Medien-Anlage für API-Tests. */
export async function fixture() {
  const t = setup();
  const o = await createOwner(t);
  const ownerId = t.db.select().from(owner).get()!.id;
  const storage = localStorage(mkdtempSync(join(tmpdir(), "hy-s-")));
  const app = createApp(env, t.db, { storage });
  const req = (method: string, path: string, body?: unknown, admin = false, ip = "203.0.113.7") =>
    app.request(
      path,
      {
        method,
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          "x-forwarded-for": ip,
          ...(admin ? { cookie: o.cookie, "x-csrf-token": o.csrf } : {}),
        },
        body: body === undefined || method === "GET" ? undefined : JSON.stringify(body),
      },
      { incoming: { socket: { remoteAddress: "10.0.0.2" } } },
    );
  const patch = (id: string, body: unknown) => req("PATCH", `/api/media/${id}`, body, true);
  const add = (over: Partial<typeof media.$inferInsert> = {}) => {
    const id = crypto.randomUUID();
    const at = new Date();
    t.db
      .insert(media)
      .values({
        id,
        ownerId,
        publicId: publicId(),
        type: "image",
        title: "Alpha",
        visibility: "private",
        status: "ready",
        createdAt: at,
        updatedAt: at,
        ...over,
      })
      .run();
    return id;
  };
  return { ...t, app, req, patch, add, ownerId, storage, cookie: o.cookie, csrf: o.csrf };
}
