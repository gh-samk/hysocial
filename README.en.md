# HySocial

[Deutsch](README.md) · [English](README.en.md)

**A social media platform without algorithms, followers, likes or comments.**

![Start page of the demo instance](docs/screenshots/01-start.png)

## Vision

HySocial is a platform for images, reels, videos and podcasts that you host yourself, ideally in Europe. One instance belongs to one person: one account, no followers, no likes, no comments, no recommendation algorithms. Visitors look and listen, subscribe by RSS or embed posts on their own sites. Privacy is the foundation, not an add-on: statistics only count, anonymously, how often a post was opened or played, never by whom. Your data stays in your hands and can be exported at any time.

**Status:** pre-release 0.1.0, private repo, not tagged yet. `1.0.0` is not published until release approval, and some things are not yet verified on real hardware, see [Status and known limits](#status-and-known-limits). License: [AGPL-3.0](LICENSE).

## Features

The screenshots come from the [demo instance](#run-the-demo-yourself) "Stille Stunde" (German content); all demo media are AI-generated. An overview of all images is in [docs/screenshots](docs/screenshots/README.md). The interface in the screenshots is German; it is also available in English.

### Four media types

Images, reels (portrait), videos and podcast episodes, each with its own section, grid and feed.

![Images grid](docs/screenshots/02-bilder.png)

### Resumable upload and background processing

Files up to 4 GB (default `MAX_UPLOAD_MB`, adjustable) upload via tus; an interrupted upload resumes after a reload. A separate worker process creates web variants and previews with ffmpeg and sharp. The media list shows progress as a status.

![Admin: upload and media list](docs/screenshots/19-admin-medien.png)

### Four visibility levels

Every post is public, reachable by link only, protected by a password, or private. To strangers, private and protected posts answer exactly like unknown addresses: the neutral page does not reveal whether the post exists.

![Edit post: visibility, tags, statistics](docs/screenshots/20-admin-beitrag.png)

![Neutral password page](docs/screenshots/15-passwort.png)

### Calm browsing, reel fullscreen without autoplay

Grids without an endless feed ("load more" instead of infinite scroll). Videos and reels never start on their own, do not loop and do not advance at the end. The reel fullscreen view works by keyboard (arrows, space, Escape).

![Reel fullscreen](docs/screenshots/04-reel-vollbild.png)

### Collections

Posts of any type can be grouped into collections with their own order (public, link-only or private); every public collection has its own feed.

![Collection with order](docs/screenshots/12-sammlung.png)

![Edit collection](docs/screenshots/22-admin-sammlung-bearbeiten.png)

### Search and tags

Search covers titles, descriptions and tags of public posts (SQLite FTS5). Tags lead to their own pages.

![Search results](docs/screenshots/13-suche.png)

### Sharing: link preview, oEmbed, embedding, RSS, podcast RSS

Post pages carry Open Graph metadata and point to oEmbed. "Share" shows the link, an `<iframe>` embed code (no autoplay, no cookies) and the matching feed address. Feeds exist for all posts, per type and per public collection; `/feed/podcasts.xml` is the podcast feed. You decide who may embed: anywhere, only certain sites, or nowhere.

![Share dialog](docs/screenshots/10-teilen-dialog.png)

![Share settings](docs/screenshots/23-admin-teilen.png)

### Anonymous statistics

Only views and plays per post and day are counted, without IP address, identifier or browser data. Your own visits, embeds and known bots are not counted. Counting can be switched off. The numbers in the screenshot were written directly into the demo database, they are not real visits.

![Admin: overview with statistics](docs/screenshots/18-admin-uebersicht.png)

### Export, import and backups

The export produces an open TAR archive with originals and all details (without account, statistics and keys); the import adds and overwrites nothing. The worker backs up the database daily and keeps the last 7 backups. A backup does not cover media files, see [Backup](docs/en/backup.md).

![Data: export, import, backups](docs/screenshots/24-admin-daten.png)

### Color schemes and dark mode

Three color schemes for the whole instance (Standard, Warm, High contrast), each in light and dark; every visitor sets light/dark for themselves.

![Warm color scheme](docs/screenshots/31-farbwelt-warm.png)

![Dark mode](docs/screenshots/28-dunkel-beitrag.png)

More views: [Standard](docs/screenshots/30-farbwelt-standard.png), [High contrast](docs/screenshots/32-farbwelt-kontrast.png), [dark start page](docs/screenshots/27-dunkel-start.png), [dark admin](docs/screenshots/29-dunkel-admin.png).

### Accessibility

The target is WCAG 2.2 AA. The automated run `pnpm a11y` (axe) checked 28 views in 3 color schemes, light and dark, and 3 widths: 504 runs without a violation; the keyboard walkthrough also had none (as of 2026-11-19, [report](docs/plans/e2e-ergebnis.md), in German). Automation finds only part of the problems; there is a [manual checklist](docs/a11y-checklist.md). Known gap: no captions for videos (WCAG 1.2.2).

### German and English

Interface and feeds in German and English; visitors switch the language in the page header, the instance has a default language. All texts live in `packages/i18n`.

### Sign-in

Passkey or password, plus recovery codes (each works once). A password reset by email exists only with SMTP. No TOTP and no second factor. Sensitive actions ask for confirmation again.

![Sign-in](docs/screenshots/17-login.png)

![Settings: sign-in methods and color scheme](docs/screenshots/26-admin-einstellungen.png)

### Security

In short: origin check and CSRF token for all state-changing requests, session cookie `HttpOnly` and `SameSite=Strict`, files served only through one route with permission checks, input validated with Zod, frame protection for embeds. An internal review round ([report](docs/plans/sicherheitsrunde-ergebnis.md), in German) found no critical issues. No independent third-party review has taken place. Reporting, scope and limits: [SECURITY.md](SECURITY.md).

### Mobile

All views are built for narrow screens.

|                                                       |                                                        |                                                                  |
| ----------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------- |
| ![Mobile: start](docs/screenshots/33-mobil-start.png) | ![Mobile: post](docs/screenshots/34-mobil-beitrag.png) | ![Mobile: admin menu](docs/screenshots/35-mobil-admin-menue.png) |

## Architecture

Monorepo with pnpm workspaces, TypeScript, Node 22. Three processes behind a reverse proxy (Caddy, which fetches the HTTPS certificate):

```
Browser -> Caddy (80/443)
              |-- /api/*       -> API (Hono, :3001)
              '-- everything else -> Web (Astro SSR, :4321) -> API (server-side)

Worker (own container, same image) <-> SQLite (WAL) + storage (filesystem or S3)
```

| Package            | Contents                                                                         |
| ------------------ | -------------------------------------------------------------------------------- |
| `apps/api`         | Hono: sign-in, media, uploads (tus), file delivery, feeds, oEmbed, export/import |
| `apps/web`         | Astro with React islands: all pages, admin, feeds, embed, sitemap                |
| `apps/worker`      | Job queue, ffmpeg and sharp, daily backup, cleanup                               |
| `packages/config`  | Environment variables with Zod                                                   |
| `packages/db`      | Drizzle schema, SQLite, search index, backup, statistics                         |
| `packages/storage` | Storage adapters `local` and `s3`                                                |
| `packages/archive` | TAR writer and reader, export manifest                                           |
| `packages/i18n`    | Language files `de.json`, `en.json`                                              |

More: [Architecture](docs/en/architecture.md).

## Quick start (operation)

Requires a Linux server with Docker and Compose, ports 80/443 and a domain. In detail: [Quick start](docs/en/quickstart.md).

Recommended with the installer and checksum (`<release>` is public only after release):

```sh
for f in install.sh compose.yaml Caddyfile compose.image.yaml env.example SHA256SUMS; do
  curl -fsSLO <release>/$f
done
sha256sum -c SHA256SUMS             # must print "OK" for all five files
less install.sh                     # read it
mkdir docker && mv Caddyfile compose.image.yaml docker/ && mv env.example .env.example
sh install.sh --domain hy.example.org
```

The installer creates `.env` with random secrets, starts Compose and prints the setup link `/setup?token=...` once. With Docker Compose by hand: `cp .env.example .env`, fill in values (secrets: `openssl rand -hex 32`), `docker compose up -d`. All variables: [Configuration](docs/en/configuration.md).

## Run the demo yourself

Without Docker, straight from the repo (Node 22, pnpm 11, `pnpm install`):

```sh
pnpm demo:start    # builds if needed, starts API, worker, web and proxy, seeds demo data on first start
```

The demo then runs at <http://localhost:4300> (API 4301, web 4302; if a port is taken, the script uses the next free one and prints it). You see: the profile "Stille Stunde", 7 images, 3 reels, 2 videos, 2 podcast episodes, all four visibility levels, three collections and 30 days of sample statistics. Email and password are in `demo/.data/credentials.txt` after the first start (not in Git, randomly generated). Sign in at `/login`.

```sh
pnpm demo:stop             # stops the processes, data stays
pnpm demo:reset --yes      # deletes demo/.data and starts fresh
pnpm demo:screenshots      # regenerates docs/screenshots/*.png (demo must be running, needs Google Chrome)
rm -rf demo/.data demo/.run   # clean up (after demo:stop)
```

All images, videos and audio files in `demo/media/` are AI-generated and for demonstration only. The demo is meant for localhost only (`COOKIE_SECURE=false`, no SMTP). Details: [demo/README.md](demo/README.md) (German).

## Development

Node 22, pnpm 11.

```sh
pnpm install
pnpm dev:api       # API with restart on changes
pnpm dev:web       # Astro dev server
pnpm test          # Vitest, all packages
pnpm typecheck
pnpm lint          # ESLint and prettier --check
pnpm build
pnpm e2e           # Playwright scenarios against a test instance (installed Google Chrome)
pnpm a11y          # axe check and keyboard walkthrough against a test instance
```

`pnpm e2e` and `pnpm a11y` need `BASE_URL`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` of a test instance and change its color scheme; never run them against a real instance. Environment for local development, conventions and the Docker build: [Development](docs/en/development.md).

## Documentation

| Topic                                    | Deutsch                                         | English                                       |
| ---------------------------------------- | ----------------------------------------------- | --------------------------------------------- |
| Overview, installation, first steps      | [Schnellstart](docs/de/quickstart.md)           | [Quick start](docs/en/quickstart.md)          |
| Services, volumes, logs, update          | [Betrieb](docs/de/operations.md)                | [Operations](docs/en/operations.md)           |
| All environment variables                | [Konfiguration](docs/de/configuration.md)       | [Configuration](docs/en/configuration.md)     |
| Local, storage box, S3                   | [Speicher](docs/de/storage.md)                  | [Storage](docs/en/storage.md)                 |
| Database backup and restore              | [Backup](docs/de/backup.md)                     | [Backup](docs/en/backup.md)                   |
| Moving and archive format                | [Export und Import](docs/de/export-import.md)   | [Export and import](docs/en/export-import.md) |
| Feeds, embedding, search                 | [Teilen](docs/de/sharing.md)                    | [Sharing](docs/en/sharing.md)                 |
| Counters, cookies, logs, operator duties | [Statistik und Datenschutz](docs/de/privacy.md) | [Statistics and privacy](docs/en/privacy.md)  |
| Common errors                            | [Fehlersuche](docs/de/troubleshooting.md)       | [Troubleshooting](docs/en/troubleshooting.md) |
| Packages and processes                   | [Architektur](docs/de/architecture.md)          | [Architecture](docs/en/architecture.md)       |
| pnpm commands, tests, conventions        | [Entwicklung](docs/de/development.md)           | [Development](docs/en/development.md)         |

Other files (German):

| File                                                           | Contents                                                                                                                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/STATUS.md](docs/STATUS.md)                               | Project status and open items                                                                                                               |
| [docs/screenshots/README.md](docs/screenshots/README.md)       | List of all screenshots                                                                                                                     |
| [docs/a11y-checklist.md](docs/a11y-checklist.md)               | Manual accessibility check accompanying `pnpm a11y`                                                                                         |
| [docs/release.md](docs/release.md)                             | Release process (release-please)                                                                                                            |
| [docs/design/design-spec.md](docs/design/design-spec.md)       | Design foundations; also `m1-spec.md` to `m3-spec.md`, `tokens.css` and the text catalogs `copy.de.json`, `copy.en.json` in the same folder |
| [docs/plans/](docs/plans/e2e-ergebnis.md)                      | Plans per milestone and test reports (E2E, smoke tests, security round)                                                                     |
| [demo/README.md](demo/README.md)                               | Demo instance                                                                                                                               |
| [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) | Contributing, security reports (bilingual)                                                                                                  |

## Status and known limits

M0 to M3 are built and the final check has run (per [docs/STATUS.md](docs/STATUS.md): 843 tests, typecheck, lint and build green; browser round and internal security round done). What is missing before `v1.0.0` can only be done on real hardware.

**Not yet verified** (do not read as assured):

- Passkey sign-in with a real device (so far only with a virtual authenticator in the browser).
- Docker on a Linux server with a real domain and a Let's Encrypt certificate. The image has only been built and started as arm64 (Docker Desktop); amd64 (CI builds it via QEMU) is unverified.
- The installer in image mode: the image is published only after release.
- Podcast feeds against the directories' validators (e.g. Apple Podcasts, W3C Feed Validator) and in a real podcast app.
- S3 operation and password reset by SMTP.
- An independent third-party security review.

**Known limits:**

- No captions feature for videos and reels (WCAG 1.2.2). Operators with spoken content should add captions or a transcript in the post text.
- No TOTP and no two-factor sign-in. Without SMTP there is no password reset by mail. A soft account limit can block password sign-in for 15 minutes after many failed attempts; passkey and recovery code stay usable.
- One account per instance, no multi-user mode, no federation, no upload by API token, no HLS.
- The backup sits on the same disk as the data and does not cover media; back up media and `.env` separately.
- The export contains only originals, no account, no statistics; the import is additive and creates duplicates if the same archive is imported twice.
- One API process is intended: some limits (concurrent sign-in checks, passkey challenges, export tickets, the statistics counting limit) apply per process.
- Statistics are coarse (bot detection by heuristic, approximate numbers).
- The image is 1.4 GB (runtime with development dependencies because of `tsx`).
- `CONFIG_KEY` is required but not used in this version.

## Hosting with saas-instant

[saas-instant](https://github.com/gh-samk/saas-instant) creates and manages instances. [`saas-instant.manifest.yaml`](saas-instant.manifest.yaml) describes HySocial for it: health `/api/health`, setup status `/api/setup-status`, metrics `/api/metrics` (Bearer `METRICS_TOKEN`), invite link `/setup?token=...`. The control plane sets `SETUP_TOKEN`, `METRICS_TOKEN` and the secrets itself.

## Contributing

Issues and pull requests are welcome; please open an issue before larger changes. Before every pull request: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`. Conventional Commits, tests for new logic, UI text only in the language files, bilingual docs. Do not report vulnerabilities as issues. Details: [CONTRIBUTING](CONTRIBUTING.md), [SECURITY](SECURITY.md).

## License

[AGPL-3.0](LICENSE).
