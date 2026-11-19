# Mitmachen / Contributing

**Deutsch:** Issues und Pull Requests sind willkommen. Vor größeren Änderungen bitte ein Issue anlegen.
**English:** Issues and pull requests are welcome. Please open an issue before larger changes.

## Setup

Node 22, pnpm 11. `pnpm install`. Lokal starten und Details: [Entwicklung](docs/de/development.md) / [Development](docs/en/development.md). Vor jedem PR / before every PR:

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

## Regeln / Rules

- Conventional Commits, auch für den PR-Titel (wird beim Squash zur Commit-Nachricht): `feat: …`, `fix: …`, `docs: …`, `chore: …`. Versionen und Changelog erzeugt release-please daraus; vor 1.0 erhöht ein Breaking Change nur die Minor-Version. / Conventional Commits, also for the PR title (it becomes the commit message on squash). release-please derives versions and changelog from them; before 1.0 a breaking change only bumps the minor version.
- Tests für neue Logik und mindestens einen Fehlerfall (`*.test.ts` neben dem Code). / Tests for new logic and at least one error case (`*.test.ts` next to the code).
- UI-Texte nur in den Sprachdateien (de und en), nie hart im Code. / UI text only in the language files (de and en), never hard-coded.
- Doku zweisprachig mit gleicher Gliederung: `docs/de/` und `docs/en/`. Aussagen am Code prüfen, Ungeprüftes als offen benennen. / Documentation is bilingual with the same structure: `docs/de/` and `docs/en/`. Check statements against the code and name unverified things as open.
- Barrierefreiheit: UI-Änderungen mit Tastatur und Kontrast prüfen; die Checkliste liegt in `docs/a11y-checklist.md`, die wiederholbare Prüfung `pnpm a11y` im Paket `e2e/`. / Accessibility: check UI changes with keyboard and contrast; the checklist is `docs/a11y-checklist.md`, the repeatable check `pnpm a11y` lives in the `e2e/` package.
- Keine Secrets im Repo. Sicherheitslücken nicht als Issue melden, siehe [SECURITY.md](SECURITY.md). / No secrets in the repo. Do not report vulnerabilities as issues, see [SECURITY.md](SECURITY.md).
- Beiträge stehen unter der [AGPL-3.0](LICENSE). / Contributions are licensed under the [AGPL-3.0](LICENSE).
