# Checkliste Barrierefreiheit (manuell)

Ergänzt `pnpm a11y` (axe, WCAG 2.2 AA, Tastaturdurchlauf). Automatik findet nur einen Teil der Probleme, diese Punkte prüft ein Mensch. Gegen eine localhost-Testinstanz mit Testdaten, in Hell und Dunkel, in allen drei Farbwelten.

## Automatisch vorab

```sh
# Standard: installiertes Google Chrome (kein Download). E2E_CHANNEL=msedge ist möglich.
# Ohne Chrome: pnpm e2e:install (lädt Chromium, nur Entwicklungsrechner), dann E2E_CHANNEL=chromium.
BASE_URL=http://localhost:4321 ADMIN_EMAIL=… ADMIN_PASSWORD=… pnpm a11y
```

Zugangsdaten kommen nur aus der Umgebung und stehen nie im Repo. Berichte (JSON und Text) landen in `$TMPDIR/hysocial-a11y` oder unter `A11Y_OUT`. Exit-Code 1 bei `serious` oder `critical`. `pnpm --filter @hysocial/e2e a11y:self-check` beweist, dass der Lauf Fehler findet.

Der Lauf prüft jede Ansicht in drei Farbwelten (`standard`, `warm`, `kontrast`) × Hell/Dunkel × 375/768/1280 px. Dafür stellt er die Einstellung "Farbwelt" der Testinstanz um und am Ende auf `standard` zurück: nur gegen eine Testinstanz laufen lassen. Das Tastaturskript läuft danach (`pnpm a11y` startet beide).

Die Browser-Szenarien (`pnpm e2e`) brauchen dieselbe Umgebung plus `SETUP_TOKEN` für eine frische Instanz. Sie legen Testbeiträge selbst an (kleine Dateien aus `e2e/fixtures/`), der Worker muss laufen. Export-Tickets sind auf 5 je Stunde begrenzt, ein Gesamtlauf braucht 3: ein zweiter Lauf binnen einer Stunde überspringt die Export-Szenarien (oder die Zähler der Testinstanz leeren). Der Passwort-Reset über Mail und ein echter Passkey mit Gerät sind nicht automatisierbar.

## Screenreader

Mindestens VoiceOver (macOS/Safari) und NVDA (Windows/Firefox) oder TalkBack.

- [ ] Seitentitel und Hauptüberschrift werden beim Laden genannt, genau eine `h1`.
- [ ] Orientierungspunkte: Kopf, Navigation, Hauptbereich lassen sich per Rotor/Liste anspringen.
- [ ] Skip-Link wird angesagt und führt in den Hauptbereich.
- [ ] Formulare: jedes Feld nennt Label, Pflicht, Hilfetext und Fehler; Fehlerzusammenfassung erhält den Fokus.
- [ ] Statusmeldungen (Speichern, Upload-Fortschritt, Export gestartet) werden ohne Fokuswechsel angesagt.
- [ ] Dialoge (Teilen, Re-Auth, Löschen): Titel wird genannt, Hintergrund nicht erreichbar, nach dem Schließen steht der Fokus auf dem Auslöser.
- [ ] Bilder haben sinnvollen Text oder sind als dekorativ stumm; Medien-Player sind bedienbar und beschriftet.
- [ ] Statistik: Diagramm hat eine Tabellenalternative mit denselben Werten.
- [ ] 404- und 500-Seite nennen Fehler und Ausweg.

## Zoom und Reflow

- [ ] 200 % Browser-Zoom bei 1280 px Fensterbreite: nichts abgeschnitten, nichts überlappt, kein waagerechtes Scrollen außer bei Tabellen.
- [ ] 400 % (entspricht 320 px): Inhalt fließt einspaltig, Navigation bleibt bedienbar.
- [ ] Nur Text vergrößern (Schriftgröße 200 % im Browser): Beschriftungen bleiben lesbar, Buttons wachsen mit.
- [ ] Zielgrößen mindestens 24 × 24 px (Touch bei 375 px prüfen).

## forced-colors (Windows Kontrastmodus) und Farben

- [ ] Emulation in den DevTools (Rendering → `forced-colors: active`): Text, Rahmen, Fokusring und Buttons bleiben sichtbar.
- [ ] Icons und Statusanzeigen tragen Bedeutung nicht nur über Farbe.
- [ ] `prefers-reduced-motion: reduce`: keine nötigen Animationen, Autoplay aus.
- [ ] Farbwelt "Hoher Kontrast" in Hell und Dunkel: alle Linien deutlich.

## Tastatur (Ergänzung zu `keyboard.mjs`)

- [ ] Alles, was die Maus kann, geht per Tastatur, auch Upload, Sammlungen sortieren, Reel-Vollbild.
- [ ] Tab-Reihenfolge folgt der visuellen Reihenfolge; Fokus nie verdeckt (Kopfleiste, Dialog).
- [ ] Hinweise aus dem Bericht "nicht per Tab erreicht" einzeln als gewollt oder Fehler einordnen.

## Ergebnis

Befunde mit Ansicht, Gerät, Hilfsmittel und Zuordnung in `docs/plans/m3-rauchtest-ergebnis.md` eintragen.
