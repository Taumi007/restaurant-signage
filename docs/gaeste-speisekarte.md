# Gäste-Speisekarte (Handy der Gäste)

Eine Speisekarte fürs Handy, z. B. per QR-Code am Tisch: Speisen und Getränke mit Fotos, Tags, Allergenen
(mit Erklärung) und Preisen, Deutsch/Englisch, Suche und Tag-Filter. Die Daten kommen live aus der Integration –
eine Preisänderung ist sofort auch hier sichtbar (geplante Preise ab ihrem Datum).

Läuft im Kalender eine Aktion mit Aktionspreis, zeigt die Seite denselben Preis wie die Fernseher (Normalpreis
durchgestrichen, Hinweis mit der Bezeichnung der Aktion). Oben steht, ob heute geöffnet ist (mit Zeiten bzw. Grund
eines Sondertags); auf Wunsch mit Logo statt Restaurantname.

Es erscheint, was auch gedruckt würde: aktive Produkte, nicht „nur Fernseher“, in der Saison. Zusätzlich lassen
sich Kategorien und Produkte mit bestimmten Tags ausblenden (Standard: Tag „nicht auf Speisekarte“).

## Einschalten

Signage → Einstellungen → **Gäste-Speisekarte** → „Gäste-Speisekarte aktiv“ → Speichern.
Dabei entsteht ein geheimer Schlüssel; die Seite liegt dann unter

    https://<home-assistant-adresse>/signage-menu/<schlüssel>/

„Testen“ öffnet sie. Ohne gültigen Schlüssel (oder wenn ausgeschaltet) antwortet Home Assistant mit 404.
„Neuen Schlüssel erzeugen“ macht die alte Adresse sofort ungültig.

## Warum ein Proxy?

Die Adresse oben enthält die Home-Assistant-Adresse (z. B. Nabu Casa). Die soll geheim bleiben, darum bekommen
Gäste **nur die Adresse der Restaurant-Website**, z. B. `https://www.mein-restaurant.at/speisekarte/`. Der Webserver
der Website holt Seite, Daten und Fotos im Hintergrund von Home Assistant (Proxy). Im Browser der Gäste erscheint
die Home-Assistant-Adresse nie: Alle Pfade auf der Seite sind relativ, es gibt keine Weiterleitung.

Über die geheime Adresse ist nur die Speisekarte erreichbar (Seite, `menu.json`, Fotos der angezeigten Produkte) –
keine anderen Daten, kein Login, keine anderen Medien.

## Proxy einrichten

### Webspace mit PHP (die meisten Hosting-Pakete)

Vorlage: [`gaeste-speisekarte-proxy/`](gaeste-speisekarte-proxy/) (`index.php` und `.htaccess`).

1. Auf dem Webspace einen Ordner `speisekarte` anlegen.
2. `index.php` und `.htaccess` hineinkopieren.
3. In `index.php` bei `$UPSTREAM` die geheime Adresse aus den Einstellungen eintragen (mit `/` am Ende).
4. `https://www.mein-restaurant.at/speisekarte/` aufrufen.

Das Skript lässt nur `''`, `menu.json` und `img/<datei>` durch und legt die letzte Seite und `menu.json` im
Unterordner `cache` ab: Ist Home Assistant kurz nicht erreichbar (Neustart, Internet weg), sehen die Gäste den
letzten Stand statt einer Fehlermeldung. Voraussetzung: Apache mit `mod_rewrite` und PHP mit cURL (Standard).

### nginx

```nginx
location /speisekarte/ {
    proxy_pass https://<home-assistant-adresse>/signage-menu/<schlüssel>/;
    proxy_set_header Host <home-assistant-adresse>;
    proxy_ssl_server_name on;
    proxy_hide_header Set-Cookie;
}
```

### Apache mit mod_proxy (eigener Server)

```apache
SSLProxyEngine on
ProxyPass        /speisekarte/ https://<home-assistant-adresse>/signage-menu/<schlüssel>/
ProxyPassReverse /speisekarte/ https://<home-assistant-adresse>/signage-menu/<schlüssel>/
```

### Baukasten-Websites (Wix, Jimdo, …)

Dort gibt es meist keinen serverseitigen Proxy. Ein „Einbetten“/iframe würde die Home-Assistant-Adresse im
Seitenquelltext zeigen – das ist nicht geheim. Dann besser eine Subdomain (z. B. `karte.mein-restaurant.at`) auf
einen kleinen Webspace mit PHP zeigen lassen und die PHP-Vorlage nutzen.

## QR-Code

Im Druckkarten-Editor ein QR-Element mit Typ „Link“ und der **Website-Adresse** (`…/speisekarte/`) anlegen –
nie mit der geheimen Home-Assistant-Adresse.

## Technik

- `guest.py`: Views ohne Login (`/signage-menu/{key}`, `/menu.json`, `/img/{datei}`), Schlüsselvergleich
  zeitkonstant, Fotos nur der angezeigten Produkte (optimiertes Bild bzw. Vorschaubild), `noindex`, ETag,
  `Cache-Control` 60 s (Daten) bzw. 1 Tag (Fotos).
- `frontend/guest.html`: eine Datei mit CSS und JS, ohne externe Abhängigkeiten. Sprache wird im Browser gemerkt
  (Standard: Handy-Sprache), Hell/Dunkel folgt dem Handy.
- Einstellungen: `settings.guest_menu` = `{enabled, key, exclude_cats, hide_tags, images, logo}`.
