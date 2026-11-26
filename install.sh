#!/bin/sh
# HySocial-Installer. Läuft im Ordner mit compose.yaml (Repo oder Release-Dateien), ohne sudo.
# Erst herunterladen, Prüfsumme vergleichen, lesen, dann ausführen (siehe docs/install.md).
# Optionen: --domain <host|url>  --yes (keine Rückfragen)  --dry-run (nichts schreiben oder starten)
#           --show-setup-link (Setup-Link auch bei vorhandener .env ausgeben)
set -eu

domain=${HYSOCIAL_DOMAIN:-}
yes=0
dry=0
created=0
show=0
while [ $# -gt 0 ]; do
  case $1 in
    --domain) [ $# -ge 2 ] || { echo "--domain braucht einen Wert" >&2; exit 2; }; domain=$2; shift ;;
    --yes) yes=1 ;;
    --dry-run) dry=1 ;;
    --show-setup-link) show=1 ;;
    -h | --help) sed -n '2,5p' "$0"; exit 0 ;;
    *) echo "Unbekannte Option: $1" >&2; exit 2 ;;
  esac
  shift
done

die() { echo "Fehler: $*" >&2; exit 1; }
say() { echo "$*"; }

command -v docker >/dev/null 2>&1 || die "docker nicht gefunden. Bitte Docker installieren: https://docs.docker.com/engine/install/"
docker compose version >/dev/null 2>&1 || die "Das Compose-Plugin fehlt ('docker compose version' schlägt fehl)."
docker info >/dev/null 2>&1 || die "Der Docker-Daemon antwortet nicht. Läuft Docker, und darf dieser Benutzer darauf zugreifen?"
[ -f compose.yaml ] || die "compose.yaml nicht im aktuellen Ordner. Im Projektordner ausführen."

# Build aus dem Repo, sonst fertiges Image.
if [ -f Dockerfile ]; then
  dc() { docker compose "$@"; }
else
  [ -f docker/compose.image.yaml ] || die "docker/compose.image.yaml fehlt."
  dc() { docker compose -f compose.yaml -f docker/compose.image.yaml "$@"; }
fi

# Ports 80/443 nur prüfen, wenn unser Caddy nicht schon läuft und nc vorhanden ist.
if command -v nc >/dev/null 2>&1 && [ -z "$(docker compose ps -q caddy 2>/dev/null || true)" ]; then
  for p in 80 443; do
    if nc -z 127.0.0.1 "$p" >/dev/null 2>&1; then
      if [ "$dry" -eq 1 ]; then say "Warnung: Port $p ist belegt."; else die "Port $p ist belegt. Anderen Dienst beenden und erneut starten."; fi
    fi
  done
fi

required="APP_URL SETUP_TOKEN METRICS_TOKEN SESSION_SECRET CONFIG_KEY"
getenv() { sed -n "s/^$1=//p" .env | tail -n 1; }

if [ -f .env ]; then
  # Vorhandene .env wird nie verändert; fehlen Pflichtwerte, brechen wir ab.
  missing=""
  for k in $required; do [ -n "$(getenv "$k")" ] || missing="$missing $k"; done
  [ -z "$missing" ] || die "Vorhandene .env bleibt unverändert, aber es fehlen:$missing. Bitte von Hand ergänzen (siehe .env.example)."
  say ".env vorhanden und vollständig, wird nicht verändert."
else
  if [ -z "$domain" ]; then
    [ "$yes" -eq 0 ] || die "Mit --yes bitte --domain angeben."
    printf "Domain (z. B. hy.example.org): "
    read -r domain
  fi
  case $domain in
    http://* | https://*) url=$domain ;;
    localhost | localhost:* | 127.0.0.1) url=http://$domain ;;
    *) url=https://$domain ;;
  esac
  url=${url%/}
  # Nur Host (mit optionalem Port) erlaubt: schützt .env und Caddyfile vor Zeichen, die dort Befehle wären.
  case $url in *[!A-Za-z0-9.:/_-]*) die "Ungültige Domain." ;; esac
  host=${url#*://}
  case $host in "" | */* | :* | *: | *:*[!0-9]*) die "Ungültige Domain." ;; esac
  secure=true
  case $url in http://*) secure=false ;; esac

  if [ "$dry" -eq 1 ]; then
    say "[dry-run] würde .env (0600) mit APP_URL=$url und neuen Zufallswerten für ${required#APP_URL } anlegen."
  else
    rand() { od -An -tx1 -N32 /dev/urandom | tr -d ' \n'; }
    umask 077
    {
      grep -Ev "^(APP_URL|COOKIE_SECURE|SETUP_TOKEN|METRICS_TOKEN|SESSION_SECRET|CONFIG_KEY)=" .env.example
      echo
      echo "# Vom Installer erzeugt"
      echo "APP_URL=$url"
      echo "COOKIE_SECURE=$secure"
      echo "SETUP_TOKEN=$(rand)"
      echo "METRICS_TOKEN=$(rand)"
      echo "SESSION_SECRET=$(rand)"
      echo "CONFIG_KEY=$(rand)"
    } >.env
    chmod 600 .env
    created=1
    say ".env angelegt (Rechte 0600). Bitte getrennt vom Server sichern: Ohne SESSION_SECRET ist eine Wiederherstellung unvollständig (CONFIG_KEY verschlüsselt das S3-Secret der Sicherungen; ohne ihn muss es neu eingegeben werden)."
  fi
fi

if [ "$dry" -eq 1 ]; then
  say "[dry-run] würde 'docker compose up -d' ausführen und auf /api/health warten."
  exit 0
fi

dc up -d || die "docker compose up -d ist fehlgeschlagen."

say "Warte auf /api/health (bis zu 3 Minuten) ..."
n=0
until dc exec -T app node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" >/dev/null 2>&1; do
  n=$((n + 1))
  [ "$n" -lt 36 ] || die "App wurde nicht gesund. Logs: docker compose logs app"
  sleep 5
done
say "App läuft."

# Setup-Link nur, solange die Einrichtung aussteht UND diese .env neu angelegt wurde oder --show-setup-link gesetzt ist:
# so landet das Token bei Folgeläufen (CI, Logs, Terminalverlauf) nicht erneut in der Ausgabe.
need=$(dc exec -T app node -e "fetch('http://127.0.0.1:3001/api/setup-status').then(r=>r.json()).then(j=>console.log(j.benoetigtSetup))" 2>/dev/null || true)
if [ "$need" = "true" ]; then
  if [ "$created" -eq 1 ] || [ "$show" -eq 1 ]; then
    say "Einrichtung: $(getenv APP_URL)/setup?token=$(getenv SETUP_TOKEN)"
    say "Diesen Link jetzt öffnen. Bei späteren Läufen gibt es ihn nur mit --show-setup-link."
  else
    say "Einrichtung steht noch aus. Link mit 'sh install.sh --show-setup-link' ausgeben."
  fi
else
  say "Einrichtung ist bereits abgeschlossen."
fi
