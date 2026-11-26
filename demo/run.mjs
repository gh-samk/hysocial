// Demo-Instanz auf localhost: Start, Stopp, Status, Reset. Kein Docker.
// Aufruf: node demo/run.mjs start|stop|status|reset [--yes]  (siehe pnpm demo:start, demo:stop, demo:reset)
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import net from "node:net";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// DEMO_DIR und DEMO_PORT_BASE erlauben eine Wegwerf-Instanz neben der echten Demo (Tests, Screenshot-Probe).
const DIR = process.env.DEMO_DIR ?? join(ROOT, "demo");
const PORT_BASE = Number(process.env.DEMO_PORT_BASE ?? 4300);
const DATA = join(DIR, ".data");
const RUN = join(DIR, ".run");
const LOGS = join(RUN, "logs");
const ENV_FILE = join(DATA, "env");
const CREDS = join(DATA, "credentials.txt");
const PORTS_FILE = join(RUN, "ports.json");
const NAMES = ["proxy", "web", "worker", "api"]; // Stopp-Reihenfolge: zuerst die Außenseite
const tsx = (app) => join(ROOT, `apps/${app}/node_modules/.bin/tsx`);

const say = (m) => process.stdout.write(`${m}\n`);
const die = (m) => {
  process.stderr.write(`Abbruch: ${m}\n`);
  process.exit(1);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Reverse-Proxy (Caddy-Ersatz) ----------

/** /api und /mcp an die API, alles andere an Astro; hängt X-Forwarded-For an, puffert nichts (Streams durchgereicht). */
function runProxy() {
  const [port, apiPort, webPort] = ["PROXY_PORT", "API_PORT", "WEB_PORT"].map((k) =>
    Number(process.env[k]),
  );
  http
    .createServer((req, res) => {
      const url = req.url ?? "/";
      if (url.startsWith("/api/internal/")) return void res.writeHead(404).end(); // wie die Caddyfile
      const prior = req.headers["x-forwarded-for"];
      const up = http.request(
        {
          host: "127.0.0.1",
          port: url.startsWith("/api/") || /^\/mcp(\/|$)/.test(url) ? apiPort : webPort,
          method: req.method,
          path: url,
          headers: {
            ...req.headers,
            "x-forwarded-for": `${prior ? `${prior}, ` : ""}${req.socket.remoteAddress}`,
          },
        },
        (pr) => {
          res.writeHead(pr.statusCode ?? 502, pr.headers);
          pr.pipe(res);
        },
      );
      up.on("error", () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      res.on("close", () => up.destroy());
      req.pipe(up);
    })
    .listen(port, "127.0.0.1");
}

// ---------- Prozesse ----------

const pidFile = (n) => join(RUN, `${n}.pid`);
const readPid = (n) => Number(readFileSync(pidFile(n), "utf8")) || 0;
/** Lebt der Prozess und gehört er zu diesem Repo? Schützt vor wiederverwendeten PIDs fremder Prozesse. */
function ours(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return execFileSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" }).includes(
      ROOT,
    );
  } catch {
    return false;
  }
}
const alive = (n) => existsSync(pidFile(n)) && ours(readPid(n));

async function stopAll() {
  for (const n of NAMES) {
    if (!existsSync(pidFile(n))) continue;
    const pid = readPid(n);
    if (ours(pid)) {
      // Eigene Prozessgruppe (detached): tsx und sein Kindprozess gehen gemeinsam.
      process.kill(-pid, "SIGTERM");
      for (let i = 0; i < 50 && ours(pid); i++) await sleep(100);
      if (ours(pid)) process.kill(-pid, "SIGKILL");
      say(`${n} gestoppt.`);
    }
    rmSync(pidFile(n), { force: true });
  }
}

function busy(port) {
  return new Promise((done) => {
    const s = net.connect(port, "127.0.0.1");
    s.on("connect", () => (s.destroy(), done(true)));
    s.on("error", () => {
      const l = net.createServer();
      l.on("error", () => done(true));
      l.listen(port, () => l.close(() => done(false)));
    });
  });
}

/** Drei freie Ports aus PORT_BASE bis PORT_BASE+99 (Standard 4300 bis 4399); bevorzugt die ersten drei. */
async function pickPorts() {
  const free = [];
  for (let p = PORT_BASE; p < PORT_BASE + 100 && free.length < 3; p++)
    if (!(await busy(p))) free.push(p);
  if (free.length < 3) die(`Keine drei freien Ports zwischen ${PORT_BASE} und ${PORT_BASE + 99}.`);
  return { proxy: free[0], api: free[1], web: free[2] };
}

const PREFER = { proxy: PORT_BASE, api: PORT_BASE + 1, web: PORT_BASE + 2 };

// ---------- Konfiguration ----------

/** Geheimnisse bleiben über Starts erhalten (sonst wären Sitzungen und Datei-Links ungültig). */
function writeEnv(ports) {
  mkdirSync(join(DATA, "data"), { recursive: true });
  mkdirSync(join(DATA, "media"), { recursive: true });
  const old = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : "";
  const keep = (k) =>
    new RegExp(`^${k}=(.{16,})$`, "m").exec(old)?.[1] ?? randomBytes(32).toString("hex");
  const env = {
    NODE_ENV: "production",
    APP_URL: `http://localhost:${ports.proxy}`,
    SETUP_TOKEN: keep("SETUP_TOKEN"),
    METRICS_TOKEN: keep("METRICS_TOKEN"),
    SESSION_SECRET: keep("SESSION_SECRET"),
    CONFIG_KEY: keep("CONFIG_KEY"),
    COOKIE_SECURE: "false",
    DATA_DIR: join(DATA, "data"),
    MEDIA_DIR: join(DATA, "media"),
    STORAGE_DRIVER: "local",
    DEFAULT_LOCALE: "de",
  };
  writeFileSync(
    ENV_FILE,
    `${Object.entries(env)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n")}\n`,
    {
      mode: 0o600,
    },
  );
  chmodSync(ENV_FILE, 0o600);
  return env;
}

function launch(name, cmd, args, cwd, env) {
  const log = openSync(join(LOGS, `${name}.log`), "a");
  const child = spawn(cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    detached: true,
    stdio: ["ignore", log, log],
  });
  child.unref();
  closeSync(log);
  writeFileSync(pidFile(name), String(child.pid));
}

async function healthy(url, name) {
  for (let i = 0; i < 120; i++) {
    if (!alive(name)) die(`${name} ist beendet. Siehe ${LOGS}/${name}.log`);
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(2000) })).ok) return;
    } catch {
      // noch nicht bereit
    }
    await sleep(500);
  }
  die(`${url} antwortet nicht. Siehe ${LOGS}`);
}

// ---------- Befehle ----------

async function start() {
  if (NAMES.every(alive)) return status();
  await stopAll(); // Reste eines halben Starts aufräumen
  if (!existsSync(join(ROOT, "apps/web/dist/server/entry.mjs"))) {
    say("Baue die Anwendung (pnpm build) ...");
    if (spawnSync("pnpm", ["build"], { cwd: ROOT, stdio: "inherit" }).status !== 0)
      die("pnpm build ist fehlgeschlagen.");
  }
  mkdirSync(LOGS, { recursive: true });
  const ports = await pickPorts();
  for (const [k, p] of Object.entries(PREFER))
    if (ports[k] !== p) say(`Hinweis: Port ${p} ist belegt, ${k} nutzt ${ports[k]}.`);
  writeFileSync(PORTS_FILE, JSON.stringify(ports));
  const env = writeEnv(ports);

  launch("api", tsx("api"), [join(ROOT, "apps/api/src/index.ts")], join(ROOT, "apps/api"), {
    ...env,
    PORT: String(ports.api),
  });
  launch(
    "worker",
    tsx("worker"),
    [join(ROOT, "apps/worker/src/index.ts")],
    join(ROOT, "apps/worker"),
    env,
  );
  launch(
    "web",
    process.execPath,
    [join(ROOT, "apps/web/dist/server/entry.mjs")],
    join(ROOT, "apps/web"),
    {
      ...env,
      HOST: "127.0.0.1",
      PORT: String(ports.web),
      API_URL: `http://127.0.0.1:${ports.api}`,
    },
  );
  launch("proxy", process.execPath, [join(ROOT, "demo/run.mjs"), "proxy"], ROOT, {
    PROXY_PORT: String(ports.proxy),
    API_PORT: String(ports.api),
    WEB_PORT: String(ports.web),
  });

  await healthy(`${env.APP_URL}/api/health`, "api");
  await healthy(`${env.APP_URL}/`, "web");

  const setup = await (await fetch(`${env.APP_URL}/api/setup-status`)).json();
  if (setup.benoetigtSetup) {
    say("Erster Start: Demo-Daten werden angelegt.");
    const r = spawnSync(process.execPath, [join(ROOT, "demo/seed.mjs")], {
      cwd: ROOT,
      stdio: "inherit",
      env: { ...process.env, BASE_URL: env.APP_URL },
    });
    if (r.status !== 0)
      die("Das Befüllen ist fehlgeschlagen (Prozesse laufen weiter, siehe Logs).");
  }
  say(`\nDemo läuft: ${env.APP_URL}`);
  say(`Zugangsdaten: ${CREDS}`);
}

function status() {
  const ports = existsSync(PORTS_FILE) ? JSON.parse(readFileSync(PORTS_FILE, "utf8")) : null;
  for (const n of NAMES.slice().reverse())
    say(`${n.padEnd(7)} ${alive(n) ? `läuft (PID ${readPid(n)})` : "gestoppt"}`);
  if (ports && NAMES.every(alive)) {
    say(`URL      http://localhost:${ports.proxy}  (API ${ports.api}, Web ${ports.web})`);
    say(`Zugangsdaten: ${CREDS}`);
  }
}

async function reset() {
  if (!process.argv.includes("--yes"))
    die("Reset löscht alle Demo-Daten unter demo/.data. Zur Bestätigung: pnpm demo:reset --yes");
  await stopAll();
  rmSync(DATA, { recursive: true, force: true });
  say("demo/.data gelöscht.");
  await start();
}

async function main() {
  const cmd = process.argv[2];
  if (cmd === "start") await start();
  else if (cmd === "stop") await stopAll();
  else if (cmd === "status") status();
  else if (cmd === "reset") await reset();
  else die("Befehl: start | stop | status | reset --yes");
}

if (process.argv[2] === "proxy") runProxy();
else await main();
