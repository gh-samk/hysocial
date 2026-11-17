import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { sql, max } from "drizzle-orm";
import type { Env } from "@hysocial/config";
import { session, type Db } from "@hysocial/db";
import pkg from "../package.json" with { type: "json" };
import { authRoutes, type AuthEnv } from "./auth.ts";
import type { SendMail } from "./mail.ts";
import { createChallengeStore } from "./passkey.ts";
import { safeEqual } from "./safe-equal.ts";
import { setupRoutes, type SetupEnv } from "./setup.ts";
import { needsSetup } from "./setup-token.ts";

export type AppEnv = Pick<Env, "METRICS_TOKEN"> & AuthEnv & SetupEnv;

export function createApp(env: AppEnv, db: Db, opts: { sendMail?: SendMail } = {}) {
  const app = new Hono();
  const origin = new URL(env.APP_URL).origin;
  const challenges = createChallengeStore();

  app.onError((err, c) => {
    console.error("Unbehandelter Fehler:", err.name); // nie err.message/Body: könnte Geheimnisse enthalten
    return c.json({ error: "server" }, 500);
  });

  // CSRF, Teil 1: zustandsändernde Anfragen müssen vom eigenen Ursprung kommen (Browser senden Origin immer bei POST/PUT).
  app.use(
    "/api/*",
    bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "too_large" }, 413) }),
  );
  app.use("/api/*", async (c, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method) && c.req.header("origin") !== origin) {
      return c.json({ error: "csrf" }, 403);
    }
    await next();
  });

  app.get("/api/health", (c) => c.json({ status: "ok" }));

  app.get("/api/setup-status", (c) => c.json({ benoetigtSetup: needsSetup(db) }));

  app.get("/api/metrics", (c) => {
    const match = /^Bearer (.+)$/i.exec(c.req.header("authorization") ?? "");
    if (!match?.[1] || !safeEqual(env.METRICS_TOKEN, match[1])) {
      return c.json({ error: "unauthorized" }, 401, { "WWW-Authenticate": "Bearer" });
    }
    let datenbank = "erreichbar";
    let letzteAnmeldungAm: string | null = null;
    try {
      db.run(sql`select 1`);
      const last = db
        .select({ at: max(session.createdAt) })
        .from(session)
        .get()?.at;
      letzteAnmeldungAm = last ? new Date(last).toISOString() : null;
    } catch {
      datenbank = "gestoert";
    }
    return c.json({
      datenbank,
      aktivePersonen: null,
      kreise: null,
      letzterEintragAm: null,
      letzteAnmeldungAm,
      appVersion: pkg.version,
      organisationsnameStimmt: null,
    });
  });

  app.route("/api/auth", authRoutes(env, db, challenges, opts.sendMail));
  app.route("/api/setup", setupRoutes(env, db, challenges));

  return app;
}
