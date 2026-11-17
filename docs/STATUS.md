# Projektstand HySocial

Stand: 2026-11-17 · Version im Repo: 0.1.0 (noch nicht getaggt) · Branch `main`

## Wo wir sind

**M0 Fundament** ist implementiert und mehrfach geprüft, aber noch nicht abgenommen.
Der Stand ist als Zwischenstand committet. Es gibt noch keinen Tag und kein Release.

Fertig (Schritte 1–10 aus `docs/plans/M0-fundament.md`):
Monorepo (pnpm), API (Hono), Web (Astro + React-Inseln), Einrichtung per Setup-Link,
Anmeldung mit Passkey und Passwort, Wiederherstellungscodes, Passwort-Reset (nur mit SMTP),
Rate-Limit in SQLite, `/api/health`, `/api/setup-status`, `/api/metrics`, DE/EN-Texte,
Docker + Caddy, CI, release-please, Doku, AGPL-3.0.

Prüfstand: 126 Tests grün, Typecheck, Lint und Build sauber (Stand letzte FIX-Runde 4).
Tester: vier Runden, alle Findings der Runden 1–4 sind behoben.

## Was offen ist (Reihenfolge)

1. **Design-Nachprüfung im Browser** (`team-design-tester`). Wurde abgebrochen, weil Dutzende
   Browserfenster aufgingen. Beim nächsten Lauf Stichproben statt voller Matrix, ein Browser,
   vorher ansagen. Zu prüfen: Fehlerzusammenfassung verschwindet bei gültigen Feldern (Login,
   Recovery, Reset, Setup), Überschrift ohne Trennung mitten im Wort, Admin-Drawer „Menü",
   Setup-Zurück ohne „undefined:", `/setup` über falsche Adresse, Radios während busy gesperrt.
2. **Letzte Tester-Nachprüfung** (`team-tester`, kurz): W1–W3 aus Runde 4 sind behoben und
   durch Tests belegt, aber vom Tester noch nicht bestätigt.
3. **Sicherheitsprüfung** (`team-sicherheitspruefer`, Fable 5.2) erst nach PASS von 1 und 2.
   Dabei prüfen: amd64/x64-gnu-argon2 im Lockfile, Coolify-Kompatibilität des mitgelieferten
   Caddy (saas-instant erwartet evtl. `docker-compose.coolify.yml`).
4. Findings per `team-programmierer` (FIX) beheben, `team-tester` Nachprüfung.
5. Tag `v0.1.0` setzen. Nur mit Freigabe von Samuel.
6. Dann **M1 Kern** planen (Detailplan vor Beginn, wie bei M0), danach M2, M3 → **v1.0.0**
   öffentlich auf github.com/gh-samk.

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
- amd64-Image nie gebaut.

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
