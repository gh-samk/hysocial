// Befüllt eine frische, laufende HySocial-Instanz mit Demo-Inhalten (nur über die echte API,
// Ausnahme: Statistik-Zähler direkt in die Demo-DB). Aufruf: BASE_URL=http://localhost:4300 node demo/seed.mjs
// Zugangsdaten entstehen hier und landen nur in demo/.data/credentials.txt, nie in der Ausgabe.
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MEDIA = join(ROOT, "demo/media");
const DATA = join(process.env.DEMO_DIR ?? join(ROOT, "demo"), ".data");
const CREDS = join(DATA, "credentials.txt");
const ENV_FILE = join(DATA, "env");
const MEDIA_PASSWORD = "demo-passwort";

const say = (m) => process.stdout.write(`${m}\n`);
const die = (m) => {
  process.stderr.write(`Abbruch: ${m}\n`);
  process.exit(1);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** KEY=Wert-Datei (die env der Demo) lesen; fehlt sie, kommt ein leeres Objekt zurück. */
async function readEnvFile() {
  const text = await readFile(ENV_FILE, "utf8").catch(() => "");
  return Object.fromEntries(
    text
      .split("\n")
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
}

const fileEnv = await readEnvFile();
const BASE = (process.env.BASE_URL ?? fileEnv.APP_URL ?? "").replace(/\/$/, "");
if (!BASE) die("BASE_URL fehlt (z. B. http://localhost:4300).");
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname))
  die("Die Demo wird nur gegen localhost befüllt.");
const ORIGIN = new URL(BASE).origin;
const DATA_DIR = process.env.DATA_DIR ?? fileEnv.DATA_DIR ?? join(DATA, "data");
const SETUP_TOKEN = process.env.SETUP_TOKEN ?? fileEnv.SETUP_TOKEN ?? "";

// ---------- HTTP mit Cookie-Jar, CSRF und Origin (wie der Browser) ----------

const jar = new Map();
let csrf = "";
const keep = (res) => {
  for (const c of res.headers.getSetCookie()) {
    const kv = c.split(";")[0];
    jar.set(kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1));
  }
};

/** Wirft bei Fehlstatus (nur Methode, Pfad, Status: nie Body oder Zugangsdaten). */
async function call(method, path, { json, body, headers = {}, expect } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    body: json === undefined ? body : JSON.stringify(json),
    headers: {
      origin: ORIGIN,
      ...(json === undefined ? {} : { "content-type": "application/json" }),
      ...(csrf ? { "x-csrf-token": csrf } : {}),
      ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {}),
      ...headers,
    },
  });
  keep(res);
  if (expect ? res.status !== expect : !res.ok)
    throw new Error(`${method} ${path} → ${res.status}`);
  return res;
}
const getJson = async (path) => (await call("GET", path)).json();

// ---------- Zugangsdaten ----------

async function loadCreds() {
  const t = await readFile(CREDS, "utf8").catch(() => "");
  const pick = (k) => new RegExp(`^${k}: (.+)$`, "m").exec(t)?.[1];
  const email = pick("E-Mail");
  const password = pick("Passwort");
  return email && password ? { email, password } : null;
}

async function saveCreds({ email, password }, codes = []) {
  const lines = [
    "HySocial Demo: Zugangsdaten (nur lokal, nie committen)",
    `Adresse: ${BASE}`,
    `Anmeldung: ${BASE}/login`,
    `E-Mail: ${email}`,
    `Passwort: ${password}`,
    `Passwort des geschützten Beitrags: ${MEDIA_PASSWORD}`,
    ...(codes.length ? ["", "Wiederherstellungscodes (jeder gilt einmal):", ...codes] : []),
    "",
  ];
  await writeFile(CREDS, lines.join("\n"), { mode: 0o600 });
  await chmod(CREDS, 0o600);
}

async function signIn() {
  const status = await getJson("/api/setup-status");
  let creds = await loadCreds();
  if (status.benoetigtSetup) {
    if (SETUP_TOKEN.length < 16) die("SETUP_TOKEN fehlt (Umgebung oder demo/.data/env).");
    creds ??= {
      email: "demo@stille-stunde.example",
      password: randomBytes(15).toString("base64url"),
    };
    await saveCreds(creds); // zuerst sichern: scheitert das Setup, geht nichts verloren
    const res = await call("POST", "/api/setup", {
      json: { token: SETUP_TOKEN, name: "Mara Lindner", method: "password", ...creds },
      expect: 201,
    });
    const out = await res.json();
    csrf = out.csrf;
    await saveCreds(creds, out.recoveryCodes);
    say("Setup abgeschlossen.");
  } else {
    if (!creds)
      die("Instanz ist eingerichtet, aber demo/.data/credentials.txt fehlt. Reset nötig.");
    csrf = (await (await call("POST", "/api/auth/login", { json: creds })).json()).csrf;
  }
}

// ---------- Upload über tus, Warten auf den Worker ----------

const tmp = await mkdtemp(join(tmpdir(), "hysocial-demo-"));
process.on("exit", () => void rm(tmp, { recursive: true, force: true }));

/** Podcast-Dateien tragen kein Cover; der Worker liest es aus dem Tag, also eine Kopie mit Cover bauen (nur Folge 1, Folge 2 zeigt das Podcast-Cover als Ersatz). */
async function mp3WithCover(name) {
  const out = join(tmp, name);
  try {
    await run("ffmpeg", [
      ...["-y", "-v", "error", "-i", join(MEDIA, name), "-i", join(MEDIA, "cover-folge.jpg")],
      ...["-map", "0:a", "-map", "1:v", "-c", "copy", "-id3v2_version", "3"],
      ...["-disposition:v:0", "attached_pic", out],
    ]);
    return await readFile(out);
  } catch {
    say(`Hinweis: ffmpeg fehlt oder scheitert, ${name} wird ohne Cover hochgeladen.`);
    return readFile(join(MEDIA, name));
  }
}

async function upload(file, type, data) {
  data ??= await readFile(join(MEDIA, file));
  const meta = Object.entries({ type, filename: file })
    .map(([k, v]) => `${k} ${Buffer.from(v).toString("base64")}`)
    .join(",");
  const tus = { "tus-resumable": "1.0.0" };
  const created = await call("POST", "/api/uploads", {
    headers: { ...tus, "upload-length": String(data.length), "upload-metadata": meta },
    expect: 201,
  });
  const id = created.headers.get("location").split("/").pop();
  await call("PATCH", `/api/uploads/${id}`, {
    body: data,
    headers: { ...tus, "upload-offset": "0", "content-type": "application/offset+octet-stream" },
    expect: 204,
  });
  for (let i = 0; i < 240; i++) {
    const m = await getJson(`/api/media/${id}`);
    if (m.status === "ready") return id;
    if (m.status === "failed") throw new Error(`Verarbeitung fehlgeschlagen: ${file}`);
    await sleep(500);
  }
  throw new Error(`Zeitüberschreitung beim Verarbeiten: ${file}`);
}

// ---------- Inhalte ----------

// Reihenfolge je Gruppe = Anzeige von oben nach unten; hochgeladen wird umgekehrt (neueste zuerst in den Listen).
const IMAGES = [
  [
    "nebel",
    "bild-morgennebel.jpg",
    "Morgennebel am See",
    "Der Nebel liegt noch über dem Wasser, die ersten Vögel sind wach. Eine Stunde, bevor der Tag laut wird.",
    ["natur", "nebel", "morgen", "see", "ruhe"],
  ],
  [
    "altstadt",
    "bild-altstadt-regen.jpg",
    "Altstadt im Regen",
    "Nasses Pflaster, warme Fenster und niemand auf den Gassen. Regen macht die Stadt leiser.",
    ["stadt", "regen", "abend", "gassen"],
  ],
  [
    "laub",
    "bild-herbstlaub.jpg",
    "Herbstlaub",
    "Das Licht im Oktober ist das schönste des Jahres. Dieses Laub lag auf dem Weg zur Arbeit.",
    ["herbst", "natur", "laub", "wald"],
  ],
  [
    "kaffee",
    "bild-kaffee-fenster.jpg",
    "Kaffee am Fenster",
    "Der erste Kaffee, ein freier Platz am Fenster und zehn Minuten ohne Bildschirm.",
    ["kaffee", "morgen", "ruhe", "zuhause"],
  ],
  [
    "berg",
    "bild-bergpfad.jpg",
    "Bergpfad im Gegenlicht",
    "Der Aufstieg war lang, die Aussicht hat jeden Schritt bezahlt gemacht.",
    ["natur", "berge", "wandern", "licht"],
  ],
  [
    "werkbank",
    "bild-werkbank.jpg",
    "Werkbank am Abend",
    "Hobel, Holz und der Geruch von frischen Spänen. Hier wird nichts eilig gemacht.",
    ["handwerk", "holz", "werkstatt", "ruhe"],
  ],
  [
    "markt",
    "bild-nachtmarkt.jpg",
    "Nachtmarkt",
    "Lichterketten, Dampf von den Ständen und Stimmen, die ineinander übergehen.",
    ["stadt", "nacht", "licht", "essen"],
  ],
];
const REELS = [
  [
    "wellen",
    "reel-wellen.mp4",
    "Wellen am Abend",
    "Eine Sekunde Meer: Die Wellen laufen aus, bevor die Sonne untergeht.",
    ["meer", "natur", "ruhe", "wellen"],
  ],
  [
    "kaffeereel",
    "reel-kaffee.mp4",
    "Kaffee eingießen",
    "Das Geräusch allein reicht, um langsamer zu werden.",
    ["kaffee", "ruhe", "morgen"],
  ],
  [
    "wolken",
    "reel-wolken.mp4",
    "Wolkenzug",
    "Wolken ziehen über den Hang, und ich schaue einfach zu.",
    ["natur", "himmel", "ruhe"],
  ],
];
const VIDEOS = [
  [
    "wald",
    "video-waldweg.mp4",
    "Waldweg im Herbst",
    "Ein Spaziergang durch den Wald, ohne Ziel und ohne Eile. Nur Schritte und Laub.",
    ["herbst", "natur", "wald", "wandern"],
  ],
  [
    "zug",
    "video-zugfahrt.mp4",
    "Zugfahrt am Abend",
    "Die Landschaft zieht vorbei, das Licht wird weich. Reisen als Pause.",
    ["stadt", "zug", "reise", "abend"],
  ],
];
const EPISODES = [
  [
    "folge1",
    "folge-1.mp3",
    "Folge 1: Der erste Atemzug",
    "Warum eine Stunde Stille mehr bringt als jede Produktivitäts-App. Eine Einladung, langsamer zu werden.",
    ["podcast", "ruhe", "achtsamkeit"],
    1,
  ],
  [
    "folge2",
    "folge-2.mp3",
    "Folge 2: Langsam ankommen",
    "Wie sich ein Tag anfühlt, wenn man den Morgen nicht hetzt. Mit kleinen Ritualen für zu Hause.",
    ["podcast", "ruhe", "morgen", "kaffee"],
    2,
  ],
];

// Tweets (Kurzbeiträge, bis 200 Zeichen) in Anzeigereihenfolge, neueste zuerst; Länge, Zeilen und Sichtbarkeit bewusst gemischt.
const NOTES = [
  [
    "public",
    "Heute früh Nebel über dem See. Kein Plan, kein Termin, nur Kaffee und der Blick aufs Wasser.",
  ],
  ["public", "Regen. Endlich."],
  [
    "public",
    "Drei Dinge für einen ruhigen Tag:\n1. Das Handy im Flur lassen.\n2. Zu Fuß gehen.\n3. Etwas Warmes trinken.",
  ],
  [
    "public",
    "Ich habe diese Woche versucht, nichts zu optimieren. Kein Tracker, keine Liste, kein Ziel, kein Plan. Am Ende des Tages war ich müde auf die gute Art, und das Abendessen hat endlich wieder geschmeckt.",
  ],
  ["public", "Später Zug,\nweiche Lichter,\nnichts muss heute noch passieren."],
  [
    "unlisted",
    "Nur für Freunde: Die Herbstreise steht als Sammlung bereit, aber nicht auf der Startseite.",
  ],
  [
    "public",
    "Das Beste am Herbst: Man darf wieder drinnen sitzen und muss sich nicht schlecht dabei fühlen.",
  ],
  ["private", "Idee für Folge 3: Abendrituale. Noch nicht aufgenommen, deshalb nur für mich."],
  ["public", "Notiz an mich: Langsamer ist meistens schneller."],
  [
    "public",
    "Wer jeden Morgen zehn Minuten still sitzt, merkt nach einer Woche, wie laut der Rest des Tages vorher war.",
  ],
];

const ids = {};
const shown = []; // Zeilen für die Zusammenfassung

async function publish(key, id, patch, label) {
  const r = await call("PATCH", `/api/media/${id}`, { json: patch });
  await r.arrayBuffer();
  ids[key] = id;
  shown.push(`${label.padEnd(9)} ${patch.visibility.padEnd(8)} ${patch.title}`);
}

async function seedMedia() {
  const items = [];
  const add = (key, file, type, title, description, tags, extra = {}, data) =>
    items.push({
      key,
      file,
      type,
      data,
      patch: { title, description, tags, visibility: "public", ...extra },
    });

  // Sonderfälle zuerst: sie landen unten in den Listen.
  add("cover", "cover-show.jpg", "image", "Stille Stunde: Titelbild", "Titelbild der Instanz.", [
    "stille-stunde",
    "cover",
  ]);
  add(
    "link",
    "cover-folge.jpg",
    "image",
    "Titelbild der Staffel 1 (nur per Link)",
    "Dieses Bild ist nur über den Link erreichbar und steht in keiner Liste.",
    ["podcast", "staffel-1"],
    { visibility: "unlisted" },
  );
  add(
    "pw",
    "bild-altstadt-regen.jpg",
    "image",
    "Altstadt im Regen, Privatserie",
    "Dieses Bild ist mit einem Passwort geschützt.",
    ["stadt", "regen"],
    { visibility: "password", password: MEDIA_PASSWORD },
  );
  add(
    "entwurf",
    "bild-kaffee-fenster.jpg",
    "image",
    "Kaffee am Fenster (Entwurf)",
    "Noch nicht fertig beschrieben, deshalb privat.",
    ["kaffee", "entwurf"],
    { visibility: "private" },
  );
  // Entwurf von KI: privat, in der Datenbank als "ai" gekennzeichnet (markAi); der KI-Zugang selbst bleibt aus.
  add(
    "ki",
    "bild-nachtmarkt.jpg",
    "image",
    "Nachtmarkt, Variante in Warmtönen",
    "Entwurf von einem KI-Agenten: wartet auf deine Prüfung.",
    ["stadt", "nacht", "entwurf"],
    { visibility: "private" },
  );
  for (const [k, f, title, description, tags, episode] of EPISODES)
    add(
      k,
      f,
      "podcast",
      title,
      description,
      tags,
      { season: 1, episode, explicit: false },
      k === "folge1" ? await mp3WithCover(f) : undefined,
    );
  for (const [type, list] of [
    ["video", VIDEOS],
    ["reel", REELS],
    ["image", IMAGES],
  ])
    for (const [k, f, title, description, tags] of [...list].reverse())
      add(k, f, type, title, description, tags);

  const labels = { image: "Bild", reel: "Reel", video: "Video", podcast: "Podcast" };
  const mixFrom = items.findIndex((it) => it.type === "video");
  for (const [i, it] of items.entries()) {
    if (i >= mixFrom && noteQueue.length) await nextNote();
    const id = await upload(it.file, it.type, it.data);
    await publish(it.key, id, it.patch, labels[it.type]);
    say(`  ${it.patch.title}`);
  }
}

/** Eigenes Titelbild für ein Video und ein Reel (PUT mit der rohen Bilddatei, Zuschnitt auf das Zielformat macht der Server). */
async function seedPosters() {
  for (const [key, file] of [
    ["wald", "bild-herbstlaub.jpg"],
    ["wellen", "bild-morgennebel.jpg"],
  ]) {
    await (
      await call("PUT", `/api/media/${ids[key]}/poster`, {
        body: await readFile(join(MEDIA, file)),
        headers: { "content-type": "image/jpeg" },
      })
    ).arrayBuffer();
    shown.push(`Titelbild  eigenes  ${key}`);
  }
}

// Tweets laufen zwischen den Uploads der Videos, Reels und Bilder mit, damit die Startseite gemischt aussieht.
const noteQueue = [...NOTES].reverse();
async function nextNote() {
  const [visibility, body] = noteQueue.shift();
  await (
    await call("POST", "/api/notes", { json: { body, visibility }, expect: 201 })
  ).arrayBuffer();
  await sleep(5); // eigener Zeitstempel je Tweet, sonst wäre die Reihenfolge zufällig
}

async function seedProfile() {
  // Profilbild: rohe Bilddatei (die Show-Grafik), rund zugeschnitten vom Server
  await (
    await call("POST", "/api/settings/avatar", {
      body: await readFile(join(MEDIA, "cover-show.jpg")),
      headers: { "content-type": "image/jpeg" },
    })
  ).arrayBuffer();
  await (
    await call("POST", "/api/settings/podcast-cover", {
      body: await readFile(join(MEDIA, "cover-show.jpg")),
      headers: { "content-type": "image/jpeg" },
    })
  ).arrayBuffer();
  const put = await call("PUT", "/api/settings/site", {
    json: {
      title: "Stille Stunde",
      description:
        "Bilder, kurze Reels, Videos und ein kleiner Podcast über Ruhe, Natur und langsame Tage. Ohne Algorithmus, ohne Likes, nur zum Anschauen und Zuhören.",
      language: "de",
      author: "Mara Lindner",
      category: "Leisure",
      explicit: false,
      embedPolicy: "any",
      embedOrigins: [],
    },
  });
  await put.arrayBuffer();
  await (
    await call("PATCH", "/api/settings/site", {
      json: {
        theme: "standard",
        autoplay: true,
        // alle Inhaltsarten an (Tweets heißen intern notes)
        imagesEnabled: true,
        reelsEnabled: true,
        videosEnabled: true,
        podcastsEnabled: true,
        notesEnabled: true,
        bio: "Ich bin Mara und sammle ruhige Momente: Bilder, kurze Reels, Videos und einen kleinen Podcast über Ruhe, Natur und langsame Tage.",
        links: [
          { url: "https://stille-stunde.example", label: "Webseite" },
          { url: "mailto:hallo@stille-stunde.example", label: "Kontakt" },
        ],
      },
    })
  ).arrayBuffer();
}

async function seedCollections() {
  const make = async (title, description, visibility, keys) => {
    const col = await (
      await call("POST", "/api/collections", {
        json: { title, description, visibility },
        expect: 201,
      })
    ).json();
    await (
      await call("PUT", `/api/collections/${col.id}/items`, {
        json: { mediaIds: keys.map((k) => ids[k]) },
      })
    ).arrayBuffer();
    shown.push(`Sammlung  ${visibility.padEnd(8)} ${title} (${keys.length})`);
  };
  await make(
    "Ruhige Momente",
    "Eine Auswahl aus Bildern, Reels, Videos und einer Podcast-Folge für Tage, die etwas Ruhe brauchen.",
    "public",
    ["nebel", "wellen", "kaffee", "wald", "folge1", "laub", "wolken"],
  );
  await make(
    "Stille Stunde: der Podcast",
    "Alle Folgen der ersten Staffel in der richtigen Reihenfolge.",
    "public",
    ["folge1", "folge2"],
  );
  await make(
    "Herbstreise (nur per Link)",
    "Eine Sammlung für Freunde: nur wer den Link hat, sieht sie.",
    "unlisted",
    ["laub", "wald", "link", "zug"],
  );
}

// ---------- Nur Demo-DB: KI-Entwürfe, Uhrzeiten der Tweets, Statistik ----------

function openDb() {
  const Database = createRequire(join(ROOT, "packages/db/package.json"))("better-sqlite3");
  const db = new Database(join(DATA_DIR, "hysocial.db"));
  db.pragma("busy_timeout = 5000");
  return db;
}

/** Ein Beitrag und ein Tweet als Entwurf von KI (created_via = ai, privat); ein Zugangsschlüssel entsteht dabei nicht. */
async function markAi() {
  const draft = "Idee für ein Reel: der erste Schnee am Morgen. (Entwurf von KI)";
  await (
    await call("POST", "/api/notes", { json: { body: draft, visibility: "private" }, expect: 201 })
  ).arrayBuffer();
  const db = openDb();
  db.prepare("update media set created_via = 'ai' where id = ?").run(ids.ki);
  db.prepare("update note set created_via = 'ai' where body = ?").run(draft);
  db.close();
  shown.push("KI-Entwurf privat   Beitrag und Tweet");
}

/** Tweets bekommen verschiedene Uhrzeiten über etwa vier Tage (die Liste zeigt Datum und Uhrzeit), dazu Aufrufe je Tag. */
function spreadNotes() {
  const db = openDb();
  const rows = db
    .prepare("select id, visibility, created_via from note order by created_at, rowid")
    .all();
  const now = Date.now();
  const rnd = mulberry32(20261126);
  const stat = db.prepare(
    "insert into note_stat_daily (note_id, day, views) values (?, ?, ?) on conflict (note_id, day) do update set views = excluded.views",
  );
  db.transaction(() => {
    rows.forEach((n, i) => {
      const at = now - (rows.length - 1 - i) * 9.4 * 3_600_000 - Math.round(rnd() * 40) * 60_000;
      db.prepare("update note set created_at = ?, updated_at = ? where id = ?").run(at, at, n.id);
      if (n.visibility === "private" || n.created_via === "ai") return;
      for (let d = 0; d < 30; d++) {
        const views = Math.round(
          (n.visibility === "public" ? 2.4 : 0.8) * (0.4 + rnd() * 1.2) * (d === 0 ? 0.5 : 1),
        );
        if (views && now - d * 86_400_000 > at)
          stat.run(n.id, new Date(now - d * 86_400_000).toISOString().slice(0, 10), views);
      }
    });
  })();
  db.close();
}

// ---------- Statistik (nur Demo-DB, direkt in stat_daily) ----------

/** Kleiner deterministischer Zufall: derselbe Seed liefert bei jedem Lauf dieselben Kurven. */
function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedStats() {
  const db = openDb();
  const rows = db
    .prepare(
      "select id, type, visibility, title from media where status = 'ready' and visibility != 'private'",
    )
    .all();
  const rnd = mulberry32(20261125);
  const WEEK = [1.6, 1.0, 1.0, 0.95, 1.05, 1.15, 1.5]; // So bis Sa: am Wochenende mehr Besuch
  const BASE_VIEWS = { image: 7, reel: 10, video: 5, podcast: 3.5 };
  const PLAY_RATE = { image: 0, reel: 0.7, video: 0.55, podcast: 0.45 };
  const insert = db.prepare(
    "insert into stat_daily (media_id, day, views, plays) values (?, ?, ?, ?) on conflict (media_id, day) do update set views = excluded.views, plays = excluded.plays",
  );
  const now = Date.now();
  let written = 0;
  db.transaction(() => {
    for (const m of rows) {
      const weight =
        BASE_VIEWS[m.type] *
        (0.5 + rnd() * 1.3) *
        (m.visibility === "public" ? 1 : m.visibility === "unlisted" ? 0.5 : 0.3);
      for (let d = 0; d < 30; d++) {
        const date = new Date(now - d * 86_400_000);
        const trend = 0.8 + 0.4 * (1 - d / 29); // langsam wachsende Reichweite
        const spike = m.title === "Wellen am Abend" && d >= 10 && d <= 12 ? 4 : 1; // ein Reel läuft einmal gut
        const partial = d === 0 ? 0.5 : 1; // heute ist erst halb vorbei
        const views = Math.round(
          weight * WEEK[date.getUTCDay()] * trend * (0.7 + rnd() * 0.6) * spike * partial,
        );
        if (!views) continue;
        const plays = Math.round(views * PLAY_RATE[m.type] * (0.8 + rnd() * 0.4));
        insert.run(m.id, date.toISOString().slice(0, 10), views, plays);
        written++;
      }
    }
  })();
  db.close();
  say(`Statistik: ${written} Tageswerte für ${rows.length} Beiträge.`);
}

// ---------- Ablauf ----------

await signIn();
const existing = await getJson("/api/media");
if (existing.items.length)
  die("Die Instanz hat schon Beiträge. Frisch starten: pnpm demo:reset --yes");

say("Lade Beiträge hoch und warte auf den Worker:");
await seedMedia();
await seedPosters();
await seedProfile();
await seedCollections();
while (noteQueue.length) await nextNote();
shown.push(`Tweets    ${NOTES.length} Kurzbeiträge`);
await markAi();
spreadNotes();
seedStats();
await (await call("POST", "/api/backup/run")).arrayBuffer();
say("Backup angelegt.");
say(`\nInhalte:\n  ${shown.join("\n  ")}`);
say(`\nFertig. Zugangsdaten: ${CREDS}`);
