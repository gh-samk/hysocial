// Rauchtest B (Browser-Teil), Plan docs/plans/M3-betrieb.md. Nicht Gebautes steht als fixme mit Schritten.
import { scenario } from "./helpers.ts";

scenario("Einstellungsseite komplett per Tastatur bedienen", [
  "Anmelden",
  "/admin/settings nur mit Tab, Leertaste, Enter, Pfeiltasten bedienen",
  "Theme wählen, Instanzname ändern, Speichern, Meldung per Statusbereich angekündigt",
]);
scenario("Re-Auth-Dialog: öffnen, falsches Passwort, Esc, Fokus zurück", [
  "Passwort ändern oder Export auslösen",
  "falsches Passwort: Fehlermeldung am Feld, Fokus im Feld",
  "Esc schließt, Fokus auf dem Auslöser",
]);
scenario("Theme-Wechsel Hell/Dunkel/System × drei Themes in allen Ansichten bei 375/768/1280 px", [
  "PATCH /api/settings/site theme=standard|warm|kontrast",
  "Umschalter Hell/Dunkel/System je Ansicht",
  "kein Überlauf, Fokusring sichtbar, pnpm a11y ohne serious",
]);
scenario("Export im Browser herunterladen (Fortschritt, Abbruch)", [
  "/admin/data, Export starten, Passwort bestätigen",
  "download-Ereignis, Datei beginnt mit manifest.json",
  'zweiter Versuch mit Abbruch: Hinweis "abgebrochen"',
]);
scenario("Import mit Fortschritt und Fehlerliste", [
  "gültiges Archiv wählen: Prüfbericht",
  "defektes Archiv wählen: Fehlerliste, nichts importiert",
  "Import starten: Fortschritt, Ergebnis",
]);
scenario("Statistik: Diagramm und Tabellenalternative", [
  "/admin/data nach echten Aufrufen",
  "Diagramm hat Textalternative, Tabelle zeigt dieselben Werte",
]);
scenario("Embed zählt nicht (Netzwerk-Tab)", [
  "Embed auf fremdem Ursprung laden",
  "kein Aufruf von /api/internal/hit, Zähler unverändert (Zähler-Teil läuft in flow.spec.ts)",
]);
scenario("pnpm a11y und Tastaturdurchlauf ohne schwere Verstöße", [
  "BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD setzen",
  "pnpm a11y: Exit 0, Bericht im Ausgabeverzeichnis",
  "Befunde nach docs/plans/m3-rauchtest-ergebnis.md",
]);
