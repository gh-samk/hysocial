# Betrieb

## Dienste

`compose.yaml` definiert drei Dienste:

| Dienst   | Image                   | Aufgabe                                                                                                                                |
| -------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `app`    | gebaut aus `Dockerfile` | Ein Container, zwei Prozesse (`docker/start.sh`): API (Hono, Port 3001) und Web (Astro, Port 4321). Stirbt einer, endet der Container. |
| `worker` | dasselbe Image          | Verarbeitet Medien mit ffmpeg und sharp, schreibt täglich das Datenbank-Backup, räumt Statistik auf, schreibt den Heartbeat.           |
| `caddy`  | `caddy:2.11.8`          | Reverse-Proxy mit automatischem HTTPS. Liefert keine Dateien selbst aus; Dateien gibt nur die API nach Rechteprüfung heraus.           |

Alle drei starten mit `restart: unless-stopped`. `caddy` wartet, bis `app` gesund ist. `app` und `worker` laden dieselbe `.env`.

## Ports

Nach außen veröffentlicht sind nur 80 und 443 (Caddy). Die Ports 3001 (API) und 4321 (Web) bleiben im Compose-Netz. Caddy leitet `/api/*` an die API und alles andere an Astro. `/api/internal/*` beantwortet Caddy mit 404, damit die interne Zählroute nicht von außen erreichbar ist.

Setzt du einen eigenen Reverse-Proxy davor, beachte:

- Er muss den `Origin`-Header unverändert durchreichen, und `APP_URL` muss exakt der Adresse im Browser entsprechen (Schema, Host, Port).
- Für `/embed/*` darf er keine eigenen Frame-Header (`X-Frame-Options`, `Content-Security-Policy`) setzen, sonst überschreibt er die Einbettungsrichtlinie.
- Uploads (`/api/uploads`) und Import (`/api/import`) nicht puffern und nicht zeitlich begrenzen. Der Upload arbeitet in Teilen zu je 8 MiB, ein Anfragelimit des Proxys muss mindestens so groß sein.
- Die Client-IP für die Rate-Limits kommt aus dem letzten `X-Forwarded-For`-Eintrag, aber nur, wenn die Verbindung von einer privaten Adresse kommt. Steht vor Caddy ein weiterer Proxy, sehen alle Besucher aus Sicht von Caddy wie eine IP aus und teilen sich die Limits: in Caddy `trusted_proxies` auf diesen Proxy setzen und die API (Port 3001) wo möglich nur an 127.0.0.1 binden.

## Volumes

| Volume         | Inhalt                                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `data`         | `/data`: `hysocial.db` (+ `-wal`, `-shm`), `media/` (bei `local`), `tmp/` (Uploads, Verarbeitung, Import), `backups/`, `worker.heartbeat`. |
| `caddy_data`   | Zertifikate und Caddy-Zustand. Nicht löschen, sonst holt Caddy Zertifikate neu (Ratenbegrenzung der Aussteller).                           |
| `caddy_config` | Caddy-Konfigurationsstand.                                                                                                                 |

Sichere `data` und die `.env`, siehe [Backup](backup.md). Nie `docker compose down -v` ausführen: das löscht alle Volumes samt Daten.

Das Image läuft als Benutzer `node` (UID 1000). Ersetzt du das Volume durch einen Ordner auf dem Host, muss er für diese UID beschreibbar sein.

## Healthchecks

- `app`: `HEALTHCHECK` im `Dockerfile` ruft `/api/health` (API) und `/` (Web) auf; Intervall 30 s, Startzeit 20 s, 3 Versuche.
- `worker`: schreibt alle 10 Sekunden `/data/worker.heartbeat`. Der Check meldet unhealthy, wenn die Datei älter als 60 Sekunden ist.
- `caddy`: kein eigener Check.

`docker compose ps` zeigt den Zustand. Von außen: `GET /api/health` liefert `{"status":"ok"}`, `GET /api/setup-status` zeigt, ob die Einrichtung noch offen ist. `GET /api/metrics` (Header `Authorization: Bearer <METRICS_TOKEN>`) liefert `datenbank`, `aktivePersonen`, `letzterEintragAm`, `letzteAnmeldungAm`, `appVersion` und zwei weitere Felder, die `null` bleiben.

## Logs

```sh
docker compose logs -f app
docker compose logs -f worker
docker compose logs -f caddy
```

- `app`: Startmeldungen, "Suchindex neu aufgebaut" wenn der Index abwich, Fehler nur mit Fehlernamen (nie mit Inhalt, Passwörtern oder Tokens).
- `worker`: je Job eine Zeile mit Job-ID und Ergebnis oder Fehlercode, Backup-Zeile mit Dateiname und Größe.
- `caddy`: Betriebsmeldungen und Zertifikatsabwicklung. Die mitgelieferte Caddyfile schreibt keine Zugriffsprotokolle.
- Docker selbst speichert Container-Logs standardmäßig ohne Begrenzung. Richte eine Rotation ein (Option `max-size` und `max-file` am Log-Treiber), wenn der Server lange läuft.

## Ressourcen

Richtwert 1 vCPU und 1 GB RAM für `app` und `worker`. Videos umzuwandeln (ffmpeg) braucht kurzzeitig mehr CPU und RAM. Plane Platz ein für: Originale (bleiben dauerhaft), erzeugte Varianten, `tmp/` (Uploads und Import liegen dort kurz, bei einem Import also bis zur doppelten Archivgröße) und die Backups. Der Import prüft den freien Platz vor dem Start und lehnt sonst mit "Speicherplatz" ab.

## Update und Rollback

Migrationen der Datenbank laufen automatisch beim Start von `app` und `worker`. Sie gehen nur vorwärts: ein älteres Image kann mit einer neueren Datenbank nicht sicher arbeiten. Das Backup vor dem Update ist deshalb Pflicht.

**Update**

1. Backup anstoßen und die Datei abholen: in der Verwaltung unter "Daten" "Jetzt sichern", oder
   `docker compose exec worker ./node_modules/.bin/tsx src/backup-cli.ts`.
   Dazu `.env` und die Medien sichern, siehe [Backup](backup.md).
2. Release-Hinweise lesen (Changelog im Repo).
3. Neue Version holen und starten.
   - Aus dem Repo-Checkout: `git pull && docker compose build && docker compose up -d`.
   - Mit fertigen Images: `HYSOCIAL_VERSION=<x.y.z>` in der `.env` setzen (Standard `latest`), dann
     `docker compose -f compose.yaml -f docker/compose.image.yaml pull`
     `docker compose -f compose.yaml -f docker/compose.image.yaml up -d`.
4. Prüfen: `docker compose ps` (alle `healthy`), `/api/health`, Verwaltung öffnen, `appVersion` in `/api/metrics`.

**Rollback**

1. Dienste anhalten: `docker compose stop app worker`.
2. Alte Version einstellen (Checkout auf den alten Stand oder `HYSOCIAL_VERSION` zurück) und die Datenbank aus dem Backup von vor dem Update einspielen, siehe [Backup, Wiederherstellen](backup.md#wiederherstellen).
3. `docker compose up -d` (bzw. mit beiden Dateien) und wie beim Update prüfen.

Medien, die zwischen Backup und Rollback hochgeladen wurden, liegen noch im Speicher, aber nicht mehr in der Datenbank. Sie werden nicht automatisch wieder zugeordnet.
