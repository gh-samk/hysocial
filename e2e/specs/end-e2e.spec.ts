// End-E2E-Runde (Browser-Anteil), Plan docs/plans/M3-betrieb.md. Docker, Caddy, Installer, Podcast-Validatoren und
// Instanz-Umzug brauchen mehr als einen Browser und stehen nicht hier.
import { scenario } from "./helpers.ts";

scenario("Login, Wiederherstellungscode, Passwort-Reset", [
  "Login mit Passwort",
  "Wiederherstellungscode einlösen (Code einmalig)",
  "/reset mit Token, falls Mail konfiguriert",
]);
scenario("Verwaltung: Upload mit Abbruch und Fortsetzen", [
  "großes Video wählen, pausieren, Verbindung trennen (context.setOffline), fortsetzen",
  "Abbrechen mit Rückfrage, Eintrag verschwindet",
]);
scenario("Öffentliche Seiten: Typ-Bereiche, Reel-Vollbild, Tags", [
  "/images, /reels, /videos, /podcasts, /tag/<tag>",
  "Reel-Vollbild öffnen, Esc, Fokus zurück",
]);
scenario("Offene STATUS-Punkte im Browser", [
  "Überschrift bei 768 px",
  "Teilen-Dialog",
  "Fokus über data-focus-first",
  "Kopf-Navigation bei 1024 px",
  "Sammlungs-Raster mit Nummern",
]);
scenario("Passkey entfernen, Rückfall auf Passwort und Wiederherstellungscode", [
  "virtuellen Authenticator anlegen, Passkey hinzufügen",
  "Passkey entfernen, letzter Zugang bleibt (409 beim letzten)",
  "Anmeldung mit Passwort",
]);
scenario("Einbetten: embedPolicy any, list, off", [
  "PUT /api/settings/site mit embedPolicy und embedOrigins",
  "fremde Seite bettet ein: any erlaubt, list nur gelistete Ursprünge, off nie",
  "Autoplay, Cookies und Drittanfragen im Netzwerkprotokoll prüfen",
]);
scenario("Sichtbarkeit am Dateipfad", [
  "je Stufe public, unlisted, password, private die Dateiadresse abrufen",
  "Signatur, Range-Abruf, private fremd 404",
]);
scenario("Offene M1/M2-Befunde verifizieren", [
  "W1 Suchindex-Abgleich, W2 oEmbed rich, H1 bis H4",
  "PUT items mit fremder Medien-ID, Last über 40 parallele Anfragen",
]);
scenario("Statistik mit realen Aufrufen", [
  "Beitrag dreimal mit Browser-UA aufrufen: views=3",
  "Datei komplett abspielen: plays=1, Teilabruf ab Byte 1000 unverändert",
]);
