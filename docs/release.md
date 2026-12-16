# Release

## Deutsch

Tags und Releases gibt es ab `v1.0.0`. Eine Version für das ganze Repo: `package.json` (Wurzel), `apps/api`, `apps/web`, `apps/worker` und `.release-please-manifest.json` tragen sie und müssen gleich sein. `appVersion` im Kennzahlen-Endpunkt liest `apps/api/package.json`; ein Test vergleicht sie mit dem Manifest.

release-please darf in diesem Repo keine Pull Requests anlegen („GitHub Actions is not permitted to create or approve pull requests“). Releases werden deshalb von Hand gemacht, wie `chore: release 1.0.0`:

1. Version in den fünf Dateien erhöhen, Abschnitt `## [x.y.z](…/compare/vA...vx.y.z) (Datum)` im `CHANGELOG.md` im Stil von release-please ergänzen, Versionsangaben in README und `docs/STATUS.md` nachziehen.
2. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` grün, committen (`chore: release x.y.z`) und pushen.
3. Tag `vx.y.z` setzen und pushen, GitHub-Release mit dem Text aus dem CHANGELOG anlegen.

## English

Tags and releases start at `v1.0.0`. One version for the whole repo: root `package.json`, `apps/api`, `apps/web`, `apps/worker` and `.release-please-manifest.json` carry it and must be equal. `appVersion` in the metrics endpoint reads `apps/api/package.json`; a test compares it with the manifest.

release-please may not open pull requests in this repo ("GitHub Actions is not permitted to create or approve pull requests"). Releases are therefore done by hand, like `chore: release 1.0.0`:

1. Raise the version in the five files, add a `## [x.y.z](…/compare/vA...vx.y.z) (date)` section to `CHANGELOG.md` in release-please style, update the version mentions in README and `docs/STATUS.md`.
2. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green, commit (`chore: release x.y.z`) and push.
3. Create and push tag `vx.y.z`, create the GitHub release with the text from the CHANGELOG.
