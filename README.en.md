# HySocial

[Deutsch](README.md) · [English](README.en.md)

**A social media platform without algorithms, followers, likes or comments.**

![Start page of the demo instance](docs/screenshots/16-desktop-start.png)

## Vision

HySocial is a feed app for images, reels (9:16), videos (16:9), podcasts and short tweets that you host yourself, ideally in Europe. One instance belongs to one person: one account, no followers, no likes, no comments, no recommendation algorithms. Visitors look and listen, subscribe by RSS or embed posts on their own sites. Privacy is the foundation, not an add-on: statistics only count, anonymously, how often a post was opened or played, never by whom. Your data stays in your hands and can be exported at any time.

**Status:** version 1.2.1. The feature set (profile, tweets, content types, cover images, podcast cover, S3 backup target, AI access) is built. Some things are not yet verified on real hardware, see [Status and known limits](#status-and-known-limits). License: [AGPL-3.0](LICENSE).

## Features

The screenshots come from the [demo instance](#run-the-demo-yourself) "Stille Stunde" (German content); all demo media are AI-generated. An overview of all images is in [docs/screenshots](docs/screenshots/README.md). The interface in the screenshots is German; it is also available in English.

### A feed app instead of a grid

HySocial is built mobile-first and feels like an app: a bar at the bottom with Start, Tweets and More, a side bar on the desktop (the owner also sees "Admin" and "Create new" there). At the top of Start and Tweets sits the **profile header** with a round profile picture, name, short text, up to five links and the collections. Below it comes a filter bar; "All" shows one row per content type with the newest posts, every other filter is a feed showing one post after another. No likes, no comments, no followers, no recommendation algorithm: the order is always newest first. The account menu at the top right exists only for the owner, visitors see a sign-in icon. Each visitor sets language and light/dark under "More".

|                                                       |                                                          |                                                           |                                                         |
| ----------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------- |
| ![Mobile: Start](docs/screenshots/01-mobil-start.png) | ![Mobile: Reel](docs/screenshots/02-mobil-feed-reel.png) | ![Mobile: Podcast](docs/screenshots/05-mobil-podcast.png) | ![Mobile: Tweets](docs/screenshots/06-mobil-tweets.png) |

On larger screens the layout grows with them (tablet 820 pixels, desktop 1280 pixels; from 1200 pixels with search and tags in a right column):

![Desktop: Start](docs/screenshots/16-desktop-start.png)

### Reels, videos, images and podcast

Reels use the 9:16 format, videos 16:9; sources with other ratios are never cropped. Videos and reels start **muted on their own** in the feed (autoplay, can be switched off in the settings; never with reduced motion or data saver). The player bar on the picture offers pause, sound, **speed** (a slider with seven steps from 0.5 to 2.0) and **fullscreen**. A video or reel can get its own **cover image** (upload one or pick a frame from the video); without one, an automatic image is made.

The podcast has its own page with cover, episode list and a full player: start, pause, stop, 15 seconds back, 30 forward and speed 0.5 to 2.0.

|                                                             |                                                            |                                                       |
| ----------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------- |
| ![Mobile: Videos](docs/screenshots/03-mobil-feed-video.png) | ![Mobile: Images](docs/screenshots/04-mobil-feed-bild.png) | ![Mobile: Speed](docs/screenshots/13-mobil-tempo.png) |

### Tweets (up to 200 characters)

Tweets are short plain-text posts, at most 200 characters and 6 lines, public, link-only or private, with date and time. They have their own navigation entry, a page of their own each and an RSS feed. The owner writes them in a window right on the page or in the admin area (a table, edited in a window).

|                                                         |                                                       |
| ------------------------------------------------------- | ----------------------------------------------------- |
| ![Mobile: Tweets](docs/screenshots/06-mobil-tweets.png) | ![Mobile: Tweet](docs/screenshots/07-mobil-tweet.png) |

### Switching content types on and off

Images, reels, videos, podcasts and tweets can be switched off one by one (Settings, tab "Content"). A switched-off type disappears from navigation, filter bar, start page, feed, search and routes; the data is kept. At least one type stays on.

### Profile

Profile picture, short text (up to 300 characters) and up to five links (web address or email) are set under Admin > Profile; they appear in the header of the site.

![Settings: Profile](docs/screenshots/36-desktop-admin-profil.png)

### Admin area, mobile-first

The admin area has eight destinations in three groups: Content (Overview, Posts, Tweets, Collections), Publish (Sharing and feeds, Statistics) and System (Data, Settings). "Create new" opens a sheet: upload a photo or video, write a tweet, add a podcast episode. The overview shows key figures, recently published posts and the state of the instance.

|                                                                     |                                                                 |                                                         |                                                                               |
| ------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------- |
| ![Mobile: Overview](docs/screenshots/24-mobil-admin-uebersicht.png) | ![Mobile: Posts](docs/screenshots/25-mobil-admin-beitraege.png) | ![Mobile: New](docs/screenshots/26-mobil-admin-neu.png) | ![Mobile: Cover image](docs/screenshots/27-mobil-admin-beitrag-titelbild.png) |

![Desktop: Posts](docs/screenshots/31-desktop-admin-beitraege.png)

![Desktop: Tweets](docs/screenshots/33-desktop-admin-tweets.png)

### Resumable upload and background processing

Files up to 4 GB (default `MAX_UPLOAD_MB`, adjustable) upload via tus; an interrupted upload resumes after a reload. A separate worker process creates web variants and previews with ffmpeg and sharp. The media list shows progress as a status.

### Four visibility levels

Every post is public, reachable by link only, protected by a password, or private. To strangers, private and protected posts answer exactly like unknown addresses: the neutral page does not reveal whether the post exists.

### Collections

Posts of any type can be grouped into collections with their own order (public, link-only or private); every public collection has its own feed.

![Mobile: collection](docs/screenshots/08-mobil-sammlung.png)

### Search and tags

Search covers titles, descriptions and tags of public posts (SQLite FTS5). Tags lead to their own pages.

![Mobile: search](docs/screenshots/09-mobil-suche.png)

### Sharing: link preview, oEmbed, embedding, RSS, podcast RSS

Post pages carry Open Graph metadata and point to oEmbed. "Share" opens a sheet with the link; its "Embed" button shows the `<iframe>` code (no autoplay, no cookies) with a size choice and a preview (tweets cannot be embedded). Feeds exist for all posts, per type, for tweets and per public collection; `/feed/podcasts.xml` is the podcast feed. You decide who may embed: anywhere, only certain sites, or nowhere.

|                                                        |                                                           |
| ------------------------------------------------------ | --------------------------------------------------------- |
| ![Mobile: Share](docs/screenshots/11-mobil-teilen.png) | ![Mobile: Embed](docs/screenshots/12-mobil-einbetten.png) |

![Share settings](docs/screenshots/40-desktop-admin-teilen.png)

You upload the podcast cover directly in the “Podcast” area (its own image, independent of the image feed); it is cropped square and used for the feed and directories.

![Podcast settings](docs/screenshots/41-desktop-admin-podcast.png)

### Anonymous statistics

**Unique visits** are counted: the same visitor counts once per post within 30 minutes, reloading adds nothing. Only post, day and number are stored, without IP address, cookie or identifier (the short-lived daily key lives only in memory). Your own visits, embeds and known bots are not counted. Statistics can be filtered by period and media type; counting can be switched off. The numbers in the screenshot were written directly into the demo database, they are not real visits.

![Admin: statistics](docs/screenshots/34-desktop-admin-statistik.png)

### Export, import and backups

The export produces an open TAR archive with originals and all details including tweets and custom cover images (without account, statistics and keys); the import adds and overwrites nothing. The archive version stays 1: older HySocial versions silently discard tweets on import. The worker backs up the database daily and keeps the last 7 backups. A backup does not cover media files, see [Backup](docs/en/backup.md). As the **backup target** you choose "This server" or an S3-compatible storage (endpoint, bucket, credentials; the secret is stored encrypted and never shown again, private-network addresses are not allowed, saving works only after a successful test).

![Data: export, import, backups](docs/screenshots/35-desktop-admin-daten.png)

### Color schemes and dark mode

Three color schemes for the whole instance (Standard, Warm, High contrast), each in light and dark; every visitor sets light/dark and language for themselves (under "More", the owner also in Settings).

|                                                             |                                                                          |                                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------- |
| ![Warm scheme](docs/screenshots/22-mobil-farbwelt-warm.png) | ![High contrast scheme](docs/screenshots/23-mobil-farbwelt-kontrast.png) | ![Dark mode](docs/screenshots/19-mobil-dunkel-start.png) |

Also dark: [tweets](docs/screenshots/20-mobil-dunkel-tweets.png), [reel](docs/screenshots/21-mobil-dunkel-feed-reel.png).

### Accessibility

The target is WCAG 2.2 AA. At the m5 state the automated run `pnpm a11y` (axe) checked 47 views (public pages, admin area, all settings tabs) in 3 color schemes, light and dark, and 3 widths: 828 runs without a violation; the keyboard walkthrough also had none (as of 2026-11-26). The report for the M3 state is [docs/plans/e2e-ergebnis.md](docs/plans/e2e-ergebnis.md) (in German). Automation finds only part of the problems; there is a [manual checklist](docs/a11y-checklist.md). Known gap: no captions for videos (WCAG 1.2.2).

### German and English

Interface and feeds in German and English; visitors switch the language under "More", the instance has a default language. All texts live in `packages/i18n`.

### Sign-in

Passkey or password, plus recovery codes (each works once). A password reset by email exists only with SMTP. No TOTP and no second factor. Sensitive actions ask for confirmation again.

![Sign-in](docs/screenshots/18-desktop-anmeldung.png)

![Settings: sign-in methods, feed and thoughts, color scheme](docs/screenshots/38-desktop-admin-einstellungen-inhalt.png)

### AI access (MCP, off by default)

An AI agent can operate your site through the Model Context Protocol, but only after your explicit approval (Settings, tab "AI access"). Access keys have a name, three permission levels (read only, read and create drafts, read/write/publish) and an expiry date; they are created only with your password, shown once and can be revoked at any time. Everything an agent uploads stays a private **draft by AI** that only you publish. Details: [AI access](docs/en/mcp.md).

![Settings: AI access](docs/screenshots/39-desktop-admin-einstellungen-ki.png)

### Security

In short: origin check and CSRF token for all state-changing requests, session cookie `HttpOnly` and `SameSite=Strict`, files served only through one route with permission checks, input validated with Zod, frame protection for embeds. An internal review round ([report](docs/plans/sicherheitsrunde-ergebnis.md), in German) found no critical issues. No independent third-party review has taken place. Reporting, scope and limits: [SECURITY.md](SECURITY.md).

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

The demo then runs at <http://localhost:4300> (API 4301, web 4302; if a port is taken, the script uses the next free one and prints it). You see: the profile "Stille Stunde" with picture, short text and two links, 7 images, 3 reels (one with its own cover image), 2 videos (one with its own cover image), 2 podcast episodes, 10 tweets with time of day, one draft by AI (post and tweet), all four visibility levels, three collections and 30 days of sample statistics. Email and password are in `demo/.data/credentials.txt` after the first start (not in Git, randomly generated). Sign in at `/login`.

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
| AI agents via MCP (off by default)       | [KI-Zugang](docs/de/mcp.md)                     | [AI access](docs/en/mcp.md)                   |
| Organisation, invoicing, SEPA mandate    | [Organisationsdaten](docs/de/organisation.md)   | [Organisation data](docs/en/organisation.md)  |
| Common errors                            | [Fehlersuche](docs/de/troubleshooting.md)       | [Troubleshooting](docs/en/troubleshooting.md) |
| Packages and processes                   | [Architektur](docs/de/architecture.md)          | [Architecture](docs/en/architecture.md)       |
| pnpm commands, tests, conventions        | [Entwicklung](docs/de/development.md)           | [Development](docs/en/development.md)         |

Other files (German):

| File                                                           | Contents                                                                                                                                                                                                       |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/STATUS.md](docs/STATUS.md)                               | Project status and open items                                                                                                                                                                                  |
| [docs/screenshots/README.md](docs/screenshots/README.md)       | List of all screenshots                                                                                                                                                                                        |
| [docs/a11y-checklist.md](docs/a11y-checklist.md)               | Manual accessibility check accompanying `pnpm a11y`                                                                                                                                                            |
| [docs/release.md](docs/release.md)                             | Release process (by hand)                                                                                                                                                                                      |
| [docs/design/m5-spec.md](docs/design/m5-spec.md)               | Design (current, in German); replaces `m4-spec.md` and with it `design-spec.md` and `m1-spec.md` to `m3-spec.md` in the same folder, plus `m5-tokens.css` and the text catalogs `copy.de.json`, `copy.en.json` |
| [docs/plans/](docs/plans/e2e-ergebnis.md)                      | Plans per milestone and test reports (E2E, smoke tests, security round)                                                                                                                                        |
| [demo/README.md](demo/README.md)                               | Demo instance                                                                                                                                                                                                  |
| [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) | Contributing, security reports (bilingual)                                                                                                                                                                     |

## Status and known limits

M0 to M3 are built and the final check has run (M3 state per [docs/STATUS.md](docs/STATUS.md): typecheck, lint and build green; browser round and internal security round done). The reworked design (phase 5, m5: profile, tweets, content types, unique visits, cover images, S3 backup target, AI access) is built, not approved and not tagged. What is missing before `v1.0.0` can only be done on real hardware.

**Not yet verified** (do not read as assured):

- Safari and iOS on a real device: autoplay, scrolling, fullscreen and the player have so far only been tested in Chrome.
- Passkey sign-in with a real device (so far only with a virtual authenticator in the browser).
- Docker on a Linux server with a real domain and a Let's Encrypt certificate. The image has only been built and started as arm64 (Docker Desktop); amd64 (CI builds it via QEMU) is unverified.
- The installer in image mode: the image is published only after release.
- Podcast feeds against the directories' validators (e.g. Apple Podcasts, W3C Feed Validator) and in a real podcast app.
- S3 as backup target and storage with a real provider (so far only tested against a test store) and password reset by SMTP.
- An MCP client of a real AI program against a publicly reachable instance.
- Use with a screen reader (so far only automated checks and keyboard).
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

[saas-instant](https://github.com/gh-samk/saas-instant) creates and manages instances. [`saas-instant.manifest.yaml`](saas-instant.manifest.yaml) describes HySocial for it: health `/api/health`, setup status `/api/setup-status`, metrics `/api/metrics` (Bearer `METRICS_TOKEN`), invite link `/setup?token=...`. With `contract: 2` HySocial reconciles the organisation data with the control plane through `GET`/`PUT /api/organisation` and signed change notices: fields win by timestamp, the full IBAN is only available when the control plane fetches it, and the admin's corrections to account holder and BIC are adopted. See [Organisation data](docs/en/organisation.md). The compose file for Coolify is `docker-compose.coolify.yml`. The control plane sets `SETUP_TOKEN`, `METRICS_TOKEN`, `ORGANISATION_*` and the secrets itself; you get the setup link by email, and the setup page also accepts it pasted in.

## Contributing

Issues and pull requests are welcome; please open an issue before larger changes. Before every pull request: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`. Conventional Commits, tests for new logic, UI text only in the language files, bilingual docs. Do not report vulnerabilities as issues. Details: [CONTRIBUTING](CONTRIBUTING.md), [SECURITY](SECURITY.md).

## License

[AGPL-3.0](LICENSE).
