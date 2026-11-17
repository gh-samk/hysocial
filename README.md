# HySocial

[Deutsch](#deutsch) · [English](#english)

## Deutsch

Social-Media-Plattform ohne Algorithmen, Follower, Likes und Kommentare. Selbst gehostet, in Europa. Eine Instanz gehört einer Person.

Status: in Entwicklung (0.x, M0 Fundament). Lizenz: [AGPL-3.0](LICENSE).

### Schnellstart

Voraussetzung: Docker mit Compose.

```sh
cp .env.example .env     # Werte eintragen, Secrets: openssl rand -hex 32
docker compose up -d
```

Caddy holt für die Domain aus `APP_URL` automatisch ein HTTPS-Zertifikat (Ports 80/443 müssen erreichbar sein). Danach `GET /api/health` → `{"status":"ok"}` und die Einrichtung unter `/setup?token=<SETUP_TOKEN>`. Lokal testen: `APP_URL=http://localhost` und `COOKIE_SECURE=false`.

Entwicklung: Node 22, pnpm. `pnpm install`, dann `pnpm dev:api` und `pnpm dev:web`; Prüfungen: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

### Konfiguration

Alles über Umgebungsvariablen, siehe [`.env.example`](.env.example). Pflicht: `APP_URL`, `SETUP_TOKEN`, `METRICS_TOKEN`, `SESSION_SECRET`, `CONFIG_KEY` (je mindestens 16 Zeichen). Optional: `COOKIE_SECURE`, `DATA_DIR`, `DEFAULT_LOCALE` (`de` oder `en`, Standard `de`), `SMTP_*` (Passwort-Reset per Mail nur mit SMTP). Fehlende Pflichtwerte brechen den Start mit einer klaren Meldung ab.

Alle Daten (SQLite, später Medien) liegen unter `/data` (Volume `data`). Dieses Volume sichern, nie löschen.

### Hosting mit saas-instant

[saas-instant](https://github.com/gh-samk/saas-instant) legt Instanzen an und verwaltet sie. Die Datei [`saas-instant.manifest.yaml`](saas-instant.manifest.yaml) beschreibt HySocial dafür: Health `/api/health`, Setup-Status `/api/setup-status`, Kennzahlen `/api/metrics` (Bearer `METRICS_TOKEN`), Einladungslink `/setup?token=…`. `SETUP_TOKEN`, `METRICS_TOKEN` und Secrets setzt die Verwaltung selbst.

## English

A social media platform without algorithms, followers, likes or comments. Self-hosted, in Europe. One instance belongs to one person.

Status: under development (0.x, M0 foundation). License: [AGPL-3.0](LICENSE).

### Quick start

Requires Docker with Compose.

```sh
cp .env.example .env     # fill in values, secrets: openssl rand -hex 32
docker compose up -d
```

Caddy obtains an HTTPS certificate automatically for the domain in `APP_URL` (ports 80/443 must be reachable). Then `GET /api/health` returns `{"status":"ok"}` and first-time setup is at `/setup?token=<SETUP_TOKEN>`. For a local test use `APP_URL=http://localhost` and `COOKIE_SECURE=false`.

Development: Node 22, pnpm. `pnpm install`, then `pnpm dev:api` and `pnpm dev:web`; checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

### Configuration

Everything is set through environment variables, see [`.env.example`](.env.example). Required: `APP_URL`, `SETUP_TOKEN`, `METRICS_TOKEN`, `SESSION_SECRET`, `CONFIG_KEY` (at least 16 characters each). Optional: `COOKIE_SECURE`, `DATA_DIR`, `DEFAULT_LOCALE` (`de` or `en`, default `de`), `SMTP_*` (password reset by mail only with SMTP). Missing required values stop the start with a clear message.

All data (SQLite, later media) lives under `/data` (volume `data`). Back this volume up and never delete it.

### Hosting with saas-instant

[saas-instant](https://github.com/gh-samk/saas-instant) creates and manages instances. [`saas-instant.manifest.yaml`](saas-instant.manifest.yaml) describes HySocial for it: health `/api/health`, setup status `/api/setup-status`, metrics `/api/metrics` (Bearer `METRICS_TOKEN`), invite link `/setup?token=…`. The control plane sets `SETUP_TOKEN`, `METRICS_TOKEN` and the secrets itself.
