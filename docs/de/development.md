# Entwicklung

Voraussetzungen: Node 22, pnpm 11.

```sh
pnpm install
pnpm dev:api     # API mit Neustart bei Änderungen (:3001)
pnpm dev:web     # Astro-Entwicklungsserver (:4321), /api wird an die API weitergeleitet
```

Die API liest ihre Konfiguration aus der Umgebung, es gibt keine `.env`-Ladung im Code. Beispiel für lokale Entwicklung (`APP_URL` muss der Adresse im Browser entsprechen, sonst lehnt die Origin-Prüfung ab):

```sh
export APP_URL=http://localhost:4321 COOKIE_SECURE=false DATA_DIR=./data
export SETUP_TOKEN=dev-setup-token-0000 METRICS_TOKEN=dev-metrics-token-00 \
  SESSION_SECRET=dev-session-secret-0 CONFIG_KEY=dev-config-key-00000
pnpm dev:api
```

Den Worker startest du mit `pnpm --filter @hysocial/worker start` (braucht `ffmpeg` im `PATH`). Der Ordner `data/` ist nicht im Git.

## Prüfungen

Vor jedem Pull Request:

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

- `pnpm lint`: ESLint und `prettier --check .` (`docs/` ist von Prettier ausgenommen).
- `pnpm format`: formatiert mit Prettier.
- `pnpm test`: Vitest, alle Pakete.
- `pnpm typecheck`, `pnpm build`: in allen Paketen.
- `pnpm db:generate`: erzeugt eine Drizzle-Migration aus dem Schema. Drizzle kennt den Suchindex `search_idx` nicht; prüfe die erzeugte Migration von Hand.

## Konventionen

- Tests liegen neben dem Code (`*.test.ts`). Reine Logik zuerst; API-Tests mit `openDb(":memory:")` und `createApp(...).request(...)`. Jede neue Logik bekommt Tests, mindestens einen Fehlerfall.
- UI-Texte nur in `packages/i18n/src/de.json` und `en.json`, nie hart im Code. Tests prüfen, dass beide Dateien dieselben Schlüssel haben und keine festen Texte im Code stehen.
- Eingaben an jeder Vertrauensgrenze mit Zod validieren; Fehler loggen, ohne Inhalte oder Geheimnisse.
- Keine neuen Abhängigkeiten ohne Grund. Keine Secrets im Repo.
- **Conventional Commits** (`feat:`, `fix:`, `docs:`, `chore:` ...), auch für den PR-Titel. release-please erzeugt daraus Versionen und Changelog. Vor 1.0 erhöht ein Breaking Change nur die Minor-Version.
- Barrierefreiheit: Die wiederholbare Prüfung (`pnpm a11y`) und die manuelle Checkliste gehören zum Paket `e2e/` und zu `docs/a11y-checklist.md`; sie werden getrennt vom Rest der Doku eingeführt.
- Browser für `pnpm a11y` und `pnpm e2e`: Standard ist das installierte Google Chrome (kein Download). `E2E_CHANNEL=chromium` nutzt das gebündelte Playwright-Chromium (vorher einmal `pnpm e2e:install`), `E2E_CHANNEL=msedge` Microsoft Edge. Fehlt der Browser, bricht der Lauf mit einem Hinweis ab; geladen wird nie automatisch.

## Docker lokal

`docker compose build` baut das Image aus dem `Dockerfile` (Build mit pnpm, Laufzeit auf `node:22-bookworm-slim` mit ffmpeg). Der Build und der Start auf einer echten Zielmaschine sind noch nicht geprüft, siehe [Status](../../README.md#status-und-bekannte-grenzen).
