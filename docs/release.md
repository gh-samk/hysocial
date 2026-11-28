# Release v1.0.0

## Deutsch

Stand: Vorabversion `0.x`. Es gibt keinen Tag und kein Release. Vor 1.0 erhöht ein Breaking Change nur die Minor-Version (`bump-minor-pre-major`).

Eine Version für das ganze Repo: `package.json` (Wurzel), `apps/api`, `apps/web`, `apps/worker` und `.release-please-manifest.json` tragen sie; release-please hält sie gleich. `appVersion` im Kennzahlen-Endpunkt liest `apps/api/package.json`; ein Test vergleicht sie mit dem Manifest.

### Wechsel auf 1.0.0

Nicht dauerhaft in die Konfiguration schreiben. Gezielt: leerer Commit auf `main` mit dem Footer `Release-As: 1.0.0`:

    git commit --allow-empty -m "chore: release 1.0.0" -m "Release-As: 1.0.0"

release-please öffnet daraufhin den Release-PR für 1.0.0.

### Voraussetzung auf GitHub

release-please legt den Release-PR mit dem `GITHUB_TOKEN` an. Dafür muss im Repo unter Settings, Actions, General, Workflow permissions die Option „Allow GitHub Actions to create and approve pull requests“ eingeschaltet sein. Sonst scheitert der Lauf mit „GitHub Actions is not permitted to create or approve pull requests“.

### Checkliste: vom Endprüfungsstand zu v1.0.0

1. Freigabe durch Samuel nach Endprüfung und Sicherheitsprüfung.
2. Secret-Scan der gesamten Git-Historie, z. B. `gitleaks detect --source . --log-opts="--all"`; Fundstellen rotieren, nicht nur löschen.
3. Lizenzen und Hinweise der Abhängigkeiten prüfen (z. B. `pnpm licenses list`); nötige NOTICE-Angaben ergänzen; Lizenz des Projekts festlegen.
4. `pnpm audit` ohne offene hohe/kritische Meldungen.
5. `pnpm lint && pnpm typecheck && pnpm test && pnpm build` grün, CI grün.
6. Repo öffentlich stellen (nur Samuel).
7. Release-Job `release-image` in `.github/workflows/release-please.yml` einkommentieren (ghcr.io, Tags `x.y.z`, `x.y`, `latest`); Image bauen und signieren (z. B. `cosign sign`).
8. `Release-As: 1.0.0`-Commit setzen, Release-PR prüfen und mergen. Das erzeugt Tag `v1.0.0`, das GitHub-Release und die Anhänge `install.sh`, `compose.yaml`, `Caddyfile`, `compose.image.yaml`, `env.example` und `SHA256SUMS`.
9. Installation aus dem Release auf frischem Server prüfen (`docs/install.md`).

## English

Current state: pre-release `0.x`. No tag, no release. Before 1.0 a breaking change only bumps the minor version.

One version for the whole repo: root, `apps/api`, `apps/web`, `apps/worker` and `.release-please-manifest.json`; release-please keeps them equal. `appVersion` in the metrics endpoint reads `apps/api/package.json`; a test compares it with the manifest.

GitHub prerequisite: release-please opens the release PR with the `GITHUB_TOKEN`. Turn on Settings, Actions, General, Workflow permissions, "Allow GitHub Actions to create and approve pull requests"; otherwise the run fails with "GitHub Actions is not permitted to create or approve pull requests".

To switch to 1.0.0, push an empty commit to `main` with the footer `Release-As: 1.0.0` (see above). Do not put `release-as` in the config permanently.

Checklist: owner approval; secret scan of the full git history (gitleaks); dependency licenses/NOTICE; `pnpm audit`; all checks green; make the repo public (owner only); enable `release-image` job, build and sign the image; push the `Release-As` commit, review and merge the release PR (creates tag `v1.0.0`, GitHub release, `install.sh`, `compose.yaml`, `Caddyfile`, `compose.image.yaml`, `env.example` and `SHA256SUMS`); verify an install from the release.
