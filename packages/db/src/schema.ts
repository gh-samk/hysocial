import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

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
    // Anmeldeart: eine frische recovery-Sitzung gilt für wenige Aktionen als Re-Auth (siehe reauth.ts).
    method: text("method", { enum: ["password", "passkey", "recovery"] })
      .notNull()
      .default("password"),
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

export const aiScopes = ["read", "draft", "publish"] as const;
export const aiResults = ["ok", "denied", "error"] as const;

// Zugangsschlüssel für KI-Agenten (MCP). Nur der SHA-256 des Klartexts und dessen letzte 4 Zeichen werden gespeichert.
export const aiToken = sqliteTable("ai_token", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => owner.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  last4: text("last4").notNull(),
  scope: text("scope", { enum: aiScopes }).notNull(),
  createdAt: ts("created_at").notNull(),
  expiresAt: ts("expires_at"),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at"),
});

// Aktivitätsprotokoll je Werkzeugaufruf; meta nur Art und Größe (JSON), nie Inhalte oder personenbezogene Daten.
export const aiActivity = sqliteTable(
  "ai_activity",
  {
    id: text("id").primaryKey(),
    tokenId: text("token_id")
      .notNull()
      .references(() => aiToken.id, { onDelete: "cascade" }),
    at: ts("at").notNull(),
    tool: text("tool").notNull(),
    result: text("result", { enum: aiResults }).notNull(),
    meta: text("meta").notNull().default("{}"),
  },
  (t) => [index("ai_activity_at_idx").on(t.at)],
);

export const mediaCreators = ["user", "ai"] as const;

export const mediaTypes = ["image", "reel", "video", "podcast"] as const;
export const mediaVisibilities = ["public", "unlisted", "password", "private"] as const;
export const posterSources = ["auto", "custom"] as const;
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
    // Nur für Podcast sinnvoll (Folge/Staffel/explicit); sonst null bzw. false.
    season: integer("season"),
    episode: integer("episode"),
    explicit: integer("explicit", { mode: "boolean" }).notNull().default(false),
    // Titelbild von Video/Reel: "custom" schützt poster/thumb vor dem Überschreiben durch den Worker.
    posterSource: text("poster_source", { enum: posterSources }).notNull().default("auto"),
    // "ai" = von einem KI-Agenten angelegt (immer zuerst als Entwurf); der Schlüssel kann später widerrufen oder gelöscht sein.
    createdVia: text("created_via", { enum: mediaCreators }).notNull().default("user"),
    createdByTokenId: text("created_by_token_id").references(() => aiToken.id, {
      onDelete: "set null",
    }),
    createdAt: ts("created_at").notNull(),
    publishedAt: ts("published_at"),
    updatedAt: ts("updated_at").notNull(),
  },
  (t) => [index("media_list_idx").on(t.ownerId, t.type, t.status, t.visibility, t.publishedAt)],
);

export const mediaVariants = [
  "original",
  "thumb",
  "display",
  "web",
  "poster",
  "cover",
  "feed",
] as const;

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

export const embedPolicies = ["any", "list", "off"] as const;
export const themes = ["standard", "warm", "kontrast"] as const;

// Genau eine Zeile (id = 1), erst nach dem ersten Speichern vorhanden; ohne Zeile gelten Standardwerte.
// embedOrigins = JSON-Liste, nur validierte Ursprünge (landet in einem Header).
export const instanceProfile = sqliteTable("instance_profile", {
  id: integer("id").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => owner.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  language: text("language", { enum: ["de", "en"] })
    .notNull()
    .default("de"),
  author: text("author"),
  category: text("category"),
  explicit: integer("explicit", { mode: "boolean" }).notNull().default(false),
  // Podcast-Cover: eigene JPEG-Datei im Storage (keine media-Zeile, nie ein Beitrag); coverPx = Kantenlänge des quadratischen Bildes.
  coverKey: text("cover_key"),
  coverPx: integer("cover_px"),
  embedPolicy: text("embed_policy", { enum: embedPolicies }).notNull().default("any"),
  embedOrigins: text("embed_origins").notNull().default("[]"),
  theme: text("theme", { enum: themes }).notNull().default("standard"),
  statsEnabled: integer("stats_enabled", { mode: "boolean" }).notNull().default(true),
  notesEnabled: integer("notes_enabled", { mode: "boolean" }).notNull().default(false),
  autoplay: integer("autoplay", { mode: "boolean" }).notNull().default(true),
  // Inhaltsarten: abgeschaltet = öffentlich wie nicht vorhanden, Daten bleiben (notesEnabled steht für Tweets).
  imagesEnabled: integer("images_enabled", { mode: "boolean" }).notNull().default(true),
  reelsEnabled: integer("reels_enabled", { mode: "boolean" }).notNull().default(true),
  videosEnabled: integer("videos_enabled", { mode: "boolean" }).notNull().default(true),
  podcastsEnabled: integer("podcasts_enabled", { mode: "boolean" }).notNull().default(true),
  // Profilkopf: Bio (max. 300 Zeichen), Links als JSON-Liste (höchstens 2, nur validierte), Profilbild als Storage-Schlüssel.
  bio: text("bio").notNull().default(""),
  profileLinks: text("profile_links").notNull().default("[]"),
  avatarKey: text("avatar_key"),
  // KI-Zugang (MCP): Standard aus; aus = /mcp antwortet 404 und alle Schlüssel sind wirkungslos.
  aiEnabled: integer("ai_enabled", { mode: "boolean" }).notNull().default(false),
  updatedAt: ts("updated_at").notNull(),
});

export const collectionVisibilities = ["public", "unlisted", "private"] as const;

export const collection = sqliteTable("collection", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => owner.id, { onDelete: "cascade" }),
  publicId: text("public_id").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  visibility: text("visibility", { enum: collectionVisibilities }).notNull().default("private"),
  createdAt: ts("created_at").notNull(),
  updatedAt: ts("updated_at").notNull(),
});

export const collectionItem = sqliteTable(
  "collection_item",
  {
    collectionId: text("collection_id")
      .notNull()
      .references(() => collection.id, { onDelete: "cascade" }),
    mediaId: text("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    ownerId: text("owner_id")
      .notNull()
      .references(() => owner.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.collectionId, t.mediaId] }),
    index("collection_item_pos_idx").on(t.collectionId, t.position),
  ],
);

export const mediaTag = sqliteTable(
  "media_tag",
  {
    mediaId: text("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    ownerId: text("owner_id")
      .notNull()
      .references(() => owner.id, { onDelete: "cascade" }),
    tag: text("tag").notNull(),
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.tag] }), index("media_tag_tag_idx").on(t.tag)],
);

// Anonyme Zähler je Medium und UTC-Tag (day = YYYY-MM-DD). Bewusst nur diese Spalten: keine IP, kein User-Agent,
// kein Hash, keine Besucherkennung. Gehört über media dem Besitzer, daher ohne owner_id.
export const statDaily = sqliteTable(
  "stat_daily",
  {
    mediaId: text("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    views: integer("views").notNull().default(0),
    plays: integer("plays").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.day] }), index("stat_daily_day_idx").on(t.day)],
);

export const noteVisibilities = ["public", "unlisted", "private"] as const;

// Kurzbeitrag ("Gedanke"): nur Text, eigene Tabelle, nicht in Suche, Tags, Sammlungen und Statistik.
export const note = sqliteTable(
  "note",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => owner.id, { onDelete: "cascade" }),
    publicId: text("public_id").notNull().unique(),
    body: text("body").notNull(),
    visibility: text("visibility", { enum: noteVisibilities }).notNull().default("public"),
    // "ai" = von einem KI-Agenten angelegt (wie media.created_via); der Schlüssel kann später widerrufen oder gelöscht sein.
    createdVia: text("created_via", { enum: mediaCreators }).notNull().default("user"),
    createdByTokenId: text("created_by_token_id").references(() => aiToken.id, {
      onDelete: "set null",
    }),
    createdAt: ts("created_at").notNull(),
    updatedAt: ts("updated_at").notNull(),
  },
  (t) => [index("note_list_idx").on(t.ownerId, t.visibility, t.createdAt)],
);

// Aufrufe je Tweet und UTC-Tag; wie stat_daily ohne IP, User-Agent oder Hash. Entfällt per Cascade mit dem Tweet.
export const noteStatDaily = sqliteTable(
  "note_stat_daily",
  {
    noteId: text("note_id")
      .notNull()
      .references(() => note.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    views: integer("views").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.day] }), index("note_stat_daily_day_idx").on(t.day)],
);

export const backupTargets = ["local", "s3"] as const;

// Genau eine Zeile (id = 1): Ziel der Sicherungen. secretEnc = AES-256-GCM (Schlüssel aus CONFIG_KEY), nie Klartext.
export const backupTarget = sqliteTable("backup_target", {
  id: integer("id").primaryKey(),
  target: text("target", { enum: backupTargets }).notNull().default("local"),
  endpoint: text("endpoint").notNull().default(""),
  region: text("region").notNull().default("us-east-1"),
  bucket: text("bucket").notNull().default(""),
  prefix: text("prefix").notNull().default(""),
  accessKey: text("access_key").notNull().default(""),
  secretEnc: text("secret_enc").notNull().default(""),
  updatedAt: ts("updated_at").notNull(),
});

// Genau eine Zeile (id = 1): der gemeinsame Datensatz der Organisation (Instanz-Vertrag 2 mit saas-instant).
// data = JSON mit allen Feldern außer der IBAN; ibanEnc = AES-256-GCM (Schlüssel aus CONFIG_KEY), nie Klartext.
// notifyAttempts > 0: eine Änderungsmeldung an saas-instant ist noch nicht zugestellt, der nächste Versuch läuft ab notifyNextAt.
export const organisation = sqliteTable("organisation", {
  id: integer("id").primaryKey(),
  data: text("data").notNull().default("{}"),
  ibanEnc: text("iban_enc").notNull().default(""),
  notifyAttempts: integer("notify_attempts").notNull().default(0),
  notifyNextAt: ts("notify_next_at"),
});
