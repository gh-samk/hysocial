# Organisationsdaten

HySocial speichert die Angaben zur Organisation (Name, Anschrift, Rechnungsadresse, Ansprechperson, Stellvertretung, Zahlung) unter Einstellungen, Reiter „Organisation“. Unter [saas-instant](https://github.com/gh-samk/saas-instant) sind sie der gemeinsame Datensatz aller Apps deiner Organisation (Instanz-Vertrag 2, Anleitung „Eigene App anbinden“ in saas-instant). Ohne saas-instant bleibt alles lokal.

## Einstellungen

- **Rechte:** Nur die Inhaberin bzw. der Inhaber (die eine Person mit Zugang zur Verwaltung). API-Schlüssel und KI-Zugang erreichen die Organisationsdaten nie.
- **Pflicht:** Name, Anschrift, Rechnungs-E-Mail und die Kontakt-E-Mail der Organisation. Telefon, Funktion, Stellvertretung, Rechtsform, Webseite, USt-IdNr. und eine eigene Rechnungsadresse sind optional. Die Kontaktadresse ist nicht die Anmeldeadresse; solange keine gespeichert ist, schlägt das Formular die Anmeldeadresse vor.
- **Frische Anmeldung:** Eine neue Kontaktadresse (die erste Eingabe nicht) und ein neues SEPA-Mandat verlangen das Passwort erneut, wie bei Export und KI-Schlüsseln (Begrenzung je Sitzung und IP). Ohne Passwort (nur Passkey) muss die Anmeldung höchstens 10 Minuten alt sein.
- **Hinweise:** „Diese Angaben gelten für alle Apps deiner Organisation“ erscheint nur, wenn saas-instant weitere Apps meldet. Ist die Instanz verbunden, wird eine neue Kontaktadresse erst nach Bestätigung per E-Mail wirksam.

## Zahlung und SEPA-Mandat

Der Zahlungsbereich erscheint nur, wenn saas-instant als Betreiber Gläubigerdaten übergeben hat. Überweisung ist dann immer möglich, Lastschrift nur mit Gläubiger-ID und Mandatswortlaut des Betreibers. Eine neue IBAN heißt ein neues Mandat: Der Server vergibt die Referenz (`HS-…`) beim Speichern, setzt sie in den Wortlaut ein und hält Zeitpunkt und vollständige IP-Adresse als Nachweis fest. Die IBAN wird mit `CONFIG_KEY` verschlüsselt, danach zeigt HySocial nur „endet auf 1234“. Die volle IBAN verlässt den Server ausschließlich im `GET /api/organisation` an die Verwaltung.

## Schnittstelle (Instanz-Vertrag 2)

Im Manifest steht `contract: 2` und `organisationPath: /api/organisation`. Die Verwaltung setzt beim Anlegen drei Variablen, siehe [Konfiguration](configuration.md); fehlen sie, läuft HySocial eigenständig und die Endpunkte antworten 404.

| Aufruf                                 | Verhalten                                                                                                                                                                                                                              |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/organisation`                | Datensatz nach `organisation.v1.json`; leer ist `null`. 404 ohne gespeicherte Kontaktadresse, 401 bei falschem Token.                                                                                                                  |
| `PUT /api/organisation`                | Übernimmt den zusammengeführten Stand der Verwaltung (siehe „Abgleich“). Verlangt `If-Match` mit dem ETag aus dem `GET`: fehlt er, 428; weicht er ab, 412 ohne zu schreiben (`*` gilt nur, solange es noch keinen Datensatz gibt). Ein unveränderter Stand schreibt nichts und erhöht die Revision nicht. 204 mit neuem `ETag`; 400 bei Schemaverstoß, auch bei einer vollen `payment.iban`. Das Mandat wechselt nur, wenn Maske oder Referenz abweichen. Löst keine Änderungsmeldung aus. Mit `X-Contract-Check` trägt die Antwort die Signatur. |

Das `GET` liefert den `ETag: "r<Revision>"`; so geht ein Speichern in der App zwischen `GET` und `PUT` nicht verloren. Beide Aufrufe brauchen `Authorization: Bearer <ORGANISATION_TOKEN>`; das `METRICS_TOKEN` öffnet sie nie. Nur das `PUT` ist von der Herkunftsprüfung (CSRF) ausgenommen. Ein bisheriger Organisationsendpunkt mit anderen Feldnamen existiert in HySocial nicht.

**Änderungsmeldung:** Nach jeder lokalen Änderung (nicht nach einem `PUT`) sendet HySocial einen signierten `POST` ohne Daten an `ORGANISATION_NOTIFY_URL`; die Verwaltung holt den Stand dann selbst. Schlägt die Zustellung fehl, steht sie in der Datenbank und wird nach 1 Minute, 10 Minuten, 1 Stunde und danach stündlich wiederholt, auch nach einem Neustart.

## Abgleich

Die Verwaltung führt die Stände aller Apps feldweise nach Zeitstempel zusammen (jüngste Änderung gewinnt) und schreibt das Ergebnis per `PUT` zurück. HySocial übernimmt es so:

- **Fehlende Schlüssel** behalten ihren gespeicherten Wert; nur ein ausdrückliches `null` leert ein Feld. Das gilt auch für `creditor` und `meta.otherApps`.
- **IBAN nur auf Abruf:** Die volle IBAN steht ausschließlich in der Antwort auf `GET`, nie im `PUT` und nie in einer Änderungsmeldung. Das `PUT` trägt nur die maskierte IBAN (`ibanMasked`) und den Mandatsnachweis. Eine andere Maske oder Mandatsreferenz übernimmt das Mandat der anderen App ohne erneute Zustimmung (erteilt wurde es dort) und verwirft die lokale IBAN, bis sie hier neu eingegeben wird. Sonst bleibt das Mandat unverändert.
- **Korrekturen des Admins:** Kontoinhaber und BIC gelten immer, auch ohne neues Mandat. In der App selbst sind beide ohne neue IBAN nicht änderbar.
- **Kein Schreiben ohne Änderung:** Ein unveränderter Abgleich (etwa der nächtliche) erhöht die Revision nicht, damit offene Formulare nicht mit 409 scheitern.

## Einrichtung

Die Verwaltung schickt den Einrichtungslink (`/setup?token=...`) per E-Mail. Öffnest du `/setup` ohne Code, zeigt die Seite ein Feld: Füge den ganzen Link oder nur den Code am Ende ein, ein falscher Link führt zurück zum Einfügen. Auf Coolify läuft die Instanz mit `docker-compose.coolify.yml`, ohne Befehle auf dem Server.

Liegt der Datensatz beim Öffnen des Einrichtungslinks schon vor, zeigt die Einrichtung nur einen Hinweis darauf und fragt Konto und Anmeldung ab. Die Kontaktadresse ist als Anmeldeadresse vorbelegt. Ohne vorhandenen Datensatz bleibt die Einrichtung unverändert; die Organisationsangaben trägst du danach in den Einstellungen ein.
