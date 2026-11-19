# Installation / Installation

## Deutsch

Voraussetzung: Linux-Server mit Docker und Compose-Plugin, Ports 80 und 443 frei, eine Domain, die auf den Server zeigt. Der Installer braucht kein `sudo` und schreibt nur in den aktuellen Ordner.

Empfohlen: herunterladen, Prüfsumme vergleichen, lesen, ausführen. `<release>` ist die Adresse der Release-Dateien (erst nach Freigabe des Repos öffentlich).

```sh
curl -fsSLO <release>/install.sh
curl -fsSLO <release>/install.sh.sha256
sha256sum -c install.sh.sha256      # muss "install.sh: OK" melden
less install.sh                     # lesen
```

Im Ordner mit `compose.yaml` und `docker/` (Repo-Checkout oder die Release-Dateien) ausführen:

```sh
sh install.sh --domain hy.example.org      # oder ohne Flag: fragt nach der Domain
sh install.sh --dry-run --domain hy.example.org   # zeigt nur, was passieren würde
```

Optionen: `--domain`, `--yes` (keine Rückfragen, `--domain` oder `HYSOCIAL_DOMAIN` nötig), `--dry-run`.

Der Installer erzeugt `.env` (Rechte `0600`) mit Zufallsgeheimnissen, startet `docker compose up -d`, wartet auf `/api/health` und gibt den Setup-Link aus, solange die Einrichtung offen ist. Eine vorhandene `.env` wird nie verändert; fehlen Pflichtwerte, bricht er mit einer Liste ab. `.env` getrennt sichern.

Nur zusätzlich und auf eigenes Risiko (führt fremden Code ungeprüft aus): `curl -fsSL <release>/install.sh | sh -s -- --domain hy.example.org`. Das umgeht die Prüfsumme.

Ohne Dockerfile im Ordner nutzt der Installer die fertigen Images (`docker/compose.image.yaml`, Version über `HYSOCIAL_VERSION`).

## English

Requirements: a Linux server with Docker and the Compose plugin, ports 80 and 443 free, a domain pointing at the server. The installer needs no `sudo` and only writes to the current folder.

Recommended: download, compare the checksum, read, run. `<release>` is the release files URL (public only after the repo is released).

```sh
curl -fsSLO <release>/install.sh
curl -fsSLO <release>/install.sh.sha256
sha256sum -c install.sh.sha256      # must print "install.sh: OK"
less install.sh                     # read it
```

Run it in the folder containing `compose.yaml` and `docker/` (repo checkout or the release files):

```sh
sh install.sh --domain hy.example.org
sh install.sh --dry-run --domain hy.example.org   # only shows what would happen
```

Options: `--domain`, `--yes` (no prompts, needs `--domain` or `HYSOCIAL_DOMAIN`), `--dry-run`.

It creates `.env` (mode `0600`) with random secrets, runs `docker compose up -d`, waits for `/api/health` and prints the setup link while setup is still pending. An existing `.env` is never modified; if required values are missing it aborts and lists them. Back up `.env` separately.

Only as an extra, at your own risk (runs unverified remote code): `curl -fsSL <release>/install.sh | sh -s -- --domain hy.example.org`. This skips the checksum.

Without a `Dockerfile` in the folder the installer uses the prebuilt images (`docker/compose.image.yaml`, version via `HYSOCIAL_VERSION`).
