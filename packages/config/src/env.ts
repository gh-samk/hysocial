import { join } from "node:path";
import { z } from "zod";

const bool = z.enum(["true", "false"]).transform((v) => v === "true");
const secret = z.string().min(16, "mindestens 16 Zeichen");

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("production"),
    APP_URL: z.url({ protocol: /^https?$/ }),
    SETUP_TOKEN: secret,
    METRICS_TOKEN: secret,
    SESSION_SECRET: secret,
    CONFIG_KEY: secret,
    // Instanz-Vertrag 2 (saas-instant, docs/eigene-app-anbinden.md): alle drei oder keine (sonst Abgleich aus, mit Warnung).
    ORGANISATION_TOKEN: z.string().min(32, "mindestens 32 Zeichen").optional(),
    ORGANISATION_SIGNING_KEY: z.string().min(32, "mindestens 32 Zeichen").optional(),
    ORGANISATION_NOTIFY_URL: z.url({ protocol: /^https?$/ }).optional(),
    DATA_DIR: z.string().min(1).default("/data"),
    DEFAULT_LOCALE: z.enum(["de", "en"]).default("de"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    COOKIE_SECURE: bool.default(true),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    SMTP_FROM: z.string().min(1).optional(),
    MEDIA_DIR: z.string().min(1).optional(),
    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
    S3_REGION: z.string().min(1).default("us-east-1"),
    S3_BUCKET: z.string().min(1).optional(),
    S3_ACCESS_KEY: z.string().min(1).optional(),
    S3_SECRET_KEY: z.string().min(1).optional(),
    MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(102_400).default(4096),
    MAX_IMPORT_MB: z.coerce.number().int().min(1).max(1_048_576).default(20_480),
    BACKUP_KEEP: z.coerce.number().int().min(0).max(365).default(7),
    // Sicherungsziel S3: Endpunkte in privaten Netzen (z. B. MinIO im Docker-Netz) nur auf ausdrücklichen Wunsch.
    BACKUP_S3_ALLOW_PRIVATE: bool.default(false),
  })
  // SMTP ganz oder gar nicht: ein halbes Setup würde den Mail-Reset still abschalten.
  .superRefine((v, ctx) => {
    for (const [a, b] of [
      ["SMTP_HOST", "SMTP_FROM"],
      ["SMTP_USER", "SMTP_PASS"],
    ] as const)
      if (Boolean(v[a]) !== Boolean(v[b]))
        ctx.addIssue({ code: "custom", path: [a], message: `${a} und ${b} nur zusammen setzen` });
    // S3 ganz oder gar nicht: ein halbes Setup soll beim Start scheitern, nicht beim ersten Upload.
    if (v.STORAGE_DRIVER === "s3")
      for (const k of ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY", "S3_SECRET_KEY"] as const)
        if (!v[k])
          ctx.addIssue({ code: "custom", path: [k], message: "bei STORAGE_DRIVER=s3 Pflicht" });
  })
  .transform((v) => ({ ...v, MEDIA_DIR: v.MEDIA_DIR ?? join(v.DATA_DIR, "media") }))
  // Ein halber Vertrag schaltet den Abgleich mit saas-instant ab, laut, aber ohne Absturz (sonst droht eine Startschleife).
  .transform((v) => {
    const hub = [v.ORGANISATION_TOKEN, v.ORGANISATION_SIGNING_KEY, v.ORGANISATION_NOTIFY_URL];
    if (!hub.some(Boolean) || hub.every(Boolean)) return v;
    console.warn(
      "WARNUNG: ORGANISATION_TOKEN, ORGANISATION_SIGNING_KEY und ORGANISATION_NOTIFY_URL nur zusammen gesetzt: der Abgleich der Organisationsdaten mit saas-instant ist AUSGESCHALTET.",
    );
    return {
      ...v,
      ORGANISATION_TOKEN: undefined,
      ORGANISATION_SIGNING_KEY: undefined,
      ORGANISATION_NOTIFY_URL: undefined,
    };
  });

export type Env = z.infer<typeof schema>;

/** Wirft einen Fehler mit allen fehlenden/ungültigen Variablen (nie mit deren Werten). */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  // Leere Strings (z. B. ungesetzte Compose-Variablen) zählen als nicht gesetzt.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ""));
  const result = schema.safeParse(cleaned);
  if (result.success) return result.data;
  const lines = result.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
  throw new Error(`Ungültige Konfiguration:\n${lines.join("\n")}`);
}
