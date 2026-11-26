# Teilen, Feeds, Einbetten und Suche

## Sichtbarkeit

Jeder Beitrag ist `öffentlich`, `nur mit Link`, `Passwort` oder `privat`. Öffentliche Beiträge erscheinen in Listen, Feeds, Suche und Sitemap. "Nur mit Link" ist per Adresse erreichbar, steht aber in keiner Liste und trägt `noindex`. Passwortgeschützte Beiträge brauchen eine Freigabe im Browser (Cookie, 12 Stunden). Private Beiträge sieht nur der Besitzer; für Fremde antwortet die Instanz genauso wie bei einer unbekannten Adresse (neutrale Seite, keine Auskunft, ob es den Beitrag gibt).

## Feeds

Nur öffentliche Beiträge, die neuesten 50:

| Feed                    | Adresse                                                                         |
| ----------------------- | ------------------------------------------------------------------------------- |
| Alle Beiträge           | `/feed.xml`                                                                     |
| Je Typ                  | `/feed/images.xml`, `/feed/reels.xml`, `/feed/videos.xml`, `/feed/podcasts.xml` |
| Je öffentliche Sammlung | `/feed/c-<id>.xml`                                                              |
| Tweets                  | `/feed/notes.xml` (nur bei eingeschaltetem Bereich)                             |

Die Adressen stehen in der Verwaltung unter "Teilen und Feeds" und im Kopf der Seiten (Autodiscovery).

**Podcast-App:** `/feed/podcasts.xml` als Feed-Adresse eintragen. Für Verzeichnisse wie Apple Podcasts braucht die Instanz unter "Teilen" Name, Beschreibung und ein öffentliches Cover mit mindestens 1400 Pixeln. Ob der Feed die Prüfungen der Verzeichnisse besteht, ist noch nicht mit deren Validatoren geprüft (siehe [Status](../../README.md#status-und-bekannte-grenzen)).

## Einbetten

- Auf jeder öffentlichen Beitragsseite und bei "Nur mit Link" öffnet "Teilen" ein Sheet mit dem Link; darin öffnet der Knopf "Einbetten" einen Dialog mit Größenwahl (klein, mittel, groß), dem `<iframe>`-Code zum Kopieren und einer Vorschau (`/embed/<id>`, ohne Autoplay, ohne Cookies). Einbettbar sind Bilder, Videos, Reels und Podcast-Folgen, Tweets nicht. Die Einbettung zählt nicht in der [Statistik](privacy.md).
- **Einbettungsrichtlinie** (Verwaltung, "Teilen und Feeds"): _Überall_, _Nur bestimmte Seiten_ (Liste von `https://host`-Ursprüngen, `*.` am Anfang erlaubt) oder _Nirgends_. Die Instanz liefert sie als `frame-ancestors` aus. Alle anderen Seiten sind nie einbettbar (`X-Frame-Options: DENY`).
- Passwortgeschützte und private Beiträge lassen sich nie einbetten.
- Der Reverse-Proxy darf für `/embed/*` keine eigenen Frame-Header setzen, die mitgelieferte Caddyfile tut das nicht.
- **oEmbed:** Beitragsseiten verweisen auf `/api/oembed?url=<Beitragsadresse>&format=json`. Die Antwort ist vom Typ `rich` mit dem `<iframe>`. Bei der Richtlinie _Nirgends_ und für nicht öffentliche Beiträge antwortet sie mit 404.

## Suche, Tags, Sammlungen

- `/search` durchsucht Titel, Beschreibungen und Tags öffentlicher Beiträge. Höchstens 30 Anfragen pro Minute und IP-Adresse.
- Tags stehen auf der Beitragsseite und führen zu `/tag/<tag>`.
- Sammlungen liegen unter `/c`, öffentliche Sammlungen haben einen eigenen Feed.
- `/sitemap.xml` und `/robots.txt` kommen von der Instanz; sie leiten sich aus `APP_URL` ab.
