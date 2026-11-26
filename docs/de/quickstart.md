# Überblick und Schnellstart

HySocial ist eine selbst gehostete Plattform für Bilder, Reels, Videos und Podcasts ohne Algorithmen, Follower, Likes und Kommentare. Eine Instanz gehört einer Person. Die Software läuft als Docker-Compose-Stack aus drei Diensten (`app`, `worker`, `caddy`), Daten liegen in SQLite und im Dateisystem oder in S3.

Weiter: [Betrieb](operations.md) · [Konfiguration](configuration.md) · [Speicher](storage.md) · [Backup](backup.md) · [Export und Import](export-import.md) · [Teilen](sharing.md) · [Statistik und Datenschutz](privacy.md) · [KI-Zugang](mcp.md) · [Fehlersuche](troubleshooting.md) · [Architektur](architecture.md) · [Entwicklung](development.md)

## Voraussetzungen

- Linux-Server mit Docker und dem Compose-Plugin (`docker compose version` muss funktionieren).
- Ports 80 und 443 frei und von außen erreichbar.
- Eine Domain, die auf den Server zeigt. Caddy holt dafür automatisch ein HTTPS-Zertifikat.
- Richtwert: 1 vCPU und 1 GB RAM für `app` und `worker` zusammen, dazu Platz für Medien und Backups. Das Umwandeln von Videos braucht kurzzeitig mehr.

## Installation mit dem Installer

Der Installer braucht kein `sudo` und schreibt nur in den aktuellen Ordner. Empfohlener Weg: herunterladen, Prüfsumme vergleichen, lesen, ausführen. `<release>` ist die Adresse der Release-Dateien; sie ist erst nach der Freigabe des Repos öffentlich.

```sh
for f in install.sh compose.yaml Caddyfile compose.image.yaml env.example SHA256SUMS; do
  curl -fsSLO <release>/$f
done
sha256sum -c SHA256SUMS             # muss für alle fünf Dateien "OK" melden
less install.sh                     # lesen
mkdir docker && mv Caddyfile compose.image.yaml docker/ && mv env.example .env.example
```

Ausführen im Ordner, der `compose.yaml` und `docker/` enthält (Checkout des Repos oder die Release-Dateien):

```sh
sh install.sh --domain hy.example.org
sh install.sh --dry-run --domain hy.example.org   # zeigt nur, was passieren würde
```

Optionen: `--domain` (oder Umgebungsvariable `HYSOCIAL_DOMAIN`), `--yes` (keine Rückfragen, `--domain` nötig), `--dry-run`.

Was der Installer tut:

1. Prüft `docker`, `docker compose`, den Docker-Daemon und die Ports 80/443 (wenn `nc` vorhanden ist).
2. Legt `.env` mit Rechten `0600` an: `.env.example` plus `APP_URL`, `COOKIE_SECURE` und vier Zufallswerte (`SETUP_TOKEN`, `METRICS_TOKEN`, `SESSION_SECRET`, `CONFIG_KEY`). Eine vorhandene `.env` wird nie verändert; fehlen Pflichtwerte, bricht er mit einer Liste ab.
3. Startet `docker compose up -d` und wartet bis zu drei Minuten auf `/api/health`.
4. Gibt den Setup-Link `<APP_URL>/setup?token=<SETUP_TOKEN>` aus, solange die Einrichtung offen ist. Spätere Läufe geben ihn nicht wieder aus.

Liegt kein `Dockerfile` im Ordner (reine Release-Dateien), nutzt der Installer die fertigen Images über `docker/compose.image.yaml`. Das Image wird erst mit der Freigabe veröffentlicht. Später brauchen `up` und `pull` dann immer beide Dateien, siehe [Betrieb](operations.md#update-und-rollback).

Nur als Zusatz und auf eigenes Risiko (führt Fremdcode ungeprüft aus, umgeht die Prüfsumme): `curl -fsSL <release>/install.sh | sh -s -- --domain hy.example.org`.

**Sichere `.env` getrennt vom Server.** Ohne `SESSION_SECRET` und `CONFIG_KEY` ist eine Wiederherstellung unvollständig, siehe [Backup](backup.md).

## Installation von Hand

```sh
cp .env.example .env     # Werte eintragen, Geheimnisse: openssl rand -hex 32
docker compose up -d
```

Pflicht sind `APP_URL`, `SETUP_TOKEN`, `METRICS_TOKEN`, `SESSION_SECRET` und `CONFIG_KEY` (je mindestens 16 Zeichen). Alle Variablen: [Konfiguration](configuration.md). Zum lokalen Testen: `APP_URL=http://localhost` und `COOKIE_SECURE=false`.

Prüfen: `docker compose ps` zeigt `app` und `worker` als `healthy`, und `curl https://<domain>/api/health` liefert `{"status":"ok"}`.

## Erste Schritte

1. Setup-Link öffnen (`/setup?token=<SETUP_TOKEN>`). Der Assistent hat drei Schritte: Konto (Anzeigename, E-Mail), Anmeldung (Passkey oder Passwort mit mindestens 12 Zeichen), Wiederherstellungscodes. Öffne den Link über die Adresse aus `APP_URL`, von einer anderen Adresse aus wird er abgelehnt.
2. **Wiederherstellungscodes speichern.** Es sind zehn Codes, jeder gilt einmal, sie werden nur jetzt angezeigt. Bewahre sie getrennt von diesem Gerät auf.
3. Das Token gilt genau einmal. Danach ist die Einrichtung geschlossen, der Link liefert "bereits eingerichtet".
4. In der Verwaltung (`/admin`) unter "Medien" hochladen, Sichtbarkeit wählen (öffentlich, nur mit Link, Passwort, privat) und veröffentlichen. Der Worker erstellt Vorschauen und Web-Formate; bis dahin steht der Beitrag auf "Wird verarbeitet".
5. Unter "Einstellungen" Instanzname, Sprache, Theme und Statistik festlegen, unter "Teilen" Profil und Einbettungsrichtlinie, unter "Daten" das erste Backup prüfen.

Anmeldung später: `/login`, mit Wiederherstellungscode `/login/recovery`.

## Gedanken, Autoplay und Tempo

- **Gedanken** sind Kurzbeiträge aus reinem Text: 1 bis 200 Zeichen, höchstens 6 Zeilen, ohne Bilder. Sichtbarkeit: öffentlich, nur mit Link oder privat. Sie erscheinen im Tab "Gedanken", gemischt auf der Startseite und im Feed "Alles", auf einer eigenen Seite `/n/<id>` und im Feed `/feed/notes.xml`. Geschrieben werden sie in der Verwaltung über das "+" ("Kurzbeitrag schreiben").
- **Abschaltbar:** Unter "Einstellungen", "Feed und Gedanken", blendet "Gedanken anzeigen" den Bereich aus. Dann sind Tab, Seiten und Feed nicht erreichbar (404); die Texte bleiben gespeichert und sind nach dem Einschalten wieder da.
- **Autoplay:** Videos und Reels im Feed starten stumm, sobald sie im Bild sind; der Ton bleibt aus, bis ein Besucher ihn einschaltet. Der Schalter "Videos im Feed stumm automatisch abspielen" in denselben Einstellungen schaltet das ab, dann startet ein Video erst nach einem Tippen. Besucher mit reduzierter Bewegung oder Datensparmodus sehen nie Autoplay. Podcast-Folgen starten nie von selbst.
- **Tempo:** Der Podcast-Player und die Videos im Feed bieten Tempo 0,5 bis 2,0 (0,5, 0,75, 1, 1,25, 1,5, 1,75, 2). Die Wahl wird nicht gespeichert.

## Status und bekannte Grenzen

Siehe den Abschnitt "Status und bekannte Grenzen" in der [README](../../README.md#status-und-bekannte-grenzen).
