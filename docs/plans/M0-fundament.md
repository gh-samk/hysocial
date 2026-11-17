# M0 – Fundament

Ziel: Ein lauffähiges, leeres Gerüst, das `saas-instant` ausrollen kann und in das sich der Besitzer sicher einloggt. Keine Medien-Funktionen (die kommen in M1).

## Ergebnis (Definition of Done)
- `docker compose up` startet App + Caddy; `GET /api/health` → `{"status":"ok"}`.
- Erst-Setup per Link `/setup?token=<SETUP_TOKEN>` legt den Besitzer an, danach `410`.
- Anmeldung mit Passkey oder Passwort, Wiederherstellungscodes, Rate-Limit.
- Oberfläche in Deutsch und Englisch umschaltbar, Hell/Dunkel.
- CI läuft grün (Lint, Typen, Tests, Build, Docker-Image), AGPL-3.0 und README liegen vor.
- Release `0.1.0` (Tag, noch privat).

## Instanz-Vertrag (aus `saas-instant/docs/instance-contract.md`)
- Env von der Verwaltung: `APP_URL`, `SETUP_TOKEN`, `METRICS_TOKEN`, `SMTP_*`, `NODE_ENV`, `COOKIE_SECURE`, `SESSION_SECRET`, `CONFIG_KEY` (`POSTGRES_PASSWORD`, `JWT_SECRET` werden ignoriert, wir nutzen SQLite).
- Pflicht: `GET /api/health`, ohne Auth, 2xx.
- Optional (wir deklarieren beide): `GET /api/setup-status` → `{"benoetigtSetup":bool}`; `GET /api/metrics` mit `Authorization: Bearer <METRICS_TOKEN>` (konstante Zeit, sonst 401/403) → `datenbank`, `aktivePersonen` (`null`), `kreise` (`null`), `letzterEintragAm`, `letzteAnmeldungAm`, `appVersion`, `organisationsnameStimmt` (`null`). Keine Personendaten.
- Setup-Token einmalig: nach Erfolg `410`, nie loggen.
- Datenvolumen wird nie gelöscht → alle Daten unter einem Pfad (`/data`: SQLite, später Medien lokal).
- Manifest-Beispiel für HySocial (Pfade, `instanceEnv`) wird als `saas-instant.manifest.yaml` im Repo abgelegt.

## Schritte

| # | Aufgabe | Agent |
|---|---|---|
| 1 | Monorepo: `pnpm` Workspaces, `apps/api` (Hono), `apps/web` (Astro + React), `packages/db` (Drizzle + SQLite), `packages/i18n`, `packages/config`; TypeScript strict, ESLint/Prettier, Vitest | programmierer |
| 2 | Konfiguration: typisierte Env-Prüfung (zod), fehlende Pflichtwerte → klarer Start-Fehler | programmierer |
| 3 | DB: Schema `owner`, `credential` (Passkey/Passwort), `recovery_code`, `session`, `setup_state`; Migrationen beim Start; WAL-Modus; jede Tabelle mit `owner_id`, außer `rate_limit` (Zähler je IP/Konto-Schlüssel, gehört bewusst keinem Besitzer) | programmierer |
| 4 | Endpunkte: `/api/health`, `/api/setup-status`, `/api/metrics`; Setup-Flow mit einmaligem Token | programmierer |
| 5 | Auth: Passkeys (SimpleWebAuthn), Passwort (argon2id), Wiederherstellungscodes (einmalig anzeigen, gehasht speichern), Sessions (httponly, SameSite, rotierend), Rate-Limit pro IP und Konto, CSRF; Passwort-Reset per Mail nur wenn `SMTP_*` gesetzt, Link-Host aus `APP_URL` | programmierer |
| 6 | Design-Grundlage (Skill `ui-ux-pro-max`): Tokens (Farbe, Typo, Abstände), Hell/Dunkel, Fokus-Stile, `prefers-reduced-motion`; Seiten: Setup, Login, Recovery, Leere Startseite, Verwaltungs-Shell | designer → programmierer |
| 7 | i18n: Texte nur in `de`/`en`-Dateien, Browsersprache + Instanz-Standard; Test, dass kein hartkodierter Text bleibt | programmierer |
| 8 | Docker: Multi-Stage-Image (Node 22, nicht-root), `compose.yaml` (app, caddy), Volume `/data`, Healthcheck; Worker-Container erst M1 | programmierer |
| 9 | CI (GitHub Actions): Lint, Typecheck, Tests, Build, Image; Conventional-Commits-Prüfung; Dependabot | programmierer |
| 10 | Repo-Hygiene: AGPL-3.0 `LICENSE`, `.gitignore` (inkl. `.env`, `data/`), `.env.example`, README (de/en), `CONTRIBUTING`, `SECURITY.md` | programmierer |
| 11 | Prüfung: Tester (Auth-Fälle, Vertrag, Token-Einmaligkeit, Rate-Limit), Design-Tester (Mobile/Tablet/Desktop, Hell/Dunkel, Tastatur, Kontrast) | tester, design-tester |
| 12 | Sicherheitsprüfung des M0-Stands, Findings beheben, Nachprüfung, Tag `v0.1.0` | sicherheitspruefer → programmierer → tester |

Parallel möglich: Schritt 6 (Design) mit 3–5; Schritt 8–10 nach 1–2.

## Verifikation
- Unit/Integration: Env-Prüfung, Setup-Token (einmalig, `410` danach), Auth-Flows, Rate-Limit, Metrics-Token (konstante Zeit, 401 ohne Token).
- End-to-End (Playwright): Setup → Passkey/Passwort-Login → Recovery-Login → Logout; DE/EN; Hell/Dunkel.
- `docker compose up` auf sauberem Rechner; Health und Setup-Link manuell prüfen; Rolle der Verwaltung mit Testinstanz in `saas-instant` (Coolify) ausprobieren.
- axe/Lighthouse für Barrierefreiheit der Login- und Setup-Seiten.

## Entscheidungen, die in M0 noch zu treffen sind
- Endgültiger Name im UI/Branding (Repo heißt `hysocial`).
- Genaue Manifest-Pfade/`instanceEnv` (Abgleich mit `saas-instant/docs/manifest.md`).
- Web-Server-Aufteilung: Astro (Node-Adapter) und Hono hinter Caddy auf getrennten Pfaden (`/api/*` → Hono) im selben Container oder zwei Prozesse; Vorschlag: ein Container, zwei Prozesse, ein Port nach außen.
