# Architektur

Monorepo mit pnpm-Workspaces, TypeScript, Node 22.

## Prozesse

```
Browser -> Caddy (80/443)
              |-- /api/*        -> API (Hono, :3001)
              '-- alles andere  -> Web (Astro SSR, :4321) -> API (serverseitig, API_URL)

Worker (eigener Container, gleiches Image) <-> SQLite (WAL) + Speicher
```

- **API** (`apps/api`, Hono): Anmeldung (Passkey, Passwort, Wiederherstellungscodes, Reset), Medien, Uploads (tus), Datei-Auslieferung mit Rechteprüfung, Sammlungen, Feeds-Daten, oEmbed, Statistik, Backup-Status, Export und Import, Kennzahlen. Läuft mit `tsx`.
- **Web** (`apps/web`, Astro mit React-Inseln): alle Seiten, Verwaltung, Feeds, Embed, Sitemap. Setzt die Frame-Schutz-Header in der Middleware und ruft die API serverseitig auf.
- **Worker** (`apps/worker`): Warteschlange (Tabelle `job`), Verarbeitung mit ffmpeg und sharp, tägliches Backup, Statistik-Aufräumen, Heartbeat-Datei.
- `docker/start.sh` startet API und Web in einem Container. Caddy ist reiner Proxy.

## Pakete

| Paket              | Inhalt                                                                                        |
| ------------------ | --------------------------------------------------------------------------------------------- |
| `packages/config`  | Umgebungsvariablen mit Zod (`env.ts`)                                                         |
| `packages/db`      | Drizzle-Schema, Migrationen (`drizzle/`), SQLite-Öffnung, Suchindex (FTS5), Backup, Statistik |
| `packages/storage` | Speicher-Adapter `local` und `s3`                                                             |
| `packages/archive` | TAR-Writer und -Reader, Manifest-Schema des Exports                                           |
| `packages/i18n`    | Sprachdateien `de.json`, `en.json`, `createT`                                                 |

## Daten

SQLite im WAL-Modus (`${DATA_DIR}/hysocial.db`), Migrationen laufen beim Öffnen. Dateien im Storage unter serverseitig vergebenen Schlüsseln. Der Besitzer ist ein einzelnes Konto; Tabellen tragen `owner_id`. Der Upload landet in `tmp/uploads`, der Worker erzeugt Varianten (`original`, `web`, Vorschauen) und legt sie im Speicher ab. Der Suchindex (`search_idx`) wird bei Änderungen nachgeführt und beim API-Start geprüft.

## Sicherheitsgrenzen

Origin-Prüfung für alle ändernden Anfragen, CSRF-Token an die Sitzung gebunden, Sitzungscookie `HttpOnly` und `SameSite=Strict`, Re-Auth für sensible Aktionen, Datei-Route als einzige Auslieferung, interne Zählroute durch Caddy gesperrt. Details und Grenzen: [SECURITY.md](../../SECURITY.md).

## Hosting mit saas-instant

`saas-instant.manifest.yaml` beschreibt die Instanz für [saas-instant](https://github.com/gh-samk/saas-instant): Health `/api/health`, Setup-Status `/api/setup-status`, Kennzahlen `/api/metrics` (Bearer `METRICS_TOKEN`), Einladungslink `/setup?token=...`. Die Verwaltung setzt `SETUP_TOKEN`, `METRICS_TOKEN` und die Geheimnisse selbst. `kreise` und `organisationsnameStimmt` bleiben `null`; `aktivePersonen` ist 1, wenn sich der Besitzer in den letzten 30 Tagen angemeldet hat, sonst 0.
