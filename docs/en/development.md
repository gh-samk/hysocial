# Development

Requirements: Node 22, pnpm 11.

```sh
pnpm install
pnpm dev:api     # API with restart on changes (:3001)
pnpm dev:web     # Astro dev server (:4321), /api is forwarded to the API
```

The API reads its configuration from the environment; the code loads no `.env`. Example for local development (`APP_URL` must match the address in the browser, otherwise the origin check rejects requests):

```sh
export APP_URL=http://localhost:4321 COOKIE_SECURE=false DATA_DIR=./data
export SETUP_TOKEN=dev-setup-token-0000 METRICS_TOKEN=dev-metrics-token-00 \
  SESSION_SECRET=dev-session-secret-0 CONFIG_KEY=dev-config-key-00000
pnpm dev:api
```

Start the worker with `pnpm --filter @hysocial/worker start` (needs `ffmpeg` on the `PATH`). The `data/` folder is not in Git.

## Checks

Before every pull request:

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

- `pnpm lint`: ESLint and `prettier --check .` (`docs/` is excluded from Prettier).
- `pnpm format`: formats with Prettier.
- `pnpm test`: Vitest, all packages.
- `pnpm typecheck`, `pnpm build`: in all packages.
- `pnpm db:generate`: generates a Drizzle migration from the schema. Drizzle does not know the search index `search_idx`; review the generated migration by hand.

## Conventions

- Tests sit next to the code (`*.test.ts`). Pure logic first; API tests with `openDb(":memory:")` and `createApp(...).request(...)`. Every new logic gets tests, at least one error case.
- UI text only in `packages/i18n/src/de.json` and `en.json`, never hard-coded. Tests check that both files have the same keys and that no fixed text sits in the code.
- Validate input at every trust boundary with Zod; log errors without contents or secrets.
- No new dependencies without a reason. No secrets in the repo.
- **Conventional Commits** (`feat:`, `fix:`, `docs:`, `chore:` ...), also for the PR title. release-please derives versions and changelog from them. Before 1.0 a breaking change only bumps the minor version.
- Accessibility: the repeatable check (`pnpm a11y`) and the manual checklist belong to the `e2e/` package and `docs/a11y-checklist.md`; they are introduced separately from the rest of the docs.
- Browser for `pnpm a11y` and `pnpm e2e`: the default is the installed Google Chrome (no download). `E2E_CHANNEL=chromium` uses the bundled Playwright Chromium (run `pnpm e2e:install` once first), `E2E_CHANNEL=msedge` Microsoft Edge. If the browser is missing, the run stops with a hint; nothing is ever downloaded automatically.

## Docker locally

`docker compose build` builds the image from the `Dockerfile` (build with pnpm, runtime on `node:22-bookworm-slim` with ffmpeg). The build and start on a real target machine have not yet been checked, see [Status](../../README.en.md#status-and-known-limits).
