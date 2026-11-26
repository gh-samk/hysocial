# Demo-Instanz

Eine lokale HySocial-Instanz „Stille Stunde“ mit Beispielinhalten, zum Ansehen im Browser und für Screenshots (README, Doku). Sie läuft ohne Docker direkt aus dem Repo: API, Worker, Web (Astro-Build) und ein kleiner Reverse-Proxy in Node als Ersatz für Caddy.

## Befehle

```sh
pnpm demo:start            # baut bei Bedarf, startet alles, legt beim ersten Start die Demo-Daten an
pnpm demo:stop             # beendet alle vier Prozesse, die Daten bleiben
pnpm demo:reset --yes      # löscht demo/.data und startet frisch (ohne --yes passiert nichts)
node demo/run.mjs status   # zeigt Prozesse, Ports und die Adresse
```

Adresse: <http://localhost:4300> (API 4301, Web 4302). Ist ein Port belegt, nimmt das Skript den nächsten freien aus 4300 bis 4399 und zeigt ihn an. Der Proxy und der Web-Prozess hören nur auf 127.0.0.1. Die API selbst bindet an alle Schnittstellen (Port 4301); Zugriff ohne Anmeldung gibt es dort nur auf Öffentliches.

## Zugangsdaten

`demo/.data/credentials.txt` (Rechte 0600, nicht im Git): E-Mail, Passwort, Passwort des geschützten Beitrags und die Wiederherstellungscodes. Die Werte entstehen beim ersten Start zufällig und stehen nirgends sonst. Anmelden unter `/login`.

## Was gezeigt wird

- Profil „Stille Stunde“ mit deutscher Beschreibung, Autorin, Kategorie, Sprache Deutsch und Titelbild; Profilbild (die Show-Grafik), Kurztext und zwei Links; Theme `standard`; alle Inhaltsarten (Bilder, Reels, Videos, Podcasts, Tweets) und Autoplay eingeschaltet, der KI-Zugang ausgeschaltet.
- 7 öffentliche Bilder, 3 Reels, 2 Videos, 2 Podcast-Folgen (Staffel 1, nicht explizit; Folge 1 mit eigenem Cover, Folge 2 ohne, sie zeigt das Podcast-Cover) mit Titeln, Beschreibungen und Tags; ein Video und ein Reel haben ein eigenes Titelbild (natur, stadt, herbst, kaffee, ruhe, ...). Alles läuft durch den echten tus-Upload und den Worker.
- 10 Tweets in verschiedenen Längen, einer mit genau 200 Zeichen, zwei mit mehreren Zeilen, einer nur per Link, einer privat; sie haben verschiedene Uhrzeiten über etwa vier Tage und eigene Aufrufzahlen.
- Ein Entwurf von KI als Beitrag (privat, ein Bild) und als Tweet. Sie sind in der Datenbank als KI-Entwurf gekennzeichnet; es gibt keinen Zugangsschlüssel, und der KI-Zugang bleibt aus.
- Alle vier Sichtbarkeitsstufen: öffentlich, nur per Link (ein Bild, ein Tweet), Passwort (ein Bild), privat (ein Entwurf, ein Tweet).
- Drei Sammlungen: „Ruhige Momente“ (öffentlich, gemischte Typen, eigene Reihenfolge), eine öffentliche Podcast-Sammlung und eine Sammlung nur per Link.
- Statistik über 30 Tage mit Wochenrhythmus über alle Medienarten (Besuche und Wiedergaben, bei Bildern und Tweets nur Besuche) und ein Backup. Die Zähler werden direkt in die Demo-Datenbank geschrieben, sie sind keine echten Besuche.

## Screenshots

`pnpm demo:screenshots` fotografiert die laufende Demo nach `docs/screenshots/` (Liste: [docs/screenshots/README.md](../docs/screenshots/README.md)), nur lesend; als einzige Änderung wechselt es kurz die Farbwelt und stellt sie auf `standard` zurück. Das Bild des KI-Zugangs entsteht nur gegen eine Wegwerf-Instanz (`DEMO_DIR` gesetzt): Das Skript schaltet den Zugang kurz ein, legt einen Schlüssel an und widerruft ihn wieder. Die Skripte kennen zwei Umgebungsvariablen für eine Wegwerf-Instanz neben der echten Demo, zum Beispiel für Tests: `DEMO_DIR=<Ordner>` (statt `demo/`, dort liegen `.data` und `.run`) und `DEMO_PORT_BASE=4500` (erste von drei Ports). Beides bei `start`, `stop`, `reset` und `screenshots` gleich setzen.

## Hinweise

- Formate: Reels `reel-*.mp4` sind 480×854 (9:16), Videos `video-*.mp4` 854×480 (16:9), Bilder 1168×880, Cover 1024×1024. Die Auflösung ist niedrig, die Podcast-Folgen sind nur wenige Sekunden lang.
- Alle Bilder, Videos und Audiodateien in `demo/media/` sind KI-generiert (Higgsfield) und gelten nur für Demozwecke. Nicht für andere Zwecke weiterverwenden.
- Die Demo ist nur für localhost gedacht: `COOKIE_SECURE=false`, kein SMTP, Geheimnisse in `demo/.data/env` (0600).
- Logs und PID-Dateien liegen in `demo/.run/` (`logs/api.log`, `worker.log`, `web.log`, `proxy.log`).

## Aufräumen

```sh
pnpm demo:stop
rm -rf demo/.data demo/.run
```

`demo/media/` gehört zum Repo und bleibt.
