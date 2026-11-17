# Mitmachen / Contributing

**Deutsch:** Issues und Pull Requests sind willkommen. Vor größeren Änderungen bitte ein Issue anlegen.
**English:** Issues and pull requests are welcome. Please open an issue before larger changes.

## Setup

Node 22, pnpm 11. `pnpm install`. Vor jedem PR / before every PR:

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

## Regeln / Rules

- Conventional Commits, auch für den PR-Titel (wird beim Squash zur Commit-Nachricht): `feat: …`, `fix: …`, `docs: …`, `chore: …`. Versionen und Changelog erzeugt release-please daraus. Bis M3 bleibt es bei 0.x.
- Tests für neue Logik und mindestens einen Fehlerfall.
- UI-Texte nur in den Sprachdateien (de und en), nie hart im Code.
- Keine Secrets im Repo. Sicherheitslücken nicht als Issue melden, siehe [SECURITY.md](SECURITY.md).
- Beiträge stehen unter der [AGPL-3.0](LICENSE).
