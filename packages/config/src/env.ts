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
    DATA_DIR: z.string().min(1).default("/data"),
    DEFAULT_LOCALE: z.enum(["de", "en"]).default("de"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    COOKIE_SECURE: bool.default(true),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    SMTP_FROM: z.string().min(1).optional(),
  })
  // SMTP ganz oder gar nicht: ein halbes Setup würde den Mail-Reset still abschalten.
  .superRefine((v, ctx) => {
    for (const [a, b] of [
      ["SMTP_HOST", "SMTP_FROM"],
      ["SMTP_USER", "SMTP_PASS"],
    ] as const)
      if (Boolean(v[a]) !== Boolean(v[b]))
        ctx.addIssue({ code: "custom", path: [a], message: `${a} und ${b} nur zusammen setzen` });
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
