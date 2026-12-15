import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { eq, sql, max } from "drizzle-orm";
import type { Env } from "@hysocial/config";
import { media, session, type Db } from "@hysocial/db";
import type { Storage } from "@hysocial/storage";
import pkg from "../package.json" with { type: "json" };
import { backupRoutes } from "./backup.ts";
import type { StoreFactory } from "./backup-target.ts";
import { authRoutes, type AuthEnv } from "./auth.ts";
import { IMPORT_PATH, opsRoutes } from "./ops/routes.ts";
import { createAuthGate, createReauth } from "./reauth.ts";
import { collectionRoutes } from "./collections.ts";
import { fileRoutes } from "./media/files.ts";
import { mediaRoutes, POSTER_PATH } from "./media/routes.ts";
import { aiSettingsRoutes } from "./mcp/settings.ts";
import { MCP_PATH, mcpRoutes } from "./mcp/server.ts";
import { notesRoutes } from "./notes.ts";
import { overviewRoutes } from "./overview.ts";
import { publicFeedRoutes } from "./public-feed.ts";
import { activePersons } from "./ops/domain.ts";
import { feedRoutes } from "./share/feed.ts";
import { oembedRoutes } from "./share/oembed.ts";
import { AVATAR_PATH, COVER_PATH, profileRoutes } from "./share/profile.ts";
import { createHubNotify, type HubEnv, type HubNotify } from "./hub-notify.ts";
import { ORGANISATION_PATH, OrganisationUnreadable, organisationRoutes } from "./organisation.ts";
import type { SendMail } from "./mail.ts";
import { createChallengeStore } from "./passkey.ts";
import { initRateLimit } from "./rate-limit.ts";
import { safeEqual } from "./safe-equal.ts";
import { createStats, statsRoutes } from "./stats.ts";
import { uploadRoutes, UPLOAD_PATH, type UploadsEnv } from "./uploads.ts";
import { setupRoutes, type SetupEnv } from "./setup.ts";
import { needsSetup } from "./setup-token.ts";

export type AppEnv = Pick<Env, "METRICS_TOKEN" | "CONFIG_KEY"> &
  AuthEnv &
  SetupEnv &
  UploadsEnv &
  HubEnv &
  Partial<Pick<Env, "BACKUP_KEEP" | "BACKUP_S3_ALLOW_PRIVATE">>;

export function createApp(
  env: AppEnv,
  db: Db,
  opts: {
    sendMail?: SendMail;
    storage?: Storage;
    backupStore?: StoreFactory;
    /** Änderungsmeldung an saas-instant; index.ts reicht seine Instanz herein, um sie beim Start fortzusetzen. */
    hub?: HubNotify;
  } = {},
) {
  initRateLimit(env.SESSION_SECRET);
  const app = new Hono();
  const origin = new URL(env.APP_URL).origin;
  const challenges = createChallengeStore();
  const stats = createStats(db);
  const gate = createAuthGate(db); // eine Instanz für Login, Re-Auth, Export und Import: Zähler und Deckel gelten gemeinsam
  const reauth = createReauth(db, gate);
  const hub = opts.hub ?? createHubNotify(env, db);

  app.onError((err, c) => {
    if (err instanceof OrganisationUnreadable) {
      console.error("Organisationsdatensatz nicht lesbar: nichts wird überschrieben");
      return c.json({ error: "unavailable" }, 503);
    }
    console.error("Unbehandelter Fehler:", err.name); // nie err.message/Body: könnte Geheimnisse enthalten
    return c.json({ error: "server" }, 500);
  });

  // Keine API-Antwort darf eingerahmt werden; die Datei-Route setzt ihre CSP selbst (default-src 'none'; sandbox).
  app.use("/api/*", async (c, next) => {
    await next();
    c.header("X-Frame-Options", "DENY");
    if (!c.res.headers.has("content-security-policy"))
      c.header("Content-Security-Policy", "frame-ancestors 'none'");
    // Antworten mit Sitzung (auth, media, Admin) nie zwischenspeichern; Dateien setzen ihre eigenen Header,
    // öffentliche Listen und oEmbed entscheidet der Aufrufer.
    if (
      !c.res.headers.has("cache-control") &&
      !/^\/api\/(files|public|oembed)(\/|$)/.test(c.req.path)
    )
      c.header("Cache-Control", "no-store");
  });

  // CSRF, Teil 1: zustandsändernde Anfragen müssen vom eigenen Ursprung kommen (Browser senden Origin immer bei POST/PUT).
  const smallBody = bodyLimit({
    maxSize: 64 * 1024,
    onError: (c) => c.json({ error: "too_large" }, 413),
  });
  // Nur die Upload-Route ist ausgenommen (eigenes Limit in uploads.ts); alles andere bleibt bei 64 KB.
  app.use("/api/*", (c, next) =>
    c.req.path === UPLOAD_PATH ||
    c.req.path === IMPORT_PATH ||
    c.req.path === AVATAR_PATH ||
    c.req.path === COVER_PATH ||
    POSTER_PATH.test(c.req.path) ||
    c.req.path.startsWith(`${UPLOAD_PATH}/`)
      ? next()
      : smallBody(c, next),
  );
  // Ausnahme nur für PUT /api/organisation: saas-instant schreibt ohne Browser (Origin fehlt) und nur mit Bearer-Token, die Sitzung gilt dort nie.
  app.use("/api/*", async (c, next) => {
    const hubWrite = c.req.method === "PUT" && c.req.path === ORGANISATION_PATH;
    if (
      !["GET", "HEAD", "OPTIONS"].includes(c.req.method) &&
      !hubWrite &&
      c.req.header("origin") !== origin
    ) {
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
    let letzterEintragAm: string | null = null;
    let aktivePersonen: number | null = null;
    try {
      db.run(sql`select 1`);
      const last = db
        .select({ at: max(session.createdAt) })
        .from(session)
        .get()?.at;
      letzteAnmeldungAm = last ? new Date(last).toISOString() : null;
      aktivePersonen = activePersons(last ? new Date(last) : null, new Date());
      const entry = db
        .select({ at: max(media.publishedAt) })
        .from(media)
        .where(eq(media.status, "ready"))
        .get()?.at;
      letzterEintragAm = entry ? new Date(entry).toISOString() : null;
    } catch {
      datenbank = "gestoert";
    }
    return c.json({
      datenbank,
      aktivePersonen,
      kreise: null,
      letzterEintragAm,
      letzteAnmeldungAm,
      appVersion: pkg.version,
      organisationsnameStimmt: null,
    });
  });

  app.route("/api/auth", authRoutes(env, db, challenges, opts.sendMail, gate));
  app.route("/api/setup", setupRoutes(env, db, challenges));
  app.route(UPLOAD_PATH, uploadRoutes(env, db));
  app.route("/api", collectionRoutes(env, db));
  app.route("/api", profileRoutes(env, db, opts.storage));
  app.route("/api", oembedRoutes(env, db));
  app.route("/api", feedRoutes(db));
  app.route("/api", notesRoutes(env, db));
  app.route("/api", overviewRoutes(env, db));
  app.route("/api", publicFeedRoutes(env, db));
  app.route("/api", statsRoutes(env, db, stats));
  app.route("/api", backupRoutes(env, db, reauth, opts.backupStore));
  app.route("/api", aiSettingsRoutes(env, db, reauth));
  app.route("/api", organisationRoutes(env, db, reauth, hub));
  if (opts.storage) {
    app.route("/api/files", fileRoutes(env, db, opts.storage, stats));
    app.route("/api", mediaRoutes(env, db, opts.storage));
    app.route("/api", opsRoutes(env, db, opts.storage, reauth, pkg.version));
    app.route(MCP_PATH, mcpRoutes(env, db, opts.storage, pkg.version));
  }

  return app;
}
