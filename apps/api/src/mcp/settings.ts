import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { aiActivity, aiScopes, aiToken, instanceProfile, media, type Db } from "@hysocial/db";
import { bad, parse } from "../http.ts";
import type { MediaRoutesEnv } from "../media/routes.ts";
import { mediaViews, UUID, type Vars } from "../media/shared.ts";
import { headerReauth, type createReauth } from "../reauth.ts";
import { loadSite } from "../share/profile.ts";
import { aiEnabled, newToken, tokenStatus, type AiToken } from "./tokens.ts";

export const TOKEN_NAME_MAX = 60;
export const ACTIVE_TOKENS_MAX = 10;
export const ACTIVITY_SHOWN = 20;
const DAY = 86_400_000;

const createBody = z.strictObject({
  name: z.string().trim().min(1).max(TOKEN_NAME_MAX),
  scope: z.enum(aiScopes),
  expiresInDays: z.union([z.literal(30), z.literal(90), z.literal(365), z.null()]),
});

const tokenView = (t: AiToken) => ({
  id: t.id,
  name: t.name,
  scope: t.scope,
  last4: t.last4,
  status: tokenStatus(t),
  createdAt: t.createdAt,
  expiresAt: t.expiresAt,
  lastUsedAt: t.lastUsedAt,
  revokedAt: t.revokedAt,
});

/** Einstellungen zum KI-Zugang (Session + CSRF); ein Schlüssel entsteht nur nach erneuter Passwortabfrage. */
export function aiSettingsRoutes(
  env: MediaRoutesEnv,
  db: Db,
  reauth: ReturnType<typeof createReauth>,
) {
  const r = new Hono<Vars>();
  const { authed } = mediaViews(env, db);
  const gate = headerReauth(reauth);

  /** Entwürfe von KI (privat, von einem Agenten angelegt) für den Zähler im Dashboard. */
  const aiDrafts = () =>
    db
      .select({ n: sql<number>`count(*)` })
      .from(media)
      .where(and(eq(media.createdVia, "ai"), eq(media.visibility, "private")))
      .get()!.n;
  const state = () => ({ enabled: aiEnabled(db), aiDrafts: aiDrafts() });

  r.get("/settings/ai", authed, (c) => c.json(state()));

  r.patch("/settings/ai", authed, async (c) => {
    const body = await parse(c, z.strictObject({ enabled: z.boolean() }));
    if (!body) return bad(c);
    const values = { aiEnabled: body.enabled, updatedAt: new Date() };
    db.insert(instanceProfile)
      .values({ id: 1, ownerId: c.get("ownerId"), title: loadSite(db).title, ...values })
      .onConflictDoUpdate({ target: instanceProfile.id, set: values })
      .run();
    return c.json(state());
  });

  r.get("/settings/ai/tokens", authed, (c) =>
    c.json({
      items: db
        .select()
        .from(aiToken)
        .orderBy(desc(aiToken.createdAt), desc(aiToken.id))
        .all()
        .map(tokenView),
    }),
  );

  r.post("/settings/ai/tokens", authed, async (c) => {
    const body = await parse(c, createBody);
    if (!body) return bad(c);
    const refused = await gate(c);
    if (refused) return refused;
    const now = Date.now();
    const active = db
      .select()
      .from(aiToken)
      .all()
      .filter((t) => tokenStatus(t, now) === "active").length;
    if (active >= ACTIVE_TOKENS_MAX) return c.json({ error: "too_many_tokens" }, 409);
    const t = newToken();
    const row = db
      .insert(aiToken)
      .values({
        id: randomUUID(),
        ownerId: c.get("ownerId"),
        name: body.name,
        tokenHash: t.hash,
        last4: t.last4,
        scope: body.scope,
        createdAt: new Date(now),
        expiresAt: body.expiresInDays === null ? null : new Date(now + body.expiresInDays * DAY),
      })
      .returning()
      .get();
    // Der Klartext steht genau einmal in dieser Antwort; danach ist er nirgends mehr abrufbar.
    return c.json({ ...tokenView(row), token: t.plain }, 201);
  });

  r.delete("/settings/ai/tokens/:id", authed, (c: Context<Vars>) => {
    const id = c.req.param("id") ?? "";
    const row = UUID.test(id)
      ? db.select().from(aiToken).where(eq(aiToken.id, id)).get()
      : undefined;
    if (!row) return c.json({ error: "not_found" }, 404);
    db.update(aiToken)
      .set({ revokedAt: row.revokedAt ?? new Date() })
      .where(and(eq(aiToken.id, id), isNull(aiToken.revokedAt)))
      .run();
    return c.body(null, 204);
  });

  r.get("/settings/ai/activity", authed, (c) =>
    c.json({
      items: db
        .select({
          id: aiActivity.id,
          at: aiActivity.at,
          tool: aiActivity.tool,
          result: aiActivity.result,
          meta: aiActivity.meta,
          tokenId: aiActivity.tokenId,
          tokenName: aiToken.name,
        })
        .from(aiActivity)
        .innerJoin(aiToken, eq(aiToken.id, aiActivity.tokenId))
        .orderBy(desc(aiActivity.at), desc(aiActivity.id))
        .limit(ACTIVITY_SHOWN)
        .all()
        .map((a) => ({ ...a, meta: JSON.parse(a.meta) as unknown })),
    }),
  );

  return r;
}
