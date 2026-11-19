# Architecture

Monorepo with pnpm workspaces, TypeScript, Node 22.

## Processes

```
Browser -> Caddy (80/443)
              |-- /api/*       -> API (Hono, :3001)
              '-- everything else -> Web (Astro SSR, :4321) -> API (server-side, API_URL)

Worker (own container, same image) <-> SQLite (WAL) + storage
```

- **API** (`apps/api`, Hono): sign-in (passkey, password, recovery codes, reset), media, uploads (tus), file delivery with permission checks, collections, feed data, oEmbed, statistics, backup status, export and import, metrics. Runs with `tsx`.
- **Web** (`apps/web`, Astro with React islands): all pages, admin area, feeds, embed, sitemap. Sets the frame protection headers in its middleware and calls the API server-side.
- **Worker** (`apps/worker`): queue (table `job`), processing with ffmpeg and sharp, daily backup, statistics cleanup, heartbeat file.
- `docker/start.sh` starts API and web in one container. Caddy is a plain proxy.

## Packages

| Package            | Contents                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------ |
| `packages/config`  | Environment variables with Zod (`env.ts`)                                                        |
| `packages/db`      | Drizzle schema, migrations (`drizzle/`), opening SQLite, search index (FTS5), backup, statistics |
| `packages/storage` | Storage adapters `local` and `s3`                                                                |
| `packages/archive` | TAR writer and reader, manifest schema of the export                                             |
| `packages/i18n`    | Language files `de.json`, `en.json`, `createT`                                                   |

## Data

SQLite in WAL mode (`${DATA_DIR}/hysocial.db`), migrations run on opening. Files in storage under server-assigned keys. The owner is a single account; tables carry `owner_id`. An upload lands in `tmp/uploads`, the worker creates variants (`original`, `web`, previews) and stores them. The search index (`search_idx`) is kept up to date on changes and checked at API start.

## Security boundaries

Origin check for all changing requests, CSRF token bound to the session, session cookie `HttpOnly` and `SameSite=Strict`, re-authentication for sensitive actions, the file route as the only delivery path, internal counting route blocked by Caddy. Details and limits: [SECURITY.md](../../SECURITY.md).

## Hosting with saas-instant

`saas-instant.manifest.yaml` describes the instance for [saas-instant](https://github.com/gh-samk/saas-instant): health `/api/health`, setup status `/api/setup-status`, metrics `/api/metrics` (Bearer `METRICS_TOKEN`), invite link `/setup?token=...`. The control plane sets `SETUP_TOKEN`, `METRICS_TOKEN` and the secrets itself. `kreise` and `organisationsnameStimmt` stay `null`; `aktivePersonen` is 1 if the owner signed in within the last 30 days, otherwise 0.
