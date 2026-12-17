# Changelog

Dieses Änderungsprotokoll wird bei jedem Release von Hand ergänzt (siehe docs/release.md).
This changelog is updated by hand with every release (see docs/release.md).

## [1.2.1](https://github.com/gh-samk/hysocial/compare/v1.2.0...v1.2.1) (2026-12-17)

### Build

- Release-Anhänge (install.sh, compose.yaml, Caddyfile, compose.image.yaml, env.example, SHA256SUMS) hängt jetzt der Workflow `release-assets` an; release-please entfällt, Releases entstehen von Hand ([3c3813e](https://github.com/gh-samk/hysocial/commit/3c3813e))

## [1.2.0](https://github.com/gh-samk/hysocial/compare/v1.1.0...v1.2.0) (2026-12-16)

### Features

- Organisationsvertrag v2 mit SaaS-Instant ([46df697](https://github.com/gh-samk/hysocial/commit/46df697191a10360c844b54c12bbd13a590a4420))

## [1.1.0](https://github.com/gh-samk/hysocial/compare/v1.0.0...v1.1.0) (2026-12-15)

### Features

- Coolify-Instanz mit eigener Compose-Datei und Einrichtungsseite ohne Server-Befehle ([3a54f36](https://github.com/gh-samk/hysocial/commit/3a54f36c0e3095e6f9aacc02e8bc9c33fd6d63d6))

### Bug Fixes

- Coolify-Instanz nach Prüfung: Client-IP, Healthcheck, Einfügen des Einrichtungslinks ([ee1a828](https://github.com/gh-samk/hysocial/commit/ee1a82885cfc2bb2975bbd9f701f9ec3854e8df8))
- YAML-Anker in docker-compose.coolify.yml ausgeschrieben ([8671115](https://github.com/gh-samk/hysocial/commit/8671115904d43c5f829acaca36724b22523b734a))

## 1.0.0 (2026-11-28)

Erste stabile Version: Feed-App für Bilder, Reels, Videos, Podcasts und Tweets, Profil, Inhaltsarten, eigenes Podcast-Cover, Export/Import und Sicherungen (inkl. S3), KI-Zugang (MCP).
First stable release: feed app for images, reels, videos, podcasts and tweets, profile, content types, own podcast cover, export/import and backups (incl. S3), AI access (MCP).
