import { createReadStream } from "node:fs";
import { stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { Hono } from "hono";
import { z } from "zod";
import type { Env } from "@hysocial/config";
import type { ObjectStore } from "@hysocial/storage";
import {
  BackupBusyError,
  backupTarget,
  backupTime,
  listBackupFiles,
  listBackups,
  readStatus,
  type Db,
} from "@hysocial/db";
import { bad, claim, parse } from "./http.ts";
import { mediaViews, type Vars } from "./media/shared.ts";
import {
  checkEndpoint,
  classify,
  createStore,
  listS3,
  loadTarget,
  nameFromStamp,
  normalizePrefix,
  runConfiguredBackup,
  sealSecret,
  stampOf,
  storedS3,
  targetView,
  testStore,
  type S3Settings,
  type StoreFactory,
  type TargetEnv,
} from "./backup-target.ts";
import { headerReauth, type createReauth } from "./reauth.ts";
import type { SessionEnv } from "./session.ts";

export type BackupEnv = SessionEnv &
  Pick<Env, "APP_URL" | "DATA_DIR" | "CONFIG_KEY"> &
  Partial<Pick<Env, "BACKUP_KEEP" | "BACKUP_S3_ALLOW_PRIVATE">>;

const NO_STORE = { "cache-control": "no-store" };
const TESTS_PER_MINUTE = 20;
const LOCATION = z.enum(["server", "s3"]);

const s3Body = z.strictObject({
  target: z.literal("s3"),
  endpoint: z.string().trim().min(1).max(500),
  region: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{1,64}$/)
    .default("us-east-1"),
  bucket: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{1,62}$/),
  prefix: z.string().max(200).default(""),
  accessKey: z
    .string()
    .trim()
    .min(1)
    .max(256)
    .regex(/^[\x21-\x7e]+$/),
  // Fehlt es, gilt das gespeicherte (nur bei unverändertem Endpunkt und Access Key).
  secret: z.string().min(1).max(512).optional(),
});
const putBody = z.union([z.strictObject({ target: z.literal("local") }), s3Body]);
const testBody = s3Body.omit({ target: true });

/** Sicherungen: Liste je Ort, Lauf, Download, Löschen und das Sicherungsziel (Server oder S3). */
export function backupRoutes(
  env: BackupEnv,
  db: Db,
  reauth: ReturnType<typeof createReauth>,
  make: StoreFactory = createStore,
) {
  const r = new Hono<Vars>();
  const { authed } = mediaViews(env, db);
  const gate = headerReauth(reauth);
  const dir = join(env.DATA_DIR, "backups");
  const keep = env.BACKUP_KEEP ?? 7;
  const tenv: TargetEnv = env;
  const allowPrivate = env.BACKUP_S3_ALLOW_PRIVATE === true;

  // ---------- Altbestand (nur Server) ----------

  r.get("/backup/status", authed, (c) =>
    c.json({ keep, items: listBackups(dir), last: readStatus(dir) }),
  );

  r.post("/backup/run", authed, async (c) => {
    if (keep < 1) return c.json({ error: "disabled" }, 409);
    try {
      const { createdAt, sizeBytes, location } = await runConfiguredBackup(tenv, db, keep, make);
      return c.json({ item: { createdAt, sizeBytes }, location });
    } catch (e) {
      if (e instanceof BackupBusyError) return c.json({ error: "busy" }, 409);
      console.error("Backup fehlgeschlagen:", e instanceof Error ? e.name : "unbekannt");
      return c.json({ error: "backup_failed" }, 500);
    }
  });

  // ---------- Liste, Download, Löschen ----------

  /** S3-Zugang aus den gespeicherten Angaben; Fehlergrund statt Ausnahme (die Liste soll den Server-Teil trotzdem zeigen). */
  async function s3Access(): Promise<
    { cfg: S3Settings; store: ObjectStore } | { error: string } | null
  > {
    const cfg = storedS3(env, loadTarget(db));
    if (!cfg) return null;
    const ep = await checkEndpoint(cfg.endpoint, allowPrivate);
    return ep.ok
      ? { cfg, store: make({ ...cfg, endpoint: ep.endpoint }, true, allowPrivate) }
      : { error: ep.error };
  }

  r.get("/backups", authed, async (c) => {
    const items: { id: string; location: "server" | "s3"; createdAt: string; sizeBytes: number }[] =
      listBackupFiles(dir).map((f) => ({
        id: stampOf(f.name),
        location: "server",
        createdAt: f.createdAt,
        sizeBytes: f.sizeBytes,
      }));
    let s3Error: string | null = null;
    const a = await s3Access();
    if (a && "error" in a) s3Error = a.error;
    else if (a)
      try {
        for (const o of await listS3(a.store, a.cfg.prefix))
          items.push({
            id: stampOf(o.name),
            location: "s3",
            createdAt: backupTime(o.name)!.toISOString(),
            sizeBytes: o.sizeBytes,
          });
      } catch (e) {
        s3Error = classify(e);
      }
    items.sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    return c.json({ keep, target: loadTarget(db).target, items, last: readStatus(dir), s3Error });
  });

  /** Ort und Kennung aus dem Pfad; die Dateinamen entstehen nur aus der geprüften Kennung, nie aus Nutzertext. */
  const addressed = (location: string, stamp: string) => {
    const loc = LOCATION.safeParse(location);
    const name = nameFromStamp(stamp);
    return loc.success && name ? { location: loc.data, name } : null;
  };
  const gone = (c: Parameters<typeof bad>[0]) => c.json({ error: "not_found" }, 404, NO_STORE);

  // Eine Sicherung enthält alle Daten samt Passwort-Hashes: wie der Export nur nach Re-Auth.
  r.get("/backups/:location/:stamp/download", authed, async (c) => {
    const refused = await gate(c);
    if (refused) return refused;
    const t = addressed(c.req.param("location"), c.req.param("stamp"));
    if (!t) return gone(c);
    const headers = {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${t.name}"`,
      "x-content-type-options": "nosniff",
      ...NO_STORE,
    };
    if (t.location === "server") {
      const file = join(dir, t.name);
      const st = await stat(file).catch(() => null);
      if (!st?.isFile()) return gone(c);
      return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
        headers: { ...headers, "content-length": String(st.size) },
      });
    }
    const a = await s3Access();
    if (!a || "error" in a) return gone(c);
    try {
      const got = await a.store.get(a.cfg.prefix + t.name);
      if (!got) return gone(c);
      return new Response(Readable.toWeb(got.stream) as ReadableStream, { headers });
    } catch (e) {
      return c.json({ error: "s3", reason: classify(e) }, 502, NO_STORE);
    }
  });

  r.delete("/backups/:location/:stamp", authed, async (c) => {
    const refused = await gate(c);
    if (refused) return refused;
    const t = addressed(c.req.param("location"), c.req.param("stamp"));
    if (!t) return gone(c);
    if (t.location === "server") {
      try {
        await unlink(join(dir, t.name));
      } catch {
        return gone(c);
      }
      return c.body(null, 204);
    }
    const a = await s3Access();
    if (!a || "error" in a) return gone(c);
    try {
      if (!(await listS3(a.store, a.cfg.prefix)).some((o) => o.name === t.name)) return gone(c);
      await a.store.delete(a.cfg.prefix + t.name);
    } catch (e) {
      return c.json({ error: "s3", reason: classify(e) }, 502, NO_STORE);
    }
    return c.body(null, 204);
  });

  // ---------- Sicherungsziel ----------

  r.get("/settings/backup", authed, (c) => c.json(targetView(loadTarget(db)), 200, NO_STORE));

  /**
   * Eingaben zu einem vollständigen Zugang: ohne neues Geheimnis gilt das gespeicherte, aber nur bei unverändertem
   * Endpunkt und Access Key (sonst ginge es an eine neue Adresse). Fehlerantwort oder Zugang.
   */
  async function resolve(c: Parameters<typeof bad>[0], b: z.infer<typeof testBody>) {
    const prefix = normalizePrefix(b.prefix);
    const ep = await checkEndpoint(b.endpoint, allowPrivate);
    if (prefix === null)
      return { res: c.json({ error: "invalid", reason: "prefix_invalid" }, 400) };
    if (!ep.ok && ep.error !== "dns")
      return { res: c.json({ error: "invalid", reason: ep.error }, 400) };
    const old = loadTarget(db);
    const same = ep.ok && ep.endpoint === old.endpoint && b.accessKey === old.accessKey;
    const secret = b.secret ?? (same ? storedS3(env, old)?.secret : undefined);
    if (!secret) return { res: c.json({ error: "secret_required" }, 400) };
    const cfg: S3Settings = {
      endpoint: ep.ok ? ep.endpoint : b.endpoint,
      region: b.region,
      bucket: b.bucket,
      prefix,
      accessKey: b.accessKey,
      secret,
    };
    return { cfg, dns: !ep.ok, newSecret: b.secret !== undefined };
  }

  const probe = async (cfg: S3Settings, dns: boolean) =>
    dns
      ? ({ ok: false, reason: "dns" } as const)
      : testStore(make(cfg, true, allowPrivate), cfg.prefix);

  r.post("/settings/backup/test", authed, async (c) => {
    const body = await parse(c, testBody);
    if (!body) return bad(c);
    const r1 = await resolve(c, body);
    if ("res" in r1) return r1.res;
    const limited = claim(c, db, [["backup:test", TESTS_PER_MINUTE]], 60_000);
    if (limited) return limited;
    return c.json(await probe(r1.cfg, r1.dns), 200, NO_STORE);
  });

  r.put("/settings/backup", authed, async (c) => {
    const body = await parse(c, putBody);
    if (!body) return bad(c);
    const save = (v: Partial<typeof backupTarget.$inferInsert>) => {
      const now = new Date();
      db.insert(backupTarget)
        .values({ id: 1, ...v, updatedAt: now })
        .onConflictDoUpdate({ target: backupTarget.id, set: { ...v, updatedAt: now } })
        .run();
    };
    // Zurück auf den Server: die S3-Angaben bleiben gespeichert (die Liste zeigt dort vorhandene Sicherungen weiter).
    // Jede Änderung des Ziels (auch zurück auf den Server) braucht wie Export und Import eine Bestätigung mit dem Passwort.
    const refused = await gate(c);
    if (refused) return refused;
    if (body.target === "local") {
      save({ target: "local" });
      return c.json(targetView(loadTarget(db)), 200, NO_STORE);
    }
    const r1 = await resolve(c, body);
    if ("res" in r1) return r1.res;
    const limited = claim(c, db, [["backup:test", TESTS_PER_MINUTE]], 60_000);
    if (limited) return limited;
    // Speichern nur nach erfolgreichem Test genau dieser Werte.
    const result = await probe(r1.cfg, r1.dns);
    if (!result.ok) return c.json({ error: "test_failed", reason: result.reason }, 422, NO_STORE);
    save({
      target: "s3",
      endpoint: r1.cfg.endpoint,
      region: r1.cfg.region,
      bucket: r1.cfg.bucket,
      prefix: r1.cfg.prefix,
      accessKey: r1.cfg.accessKey,
      ...(r1.newSecret && { secretEnc: sealSecret(env.CONFIG_KEY, r1.cfg.secret) }),
    });
    return c.json(targetView(loadTarget(db)), 200, NO_STORE);
  });

  return r;
}
