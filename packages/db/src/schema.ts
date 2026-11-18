import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const ts = (name: string) => integer(name, { mode: "timestamp_ms" });

export const owner = sqliteTable("owner", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(), // kleingeschrieben gespeichert
  createdAt: ts("created_at").notNull(),
});

// type "password": secret = argon2id-Hash; type "passkey": secret = öffentlicher Schlüssel, externalId = Credential-ID.
export const credential = sqliteTable("credential", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => owner.id, { onDelete: "cascade" }),
  type: text("type", { enum: ["passkey", "password"] }).notNull(),
  externalId: text("external_id").unique(),
  secret: text("secret").notNull(),
  counter: integer("counter").notNull().default(0),
  label: text("label"),
  createdAt: ts("created_at").notNull(),
});

export const recoveryCode = sqliteTable("recovery_code", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => owner.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  usedAt: ts("used_at"),
  createdAt: ts("created_at").notNull(),
});

// id = Hash des Session-Tokens, nie das Token selbst.
export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => owner.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull(),
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [index("session_owner_idx").on(t.ownerId)],
);

// Genau eine Zeile (id = 1). ownerId ist erst nach dem Setup gesetzt.
export const setupState = sqliteTable("setup_state", {
  id: integer("id").primaryKey(),
  completedAt: ts("completed_at"),
  ownerId: text("owner_id").references(() => owner.id),
});

// id = Hash des Reset-Tokens; Einmalnutzung über usedAt.
export const passwordReset = sqliteTable("password_reset", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => owner.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: ts("created_at").notNull(),
});

// Feste Zeitfenster pro Schlüssel (z. B. "login:ip:1.2.3.4"). Gehört keinem Besitzer, daher ohne owner_id.
export const rateLimit = sqliteTable("rate_limit", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStart: ts("window_start").notNull(),
});

export const mediaTypes = ["image", "reel", "video", "podcast"] as const;
export const mediaVisibilities = ["public", "unlisted", "password", "private"] as const;
export const mediaStatuses = ["uploading", "processing", "ready", "failed"] as const;

// id = UUID, zugleich tus-Upload-ID und Speicherschlüssel; publicId ist die Adresse nach außen (/p/<publicId>).
export const media = sqliteTable(
  "media",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => owner.id, { onDelete: "cascade" }),
    publicId: text("public_id").notNull().unique(),
    type: text("type", { enum: mediaTypes }).notNull(),
    title: text("title").notNull().default(""),
    description: text("description").notNull().default(""),
    visibility: text("visibility", { enum: mediaVisibilities }).notNull().default("private"),
    passwordHash: text("password_hash"),
    status: text("status", { enum: mediaStatuses }).notNull().default("uploading"),
    error: text("error"),
    width: integer("width"),
    height: integer("height"),
    durationMs: integer("duration_ms"),
    sizeBytes: integer("size_bytes"),
    createdAt: ts("created_at").notNull(),
    publishedAt: ts("published_at"),
    updatedAt: ts("updated_at").notNull(),
  },
  (t) => [index("media_list_idx").on(t.ownerId, t.type, t.status, t.visibility, t.publishedAt)],
);

export const mediaVariants = ["original", "thumb", "display", "web", "poster", "cover"] as const;

export const mediaFile = sqliteTable(
  "media_file",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => owner.id, { onDelete: "cascade" }),
    mediaId: text("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    variant: text("variant", { enum: mediaVariants }).notNull(),
    storageKey: text("storage_key").notNull(),
    mime: text("mime").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
  },
  (t) => [uniqueIndex("media_file_variant_idx").on(t.mediaId, t.variant)],
);

export const jobStatuses = ["queued", "running", "done", "failed"] as const;

// Queue des Workers (kind "process"); Übernahme per atomarem UPDATE, lockedAt-Timeout gibt hängende Jobs frei.
export const job = sqliteTable(
  "job",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => owner.id, { onDelete: "cascade" }),
    mediaId: text("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["process"] }).notNull(),
    status: text("status", { enum: jobStatuses }).notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    lockedAt: ts("locked_at"),
    runAfter: ts("run_after").notNull(),
    error: text("error"),
    createdAt: ts("created_at").notNull(),
  },
  (t) => [index("job_queue_idx").on(t.status, t.runAfter)],
);
