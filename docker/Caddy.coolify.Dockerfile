# Caddy mit eingebauter Konfiguration für Coolify: dort gibt es keine Bind-Mounts aus dem Repo.
FROM caddy:2.11.9
COPY docker/Caddyfile.coolify /etc/caddy/Caddyfile
