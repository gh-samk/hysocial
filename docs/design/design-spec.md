> **Ersetzt durch [m4-spec.md](m4-spec.md) (Stand 2026-11-25) und danach durch [m5-spec.md](m5-spec.md) (Stand 2026-11-26).** Die Verbote Overlay, Wischgesten und Scroll-Snap entfallen. Diese Datei bleibt nur als Verlauf stehen.

# HySocial M0: Design-Spezifikation

Tokens: `tokens.css`. Texte: `copy.de.json` / `copy.en.json` (identische Schlüssel, 147 Stück). Komponenten verwenden ausschließlich Tokens, keine Magic Numbers.

Abweichung vom Skill `ui-ux-pro-max`: Er empfiehlt "Exaggerated Minimalism" mit Rot und Inter über Google Fonts. Verworfen: Das erzeugt Dringlichkeit (passt nicht zu "kein Druck") und der Fontabruf verletzt die DSGVO-Vorgabe. Stattdessen Systemschrift-Stack, Serifen-Überschriften, ein gedämpfter Petrol-Akzent.

## 1. Richtung

Redaktionell und still: warmes Papier (`--bg`), Tinte (`--text`), ein Akzent (`--accent`) nur für Links und die eine Hauptaktion pro Ansicht. Überschriften in `--font-serif`, alles andere `--font-sans`. Viel Weißraum (`--space-7`..`--space-9` zwischen Abschnitten). Keine Gradienten, keine Glas-Effekte, keine Zähler, keine Badges, keine Skeleton-Shimmer, kein Autoplay. Schatten nur für die Formularkarte (`--shadow-1`) und das mobile Menü (`--shadow-2`). Rot (`--danger`) ausschließlich für Fehler.

Kontraste (gemessen, WCAG 2.x): Text 16.2:1 hell / 15.2:1 dunkel; `--text-muted` 6.9 / 7.3; Akzent als Text 7.8 / 8.5; Fehler 6.8 / 8.5; Erfolg 6.5 / 9.9; Eingabefeld-Rand `--border-strong` 3.5 / 4.2 (UI-Minimum 3:1). `--border` ist rein dekorativ (Trenner).

## 2. Gemeinsame Bausteine

| Baustein | Spezifikation |
|---|---|
| Seitenrahmen (öffentlich/Auth) | `<header>` mit Wortmarke links, Sprach- und Theme-Umschalter rechts; `<main id="main">`; `<footer>`. Skip-Link als erstes fokussierbares Element. |
| Formularkarte | `max-width: --container-narrow`, `--surface`, `--radius-lg`, `--shadow-1`, Padding `--space-5` (mobil) / `--space-6`. Mobil 375px: Karte randlos, kein Schatten, Padding `--gutter`. |
| Textfeld | Sichtbares `<label>` darüber (`--text-sm`, `--weight-medium`), Feld Höhe `--tap`, `--text-base`, Rand 1px `--border-strong`, `--radius-md`. Hilfetext darunter (`--text-xs`, `--text-muted`), per `aria-describedby`. Fehler: Rand `--danger` 2px, Icon + Text darunter (`role="alert"` nur beim Absenden, sonst `aria-live="polite"`), `aria-invalid="true"`. Nie nur Farbe. |
| Primärbutton | Höhe `--tap`, `--accent` / `--on-accent`, `--radius-md`, volle Breite in Karten. Pro Ansicht genau einer. |
| Sekundärbutton | gleiche Größe, transparent, Rand `--border-strong`, Text `--text`. |
| Textlink-Button | `--accent`, unterstrichen, Tap-Fläche per Padding auf 44px Höhe. |
| Hinweis-Block | `--danger-bg`/`--success-bg`/`--warning-bg`, linker 4px-Rand in Zustandsfarbe, Icon (SVG, 20px, 1.5px Stroke) + Text. Fehler `role="alert"`, Erfolg `role="status"`. |
| Passwortfeld | Anzeigen/Verbergen-Button (44px, `aria-pressed`, Label aus `app.showPassword`), `autocomplete="current-password"` bzw. `new-password`, `type=password`. |

Zustände je Interaktionselement:

| Zustand | Button primär | Textfeld |
|---|---|---|
| default | `--accent` | Rand `--border-strong` |
| hover (nur `@media (hover:hover)`) | `--accent-hover` | Rand `--text-muted` |
| focus-visible | 3px `--focus-ring`, 2px Abstand | gleicher Ring, Rand bleibt |
| active | `scale(0.97)`, 120ms ease-out | `--surface` |
| disabled | Opacity 0.5, `cursor: not-allowed`, natives `disabled` | Opacity 0.6, `readonly` statt disabled, wenn Wert wichtig |
| loading | Button bleibt gleich breit, Text wechselt auf `*.submitting`, 16px-Spinner links (Rotation 0.9s linear, bei reduced-motion statisches "…"), `aria-busy="true"`, Klick gesperrt | Felder `readonly` |
| error | n/a | siehe Textfeld |

Motion: Farb- und `transform`-Wechsel 120-180ms `--ease-out`. Seitenwechsel, Fokuswechsel, Tastaturaktionen und Menüöffnen per Tastatur: ohne Animation. Mobiles Menü: 240ms Slide + Scrim-Fade (nur bei Pointer-Auslösung), exit 160ms. Bei `prefers-reduced-motion`: nur Opacity-Wechsel.

## 3. Seiten und Zustände

Alle Auth-Seiten: zentrierte Formularkarte, `<h1>` als Seitentitel, Fokus nach Seitenwechsel auf `<h1>` (`tabindex="-1"`). Bei Fehlern nach Absenden: Fehlerzusammenfassung oben in der Karte (`errors.summary`, Links auf Felder), Fokus auf erstes ungültiges Feld. Validierung bei `blur`, nicht pro Tastendruck.

### 3.1 Setup (`/setup?token=...`)

Dreischrittig, Fortschritt als Text "Schritt 2 von 3" plus Namen (`<ol>`, aktueller Schritt `aria-current="step"`), keine reine Balken-Anzeige. Zurück-Link ab Schritt 2, außer nach Schritt 3 (Codes sind erzeugt).

| Zustand | Darstellung |
|---|---|
| laden | Token wird geprüft: Karte mit `setup.checking`, `aria-busy`, ruhiger Text, kein Skeleton. |
| Token fehlt/ungültig | Hinweis-Block `tokenInvalid*`, keine Formularfelder. Kein Hinweis, ob der Token existiert. |
| bereits eingerichtet (410) | `alreadyDone*` + Button `goToLogin`. |
| Schritt 1 Konto | Felder Anzeigename, E-Mail. Primär `continue`. |
| Schritt 2 Anmeldung | Radiogruppe (`fieldset`/`legend` = `methodTitle`): Passkey (vorausgewählt, wenn `PublicKeyCredential` verfügbar) oder Passwort. Karten-Radios, ganze Fläche klickbar (>=44px). Passkey: Button `createPasskey`; Zustand `createPasskeyBusy` während Geräteabfrage. Abbruch: `errors.passkeyCancelled` inline, Eingaben bleiben. Nicht unterstützt: Option disabled mit Grund, Passwort vorausgewählt. Passwort: zwei Felder, Hilfetext Länge, Mindestlänge 12, keine Zusammensetzungsregeln. Button `createAccount` (Zustand `creating`). |
| Schritt 3 Codes | Siehe unten. Erscheint nur einmal; nach Reload kein Zugriff mehr. |
| Fehler | Server-/Netzfehler als Hinweis-Block über dem Button mit `app.retry`, Eingaben bleiben erhalten. |
| Erfolg | Nach Bestätigung der Codes: `successTitle`/`successBody`, Weiterleitung per Button (kein Auto-Redirect). |

Wiederherstellungscodes (einmalig):
- Warn-Block (`--warning-bg`, Icon) vor der Liste: `recoveryWarning`.
- Codes in `<ol aria-label>` oder `<ul>`, `--font-mono`, `--text-lg`, 2 Spalten ab 768px, 1 Spalte mobil; ein Code pro Zeile, `user-select: all` pro Code, Format `XXXX-XXXX-XXXX` (Zeichen ohne 0/O/1/I). Hintergrund `--sunken`, `--radius-md`.
- Aktionen als Sekundärbuttons nebeneinander (mobil gestapelt): "Alle Codes kopieren" (Clipboard API; Rückmeldung `recoveryCopied` per `aria-live="polite"` und Button-Text 2s; Fallback `recoveryCopyFailed`), "Als Textdatei herunterladen" (Blob, Dateiname `recoveryFileName`, Inhalt: Titel, Datum, Codes). Rückmeldung nicht-modal, kein Toast mit Fokusdiebstahl.
- Checkbox `recoveryConfirm` (44px Zeile). Primärbutton `recoveryDone` bleibt `aria-disabled="true"`, bis angehakt; Klick davor zeigt `recoveryNeedConfirm` (daher `aria-disabled`, nicht `disabled`, damit er fokussierbar bleibt).
- `beforeunload`-Warnung, solange nicht bestätigt. Codes nie in URL, Storage oder Logs.
- Extremfälle: 10 Codes; Liste bricht bei 320px nicht horizontal (Codes umbrechen nie, Schrift `--text-base` unter 360px).

### 3.2 Login (`/login`)

Reihenfolge: `<h1>` Anmelden, Passkey-Button (Primär, wenn unterstützt), Trenner `or`, E-Mail, Passwort, Sekundär `submit`, darunter Links `forgot` (nur wenn SMTP, sonst nicht rendern) und `recovery`. Ohne Passkey-Unterstützung: Passkey-Button entfällt, Passwortformular wird Primär.
- Autofill: `autocomplete="username webauthn"` am E-Mail-Feld.
- Fehler: eine einheitliche Meldung `credentials` (kein Hinweis, welches Feld falsch ist); Fokus auf das E-Mail-Feld, Passwort leeren.
- Rate-Limit: Hinweis-Block `rateLimited` mit Minuten, Absenden-Button disabled bis zum Ablauf (Anzeige statisch, kein Countdown-Ticker).
- laden: `submitting`; Passkey: `passkeyBusy`.
- Instanz nicht eingerichtet (`setup-status`): statt Formular `notSetup*`.
- Erfolg: Weiterleitung zur Verwaltung ohne Zwischenseite. Abmelden führt mit `loggedOut` (status) hierher; abgelaufene Sitzung mit `sessionExpired`.

### 3.3 Recovery-Login (`/login/recovery`)

Felder E-Mail, Code (`autocapitalize="characters"`, `autocorrect="off"`, `spellcheck="false"`, `inputmode="text"`, Eingabe normalisiert: Leerzeichen/Bindestriche tolerant). Fehler: `recoveryInvalid` (identisch für falsch/verbraucht). Rate-Limit wie Login. Erfolg: Seite `recovery.successTitle` mit Restanzahl (`remaining`, `remainingOne`, `remainingNone`; Zustandsfarbe plus Icon, ab 1 Rest `--warning`) und Primär `setNewMethod`. Kein Auto-Redirect.

### 3.4 Passwort-Reset (nur mit SMTP)

Wird komplett nicht angeboten (Link, Route 404), wenn SMTP fehlt; direkter Aufruf zeigt `unavailable*`.
Abweichung (bewusst): `/reset` ohne SMTP liefert HTTP 200 mit dem `unavailable*`-Hinweis statt 404; der Link auf der Anmeldeseite entfällt trotzdem.
- Anfrage: E-Mail, `send`. Antwort immer neutral (`sentTitle`/`sentBody`, `role="status"`), unabhängig davon, ob das Konto existiert.
- Neues Passwort (`?token=`): zwei Felder, `save`. Ungültig/abgelaufen: `linkInvalid*` + `requestNew`.
- Erfolg: `successTitle`/`successBody`, Button zur Anmeldung. Link-Host stammt serverseitig aus `APP_URL`.

### 3.5 Leere öffentliche Startseite (`/`)

Eine Spalte, `--container-text`, vertikal großzügig: `--space-9` oben auf Desktop, `--space-7` mobil. Inhalt: Wortmarke, `<h1>` `home.title` (Serif), ein Absatz `home.body`, dezenter Textlink `ownerAction` (kein Button, kein Drängen). Footer: `footerNote`, `footerSource`, Sprach- und Theme-Umschalter. Keine Illustration mit Dringlichkeit; optional eine einzelne, ruhige Linienform in `--border-strong`, `aria-hidden`.
Zustände: es gibt nur "leer"; später ersetzt das Raster diese Ansicht, der Footer bleibt. Kein Laden-Zustand (serverseitig gerendert). Fehler: Standard-Fehlerseite im selben Rahmen mit `errors.server` und Link zurück.

### 3.6 Verwaltungs-Shell (`/admin`, nur angemeldet)

Navigation (Reihenfolge = Tab-Reihenfolge): Übersicht, Medien, Sammlungen, Einstellungen; darunter getrennt Konto/`logout` (destruktiv abgesetzt, räumlich getrennt). Aktiver Eintrag: `aria-current="page"` + 3px Balken links + `--weight-strong` (nicht nur Farbe). Noch nicht verfügbare Ziele (Medien, Sammlungen, Einstellungen) sind erreichbare Seiten mit Platzhalter, kein verstecktes oder totes Element (`navSoon` als Text neben dem Eintrag).
Platzhalterseite: `<h1>`, Absatz, kein Bild, kein Call-to-Action. Übersicht: `overviewEmpty*`.
Zustände: laden = Text `app.loading` im Inhaltsbereich nach 300ms Verzögerung (kein Flackern); Fehler = Hinweis-Block `loadError` + `app.retry`; Sitzung abgelaufen = Weiterleitung zu Login mit `sessionExpired`. Abmelden: Button `loggingOut`, danach Login mit `loggedOut`.
Extremfälle: Anzeigename sehr lang (80 Zeichen) umbricht in zwei Zeilen (`overflow-wrap:anywhere`), nie abgeschnitten; Umlaute und lange Wörter ("Wiederherstellungscodes") durch `hyphens:auto` und `overflow-wrap` gesichert.

## 4. Responsive-Verhalten

Mobile-first. Breakpoints: 768px (`48em`), 1024px (`64em`), Container max `--container-wide` (1440px Viewport bleibt zentriert, Ränder wachsen). `100dvh`, Safe-Area: `padding-inline: max(var(--gutter), env(safe-area-inset-left/right))`.

| | 375px Mobil | 768px Tablet | 1440px Desktop |
|---|---|---|---|
| Gutter | `--space-4` | `--space-6` | `--space-7` |
| Auth-Karte | volle Breite, randlos | 26rem zentriert, Schatten | wie Tablet |
| Setup-Schritte | Fortschritt als Text "Schritt 2 von 3" + aktueller Name | Namen aller drei sichtbar | wie Tablet |
| Wiederherstellungscodes | 1 Spalte, Buttons gestapelt | 2 Spalten, Buttons nebeneinander | wie Tablet |
| Admin-Navigation | Kopfzeile mit Menü-Button (44px, `aria-expanded`, `aria-controls`); Drawer von links, Scrim `--scrim`, Fokusfalle, Escape schließt, Fokus zurück auf Button | Kopfzeile mit Menü-Button, Drawer wie Mobil | feste Sidebar `--sidebar-w`, immer sichtbar, Inhalt `--container-text`/`--container-wide` |
| Startseite | `--space-7` oben | `--space-8` | `--space-9` |

Kein horizontales Scrollen bei 320px und bei 200% Zoom; Text bis 200% Schriftgröße ohne Abschneiden (rem-Einheiten, keine festen Höhen an Textcontainern). Querformat: Karten scrollen mit der Seite, keine fixierten Fußleisten über dem Formular.

## 5. Barrierefreiheit

- Tastatur: alles per Tab erreichbar, Reihenfolge = visuelle Reihenfolge. Enter sendet Formulare. Radiogruppe per Pfeiltasten. Drawer: Fokusfalle, Escape, Fokus zurück. Keine Tastaturfalle, keine Tastenkürzel ohne Modifikator.
- Fokus: Ring aus `tokens.css` (3px, Kontrast >=3:1 gegen Hintergrund in beiden Themes), nie `outline:none` ohne Ersatz. Nach Seitenwechsel Fokus auf `<h1>`; nach Fehler auf erstes ungültiges Feld.
- Struktur: eine `<h1>` je Seite, Überschriften lückenlos, Landmarks `header/nav/main/footer`, `nav` mit `aria-label` (`admin.navLabel`), `<html lang>` passend zur Sprache, Sprachumschalter mit `hreflang`/`lang` pro Option.
- Labels: jedes Feld sichtbares `<label for>`, Pflichtfelder mit `required` plus Text (`app.required`), nicht nur Stern. Icon-only-Buttons haben `aria-label`.
- Fehler: Text nennt Ursache und Lösung (`errors.*`), steht am Feld, per `aria-describedby` verknüpft; Zusammenfassung bei mehreren Fehlern mit Ankerlinks; Farbe nie alleiniges Signal (Icon + Text).
- Sicherheit ohne Barrieren: Passwort-Einfügen erlaubt, Passwortmanager-Autofill (`autocomplete`), Anzeigen-Schalter. Einheitliche Login-Meldung bleibt klar formuliert.
- Status: Laden/Kopieren/Erfolg über `aria-live="polite"`, Fehler über `role="alert"`. Keine Toasts mit Zeitablauf für wichtige Inhalte (Codes, Fehler bleiben stehen).
- Touch: alle Ziele >=44x44px, 8px Abstand. Hover nie alleinige Funktion.
- Kontrast und Modi: Tokens oben; `forced-colors` unterstützt; Theme-Umschalter (System/Hell/Dunkel) per Button-Gruppe mit `aria-pressed`, Wahl in `localStorage` (nur Präferenz). Reduzierte Bewegung global in `tokens.css`.
- Prüfung: axe auf Setup, Login, Recovery, Startseite, Admin in Hell und Dunkel, 375/768/1440, nur Tastatur durchspielen, VoiceOver-Stichprobe.

## 6. i18n-Hinweise

- Alle Texte nur über Schlüssel aus `copy.*.json`, Platzhalter `{minutes}`, `{count}`, `{current}`, `{total}` (ICU-Pluralisierung `remaining*` später in der i18n-Lib ersetzen; für M0 drei explizite Schlüssel).
- Deutsch ist ca. 30% länger: Buttons dürfen umbrechen (`min-height` statt `height`), keine Layouts mit fester Textbreite.
- Anrede einheitlich "du" (DE), neutral und ohne Druck; keine Ausrufezeichen, keine Superlative, keine FOMO-Formulierungen.
