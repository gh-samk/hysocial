# Release

## Deutsch

Tags und Releases gibt es ab `v1.0.0`. Eine Version für das ganze Repo: `package.json` (Wurzel), `apps/api`, `apps/web` und `apps/worker` tragen sie und müssen gleich sein. `appVersion` im Kennzahlen-Endpunkt liest `apps/api/package.json`; ein Test vergleicht sie mit der Wurzel.

Releases werden von Hand gemacht, wie `chore: release 1.0.0`:

1. Version in den vier `package.json` erhöhen, Abschnitt `## [x.y.z](…/compare/vA...vx.y.z) (Datum)` im `CHANGELOG.md` ergänzen, Versionsangaben in README und `docs/STATUS.md` nachziehen.
2. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` grün, committen (`chore: release x.y.z`) und pushen.
3. Annotiertes Tag setzen und pushen (`git tag -a vx.y.z -m "vx.y.z" && git push origin vx.y.z`), dann `gh release create vx.y.z --title vx.y.z --notes-file <CHANGELOG-Abschnitt>`.
4. Die Anhänge hängt der Workflow `release-assets` automatisch an; von Hand nur bei Bedarf über *Run workflow*.

## English

Tags and releases start at `v1.0.0`. One version for the whole repo: root `package.json`, `apps/api`, `apps/web` and `apps/worker` carry it and must be equal. `appVersion` in the metrics endpoint reads `apps/api/package.json`; a test compares it with the root.

Releases are done by hand, like `chore: release 1.0.0`:

1. Raise the version in the four `package.json` files, add a `## [x.y.z](…/compare/vA...vx.y.z) (date)` section to `CHANGELOG.md`, update the version mentions in README and `docs/STATUS.md`.
2. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green, commit (`chore: release x.y.z`) and push.
3. Create and push an annotated tag (`git tag -a vx.y.z -m "vx.y.z" && git push origin vx.y.z`), then `gh release create vx.y.z --title vx.y.z --notes-file <CHANGELOG section>`.
4. The workflow `release-assets` attaches the assets automatically; by hand only if needed via *Run workflow*.
