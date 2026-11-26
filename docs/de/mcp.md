# KI-Zugang (MCP)

HySocial kann von einem KI-Agenten außerhalb bedient werden, über das Model Context Protocol (MCP). Das ist **standardmäßig aus** und geht nur nach deiner ausdrücklichen Freigabe.

## Freigabe und Schlüssel

1. Verwaltung, Einstellungen, Reiter "KI-Zugang" (`/admin/settings?tab=ai`): Schalter "KI-Zugang erlauben" einschalten. Aus: die Adresse `/mcp` antwortet 404, alle Schlüssel sind wirkungslos. Der Schalter braucht nur deine Sitzung (mit CSRF-Schutz), kein Passwort.
2. Einen Zugangsschlüssel erstellen: Name, Berechtigung, Ablauf (30, 90, 365 Tage oder nie) und dein Passwort zur Bestätigung. Der Schlüssel (`hsmcp_...`) wird **genau einmal** angezeigt. Gespeichert werden nur sein SHA-256 und die letzten 4 Zeichen. Höchstens 10 aktive Schlüssel.
3. Widerrufen geht jederzeit und wirkt sofort.

## Berechtigungen (Stufen)

| Stufe     | Darf                                                                                                                                                                                                        |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read`    | Lesen: Profil, Beiträge, Tweets, Sammlungen, Statistik, Suche, Instanz-Infos.                                                                                                                             |
| `draft`   | Zusätzlich Entwürfe anlegen (Tweet, Bild, Reel, Video, Podcast-Folge hochladen), Entwürfe von KI ändern, privat sammeln und eigene Entwürfe von KI verwerfen. **Nie** Sichtbarkeit ändern, nie Fremdes löschen. |
| `publish` | Zusätzlich Sichtbarkeit ändern (veröffentlichen), beliebige Beiträge ändern und löschen, Tweets löschen. Standard aus, im Dialog mit Warnung.                                                              |

Alles, was ein Agent anlegt, ist **immer ein Entwurf**: Sichtbarkeit privat, gekennzeichnet "Von KI erstellt" (`createdVia: "ai"`). Veröffentlichen kannst du selbst oder ein Schlüssel der Stufe `publish`. Die Stufe wird bei jedem Aufruf serverseitig geprüft, nicht nur beim Auflisten.

## Nicht möglich

Passwort, Passkeys, Sitzungen, Wiederherstellungscodes, Export, Import, Sicherungen und Sicherungsziel, Einstellungen mit Sicherheitswirkung (Adresse, Cookies, Statistik, KI-Zugang selbst, Einbettungsrichtlinie), Konto löschen. Es gibt keinen Abruf von Adressen oder Dateien durch Werkzeuge. Passwort-Beiträge bleiben Passwort-Beiträge; Passwort und Hash werden nie ausgegeben.

## Werkzeuge

| Stufe     | Werkzeuge                                                                                                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `read`    | `get_profile`, `list_media`, `get_media`, `list_notes`, `get_note`, `list_collections`, `get_collection`, `get_stats`, `search`, `instance_info`                                 |
| `draft`   | `create_note`, `update_draft_metadata`, `create_collection`, `add_to_collection`, `remove_from_collection`, `upload_media_small`, `upload_media_start`, `upload_media_finish`, `delete_media` (nur Entwürfe von KI) |
| `publish` | `publish_media`, `update_media_metadata`, `delete_media` (alles, mit `confirm: true`; es gibt keinen Papierkorb), `delete_note`                                                |

Tweets haben höchstens 200 Zeichen wie in der Oberfläche. `search` findet nur öffentliche, fertige Beiträge (der Suchindex). `create_collection` ist über MCP auf 500 Sammlungen je Besitzer begrenzt (die Verwaltung hat kein Limit).

## Hochladen

- **Klein:** `upload_media_small` mit Base64-Daten bis 5 MB (und höchstens `MAX_UPLOAD_MB`).
- **Groß:** `upload_media_start` liefert `uploadUrl` und `uploadId`. Die Bytes gehen per `PUT` an `uploadUrl` mit demselben `Authorization: Bearer ...` und genauem `Content-Length`. Die Adresse gilt 15 Minuten, einmal und nur für diese Größe. Danach `upload_media_finish`.
- Alles läuft durch dieselbe Pipeline wie dein Upload (Formatprüfung aus den Bytes, `MAX_UPLOAD_MB`, Worker, ffmpeg/sharp). Dateinamen werden nur als Titel verwendet.
- Grenzen je Schlüssel: 20 neue Beiträge in 24 Stunden (Medien und Tweets zusammen; gezählt wird jede erfolgreiche Anlage, Löschen setzt den Zähler nicht zurück), 5 offene große Uploads. Bei knappem Speicher werden Uploads abgelehnt.

## Konfiguration im Client

Adresse: `https://<deine-instanz>/mcp` (Streamable HTTP, zustandslos, JSON-Antworten), Kopfzeile `Authorization: Bearer <Schlüssel>`.

Claude Code:

```bash
claude mcp add --transport http hysocial https://hy.example.org/mcp --header "Authorization: Bearer hsmcp_..."
```

Claude Desktop und andere Clients (je nach Client; Beispiel mit `mcp-remote`):

```json
{
  "mcpServers": {
    "hysocial": {
      "command": "npx",
      "args": [
        "mcp-remote",
        "https://hy.example.org/mcp",
        "--header",
        "Authorization: Bearer ${HYSOCIAL_KEY}"
      ],
      "env": { "HYSOCIAL_KEY": "hsmcp_..." }
    }
  }
}
```

Generisch: URL plus Bearer-Kopfzeile.

## Sicherheit und Limits

- Ohne Freigabe 404, ohne gültigen Schlüssel 401 mit `WWW-Authenticate: Bearer`. Abgelaufen, widerrufen und unbekannt sehen gleich aus.
- Schutz gegen DNS-Rebinding: `Origin` muss fehlen oder `APP_URL` entsprechen, `Host` muss zu `APP_URL` passen. Kein CORS.
- Rate-Limit: 60 Aufrufe pro Minute je Schlüssel (429 mit `Retry-After`), außerdem Fehlversuche je IP.
- Antworten enthalten Inhalte der Instanz nur als Daten. Das schützt nicht vor einem Agenten, der fremden Text für eine Anweisung hält: nutze die niedrigste Stufe, die reicht.
- Aktivitätsprotokoll: die letzten 20 Aktionen in der Verwaltung (Zeit, Schlüssel, Werkzeug, Ergebnis, Art und Größe, nie Inhalte), 90 Tage Aufbewahrung. Reine Leseaufrufe werden nicht einzeln protokolliert.
- Schlüssel stehen nicht im Export. Datenbank-Backups enthalten ihre Hashes.
- `/mcp` muss vom Internet erreichbar sein (Caddy reicht es an die API). Wer sie nicht nutzt, lässt den Schalter aus.
