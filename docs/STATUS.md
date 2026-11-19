# Projektstand HySocial

Stand: 2026-11-19 · Version im Repo: 0.1.0 (nicht getaggt, bleibt so bis zur Freigabe von Samuel) · Branch `main`

## Wo wir sind

**M0 bis M3 sind gebaut.** Die Rauchtests M1 bis M3 sind durchlaufen, die Befunde daraus sind behoben.
Es steht die **Endprüfung** an, danach die Freigabe und der Tag `v1.0.0`:

1. E2E-Runde mit Browser (`pnpm e2e`, `pnpm a11y`; Gerüst liegt in `e2e/`).
2. Passkey-Durchlauf mit echtem Gerät.
3. Docker und Caddy auf einer echten Maschine (`docker compose up`, `caddy validate`, Installer aus den Release-Dateien, Wiederherstellung mit Docker).
4. Podcast-Validatoren gegen den Feed.
5. Sicherheits- und Fehlerrunde mit Fable, Befunde per FIX, Nachprüfung.
6. Freigabe durch Samuel, Repo öffentlich, Release-PR, Tag `v1.0.0`.

Inhalt je Meilenstein: M0 Fundament (Setup, Anmeldung mit Passwort/Passkey/Wiederherstellungscode,
Sitzungen, Re-Auth), M1 Kern (Storage, Upload, Worker, Verwaltung, öffentliche Seiten, Docker/Compose),
M2 Teilen/Abonnieren (Suche, Tags, Sammlungen, Feeds, oEmbed, Embed), M3 Betrieb (Export/Import,
Backups, anonyme Statistik, Kennzahlen, Einstellungsseite mit Themes, 404/500, Installer, Doku DE/EN,
Release-Vorbereitung).

## Offene Lücken

- Nie im Browser oder mit Gerät geprüft: echter Passkey-Durchlauf, Teilen-Dialog, Kopf-Navigation bei 1024 px, Sammlungs-Raster, Überschrift bei 768 px.
- Docker, Caddy und das Image (amd64/arm64 mit ffmpeg und sharp) wurden nie auf einer echten Zielmaschine gestartet; die Wiederherstellung ist nur lokal ohne Docker durchgespielt.
- Podcast-Feed noch nicht mit externen Validatoren geprüft.
- Rate-Limit-Zähler liegen in der Datenbank (nur gehashte Schlüssel, Bereinigung durch Worker und API-Start); nur der Parallelitätsdeckel für Anmeldeprüfungen, Export-Tickets, Passkey-Challenges und die Zählgrenze je Minute liegen im Prozessspeicher (ein API-Prozess).
- Die 404-Seite eines Beitrags (`/p/<id>`) ist bewusst nicht dieselbe Vorlage wie `/gibt-es-nicht`: sie zeigt dieselbe neutrale Seite mit Passwortfeld für unbekannte, private und passwortgeschützte Beiträge (kein Existenzorakel).
- `CONFIG_KEY` ist Pflicht, wird aber im Code nicht verwendet (nur Längenprüfung).
- Das Image wird erst nach der Freigabe veröffentlicht (Job `release-image` ist auskommentiert); der Installer im Image-Modus ist ohne veröffentlichtes Image nicht prüfbar.

## Aufgaben für Samuel (nicht Code)

- Zugangsdaten aus der alten `.env` des PHP-Projekts rotieren (DB, `SMTP_ENCRYPTION_KEY`).
- Namen und Branding der Plattform festlegen (offen).
- Passkey-Test mit Gerät.
- Nach der Endprüfung freigeben und das Repo öffentlich stellen.

## Festgelegte Entscheidungen

Siehe Plan: `~/.claude/plans/ich-m-chte-meine-hysocial-replicated-fiddle.md` und
`docs/plans/M0-fundament.md`. Kurzfassung: eine Instanz = ein Nutzer, TypeScript-Neuschreibung,
Hono + Astro + React-Inseln, SQLite + Storage-Adapter, AGPL-3.0, SemVer + Conventional Commits,
release-please, v1.0.0 nach M3, Betrieb über saas-instant (Instanz-Vertrag).

## Arbeitsweise

- Programmieren mit Skill `ponytail`, Oberfläche mit `ui-ux-pro-max`.
- Hauptsession ist Orchestrator und schreibt keinen Produktivcode. Ablauf:
  `team-programmierer`/`team-designer` → `team-tester`/`team-design-tester` →
  `team-sicherheitspruefer` → FIX → Nachprüfung.
- Tester nacheinander laufen lassen und währenddessen keinen Code ändern oder bauen.
  Test-Server (Ports 4321, 8080, 3001) hinterher beenden. `pnpm start` des Nutzers in
  `apps/api` nicht anfassen.
- Commits: Conventional Commits.
