# Projektstand HySocial

Stand: 2026-11-18 · Version im Repo: 0.1.0 (noch nicht getaggt) · Branch `main`

## Wo wir sind

**M0 Fundament** ist fertig und abgenommen (Tester PASS-Stand nach Runde 5, Design-Stichprobe ohne
offene Befunde bis auf die Überschrift bei 768 px, die per Rechnung behoben ist und in der
End-E2E-Runde im Browser gegengeprüft wird). Version im Repo 0.1.0, noch kein Tag.

Entscheidung vom 2026-11-18: **M1 bis M3 am Stück bauen**, pro Meilenstein Selbsttests des
Programmierers plus ein kurzer Rauchtest (Haiku), am Ende **eine gebündelte E2E-Runde**
(Haiku führt aus, Sonnet bewertet Fehlschläge), dann **eine Sicherheits- und Fehlerrunde mit Fable**,
danach v1.0.0. Orchestrator Opus, Programmierer/Designer und Reparatur Sonnet, Prüfer Haiku
(bei zu vielen Fehlern Sonnet). Samuel wird benachrichtigt, wenn die Endprüfung erreicht ist.

Prüfstand M0: 131 Tests grün, Typecheck, Lint und Build sauber.

**M1 Kern**: Schritte 1 bis 12 sind gebaut (Storage, Datenmodell, Datei-Auslieferung, tus-Upload,
Worker, Prozessoren, Verwaltungs-API, Oberfläche, öffentliche Seiten, SEO, Docker/Compose mit
Worker-Dienst). Es stehen aus: Rauchtest (Haiku, `docker compose up` auf sauberer Maschine) und
die gebündelte Endprüfung nach M3. Version bleibt 0.1.0 bis zur Freigabe.

## Nächste Schritte

1. M1 Kern: Rauchtest aus `docs/plans/M1-kern.md` durchlaufen, Befunde beheben.
2. M2 Teilen/Abonnieren, dann M3 Betrieb.
3. Endprüfung: E2E-Runde, Fable-Runde, FIX, v1.0.0 (Tag nur mit Freigabe).

## Bekannte Lücken in M0 (bewusst offen)

- Echter Passkey-Durchlauf im Browser mit Gerät fehlt (nur Mocks getestet). Vor v0.1.0 nötig.
- Einstellungsseite fehlt (Passkey hinzufügen, Passwort ändern, Codes neu erzeugen).
- Eigene 404-Seite fehlt.
- Keine Playwright-E2E-Tests im Repo.
- Rate-Limit und Parallelitätsdeckel gelten pro API-Prozess (im Speicher).
- `/reset` prüft vor dem Zählen (Token hat 256 Bit, akzeptiert).
- `docs/design/design-spec.md` nennt noch `app.loading` und `setNewMethod` (im Code entfernt)
  und 147 statt 152 Schlüssel.
- H4 `reauth`-Meldung fehlt, bis die Passwort-ändern-Seite gebaut wird.
- amd64/arm64-Image mit ffmpeg und sharp nur in CI gebaut, nie auf einer echten Zielmaschine gestartet.

## Aufgaben für Samuel (nicht Code)

- Zugangsdaten aus der alten `.env` des PHP-Projekts rotieren (DB, `SMTP_ENCRYPTION_KEY`).
- Namen/Branding der Plattform festlegen (offen).
- Passkey-Test mit Gerät.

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
