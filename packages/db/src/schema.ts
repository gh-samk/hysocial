import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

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
