# Restaurant Signage für Home Assistant

Digitale Speisekarten- und Plakat-Diashow für Fernseher, gehostet direkt in Home Assistant und gedacht für den
**UniFi Display Cast Pro** im Web-Modus. Läuft aber in jedem Browser.

## Installation

1. Ordner `custom_components/restaurant_signage` nach `/config/custom_components/` kopieren
   (oder `https://github.com/Taumi007/restaurant-signage` in HACS als benutzerdefiniertes Repository vom Typ *Integration* hinzufügen).
2. Home Assistant neu starten.
3. *Einstellungen → Geräte & Dienste → Integration hinzufügen → „Restaurant Signage“*.
4. In der Seitenleiste erscheint **Signage** (nur für Admins). Dort passiert alles Weitere.

### Updates

Ändert ein Update nur die Oberfläche (Panel, Layout-Editor, Player), ist **kein Neustart** nötig: Das Panel zeigt
oben „Neue Oberfläche verfügbar – Neu laden“, und die Fernseher laden sich innerhalb ihres Abfrage-Intervalls selbst
neu. Enthält das Update auch Server-Code, meldet das Panel „Home Assistant neu starten“ – bis dahin laufen die
Displays unverändert weiter. Den allgemeinen Neustart-Hinweis von HACS kann man bei reinen Oberflächen-Updates
ignorieren.

Beim ersten Start werden Beispieldaten angelegt (Kategorien, 6 Produkte, 3 Layouts, Präsentation „Standard“,
Gruppe „Gastraum“, „TV 1“), damit sofort etwas läuft.

Dateien liegen unter `/config/restaurant_signage/` (Originale, optimierte Bilder, Schriften); die Konfiguration
liegt in `.storage/restaurant_signage.data` und ist damit Teil der normalen HA-Backups.

## Fernseher einrichten

1. Reiter **Fernseher** → Fernseher anlegen (Format, Gruppe, ggf. Drehung).
2. Die angezeigte **Player-URL** (`http://<ha>:8123/signage/<geheimer-token>`) im UniFi Connect beim Display Cast
   Pro als Web-Quelle eintragen. Keine HA-Anmeldung nötig; der Token ist das „Passwort“ und kann jederzeit neu
   erzeugt werden.
3. Unter *Einstellungen → Basis-URL* die Adresse eintragen, unter der die Display Casts HA erreichen
   (z. B. `http://192.168.1.10:8123`).
4. Zum Testen am PC einfach die URL im Browser öffnen. `?debug=1` blendet Infos ein, `?preview=1` zählt nicht als „online“.

**Hochformat:** Format „4K Hochformat“ wählen. Gibt der Display Cast trotzdem quer aus (TV nur physisch gedreht),
zusätzlich *Drehung 90°/270°* setzen; der Player dreht dann den Inhalt.

## Funktionen

| Bereich | Was geht |
|---|---|
| Speisen & Getränke | Name, Beschreibung, Typ, Kategorie, 2 Preise mit Einheit (z. B. 1/8 l / 1/4 l), Allergene, Tags, Badge, aktiv/ausverkauft, Sortierung, Foto. Filter nach Typ, Kategorie, aktiv und mit/ohne Foto. **Reihenfolge per Ziehen** am Griff (in einer Kategorie, ohne Spaltensortierung; wird automatisch 10, 20, 30 … nummeriert). Produkt-Dialog: Deutsch und Englisch nebeneinander (fehlende Übersetzung orange), Typ/Kategorie/Preise neben dem Foto, Tag-Vorschläge aus bereits verwendeten Tags. **Wo & wann:** „Erscheint auf“ Fernseher und Druck / nur Fernseher (wird nie gedruckt) / nur Druck (nie auf den Fernsehern) und **Saison-Zeiträume** mit Jahr (mehrere, z. B. Advent und Ostern; „Duplizieren“ legt denselben Zeitraum ein Jahr später an). Saisonprodukte laufen auf den Fernsehern nur in ihren Zeiträumen und erscheinen nie in Speisekarten-Listen der Druckkarten, lassen sich dort aber ausdrücklich auswählen (Aktionsflyer, Highlight). Spalte „Wo & wann“ in der Produktliste. CSV-Import/-Export (Excel-kompatibel, `;`) unter Einstellungen → Export / Import |
| Tags der Produkte | *Einstellungen → Tags*: je Tag eine Farbe, ein Symbol aus den Home-Assistant-Symbolen (`mdi:…`, mit Suche) und der englische Text. Tags erscheinen farbig in der Produktliste, auf den Druckkarten und über das Layout-Element **„Tags“** auf den Fernsehern – in Kategorie-Listen als **Tag-Spalte** je Zeile (Pille, helle Fläche mit Schrift in Tag-Farbe für farbige Hintergründe, Rahmen oder nur Text, mit Symbol, Deutsch/Englisch, Auswahl einzelner Tags, Bedingung „Nur mit Tags“) |
| Speisekarte-Ansicht | Navigation links: Typ (Speisen / Getränke) mit aufklappbaren Kategorien. Kombinierbare Häkchen-Filter für Tags, Badges, Allergene (inkl. „keine (geprüft)“ und „nicht gesetzt“) und Foto – innerhalb einer Gruppe „oder“, zwischen Gruppen „und“. Tabellenspalten ein-/ausblendbar (Foto, Beschreibung, Herkunft, Langtext, Kategorie, Typ, Preis, 2. Preis, Allergene, Tags, Badge, Sortierung, Aktiv), Sortierung per Klick auf die Spaltenüberschrift; beides wird im Browser gemerkt |
| Herkunft & Langtext | Zusätzlich zur kurzen Beschreibung: **Herkunft / Produzent** (`{origin}`, z. B. „Cantina Zeni, Gardaland, Veneto“) und **Langtext** (`{long_description}`, ausführlicher Werbetext, z. B. Weinbeschreibung). Ebenen-Bedingungen „Nur mit Herkunft“, „Nur mit Langtext“, „Nur ohne Langtext“; Layout-Einstellung **„Nur für Produkte mit“** Langtext/Herkunft (z. B. ein Layout „Weinempfehlung“, das nur für Produkte mit Langtext verwendet wird). Auch in CSV-Export/-Import |
| Nicht für Kategorien | Layout-Einstellung **„Nicht für Kategorien“** (Produkt- und Aktions-Layouts): für Produkte dieser Kategorien wird das Layout nie gewählt – das Gegenstück zu „Nur für Kategorien“. Nur wenn sonst gar kein Layout passt, wird es trotzdem verwendet, damit das Produkt nicht verschwindet |
| Fotoformat | Layout-Einstellung **„Geeignet für Produktfotos im“**: Hoch- und Querformat (Standard), nur Hochformat, nur Querformat oder keins (nur Produkte ohne Foto). Ein Produkt mit Hochformat-Foto bekommt dann nur Layouts für Hochformat oder „alle“. Gibt es kein passendes, wird wie bisher aus allen gewählt |
| Zweisprachig (Englisch) | Produkte: Name, Beschreibung, Herkunft, Langtext, Einheiten auch auf Englisch (`{name_en}`, `{description_en}`, `{origin_en}`, `{long_description_en}`, `{price_label_en}`, `{price2_label_en}`) – leer = deutscher Text. Im Produkt-Editor aufklappbarer Bereich „Englisch“, Filter „Englisch: übersetzt / Übersetzung fehlt“, Spalten „Name (EN)“, „Beschreibung (EN)“, CSV. Kategorien: Untertitel (`{category_subtitle}`, z. B. „Antipaste“, „ca. 300 g“, „2 cl“) sowie Name/Untertitel/Beschreibung auf Englisch (`{category_en}`, `{category_subtitle_en}`, `{category_description_en}`) |
| Allergene | Auswahl per Häkchen (A–R nach österr. Kennzeichnung) plus freie Zusatzangabe. „Enthält keine Allergene“ ist ein eigener Zustand: Tabelle zeigt „–“, nicht gesetzt bleibt leer. `{allergens}` bleibt in beiden Fällen leer, Ebenen mit „nur mit Allergenen“ bleiben ausgeblendet. CSV: `-` = keine Allergene |
| Medien | Drag-&-Drop-Upload; automatische Konvertierung nach **WebP** (Qualität/max. Größe einstellbar), Original bleibt erhalten. „Alle neu optimieren“. **Videos** (MP4, M4V, WebM, MOV) im eigenen Ordner „Videos“: werden unverändert gespeichert, Maße, Länge und ein Standbild ermittelt der Browser beim Hochladen; Abspielen per Doppelklick |
| Foto-Editor | Zuschneiden mit festen Seitenverhältnissen **oder exakt passend zu einem Foto-Feld eines Layouts**, Drehen, Spiegeln, Helligkeit, Kontrast, Sättigung, Schärfe, Ausgabeformat |
| Layouts | Ebenen-Editor: Text, Datenfelder (`{name}`, `{price}`, `{description}`, `{category}`, `{price2}`, `{price_regular}` (Normalpreis während einer Aktion), `{allergens}`, `{highlight_label}`, `{time}`, …), Produktfoto, Logo/Bild, Rechteck/Ellipse (mit Verlauf), Linie, **QR-Code** (Link, Freitext oder WLAN-Zugang, intern erzeugt, Farbe/Hintergrund/Ruhezone/Fehlerkorrektur einstellbar; oder das Bild eines extern erzeugten Codes; Inhalte aus anderen Layouts und Druckkarten übernehmbar), **Video** (läuft auf den Fernsehern in der Fläche, unabhängig vom Produkt; Ebenen darüber bleiben sichtbar; im Editor, in Vorschauen und im Druck als Standbild), animierte Effekte (Schnee, Funkeln, Konfetti, Luftballons, Seifenblasen, Feuerwerk, Herbstlaub, Rosenblätter, Herzen, Lichterkette, Dampf, Glanz-Streifen auf einem Element, Oster-Hase/-Eier/-Küken). Eigene Schriftarten (TTF/OTF/WOFF2). Bedingte Ebenen (z. B. „nur bei Aktion“, „nur mit 2. Preis“). Pro Layout einstellbar, ob Overlays von Kalender-Tags erscheinen: immer, nur ohne animierte Effekte (kein Schneefall) oder nie – z. B. für ruhige Getränkelisten. Gewichtung (mit Anzeige des Anteils in %), Einschränkung auf Typ/Kategorie. Quer- und Hochformat. PNG-Export |
| Präsentationen | Produkte per Häkchenliste hinzufügen, **ganze Kategorien dynamisch** (neue Produkte erscheinen automatisch; optional „Nur mit Foto“), Plakate, **Videos** (mit Ton – global unter Einstellungen → Präsentationen und je Präsentation abschaltbar; spielt der Browser keinen Ton automatisch ab, läuft das Video stumm; ohne eigene Dauer läuft die Folie so lange wie das Video, mit Dauer wird abgeschnitten), statische Folien, Kamerabilder. Reihenfolge per Drag & Drop, Buttons **Mischen** und **Nach Kategorie sortieren**, Dauer/Übergang je Folie, Zufallsreihenfolge, Layout fix oder zufällig. **Alle Folien als PNG-ZIP** |
| Layout-Ordner | Eigene Ordner je Zweck, beliebig verschachtelt (z. B. Statisch / Plakat › Events › Weihnachten › Weihnachtsfeiern). Anlegen über **Ordner** oder Rechtsklick, Layouts per Ziehen auf einen Ordner (links im Baum, als Kachel oder im Pfad oben) oder über Rechtsklick → „In Ordner verschieben …“; im Layout-Editor unter Einstellungen → „Ordner“. Umbenennen, Löschen (Layouts bleiben und rutschen eine Ebene höher), Ordner exportieren. Suche findet Layouts in allen Ordnern. Ordner dienen nur der Übersicht – Tags bleiben für Events zuständig. Auch „Statische Folie hinzufügen“ in Präsentationen zeigt die Ordner |
| Präsentations-Ordner | Reiter Präsentationen = Übersicht (Raster oder Liste, mit Vorschaubild, Anzahl Einträge und „Verwendet von“ – Gruppen, Fernseher, Zeitpläne, Events) mit eigenen, verschachtelten Ordnern links – wie bei den Layouts: anlegen, umbenennen, löschen, per Ziehen oder Rechtsklick → „In Ordner verschieben …“ einsortieren, Suche über alle Ordner. Ein Klick öffnet den Editor als eigene Seite (oben „Zurück“ und Pfad); ein Klick auf den Reiter führt ebenfalls zurück zur Übersicht. In allen Auswahllisten steht der Ordnerpfad vor dem Namen |
| Kategorie als Liste | Layout-Zweck **„Kategorie-Liste“** mit der Ebene **Produktliste**: eine Zeile wird einmal gestaltet (Spalten frei platzierbar, z. B. `{name}`, `{description}`, `{price_label}`, `{price}`, `{price2_label}`, `{price2}`) und für jedes Produkt der Kategorie wiederholt; Trennlinie, Zebra-Streifen. Ideal für Getränke ohne Fotos. Passen nicht alle Produkte hinein, wird automatisch auf mehrere Folien verteilt (`{page}` = „Seite 1 / 2“). Überschrift `{category}`, Untertitel `{category_description}` (Beschreibung der Kategorie). In der Präsentation: Folie **„Kategorie als Liste“** (alle Getränke-, alle Speisen- oder ausgewählte Kategorien; wahlweise ein Element je Kategorie für eigene Dauer/Layouts). Listen-Layouts blenden animierte Overlays (z. B. Schneefall) standardmäßig aus |
| Kalender | **Plakat / Folie einblenden** (alle n Folien, Bilder und statische Layouts rotierend), **Aktion (Produkte)** (einzelne Produkte mit einem Aktionspreis für alle, eigenem Preis pro Produkt oder −x %), **Aktion (Kategorie)** (ganze Kategorien dynamisch, einzelne Produkte ausnehmbar, Fixpreis oder −x %), **Produkt hervorheben** (ohne Preisänderung, z. B. Spargelwochen) – jeweils optional alle n Folien eine Aktionsfolie einschieben; `{price}` zeigt dann den Aktionspreis, `{price_regular}` den Normalpreis, **Präsentation ersetzen** (z. B. Weihnachtsfeier). Datum, Uhrzeit (auch über Mitternacht), Wochentage, Gruppen, „TVs einschalten“. Geschlossene Tage (Ruhetag, Sondertage) sind markiert, Events laufen dort nicht (außer mit „Fernseher einschalten“). Ein Event wirkt auf alle Fernseher und kann Ausnahmen pro Gruppe oder einzelnem Fernseher haben: Event-Inhalt, normales Programm, nur eigene Folien oder eine andere Präsentation, Fernseher ein/aus/nicht ändern (z. B. geschlossene Gesellschaft: Gastraum Willkommensplakat, Bar aus, Eingang „Heute geschlossene Gesellschaft“). Erscheint auch als HA-Kalender |
| Präsentation nach Uhrzeit | Normalbetrieb ohne Kalender: pro Gruppe (oder Fernseher) Zeitfenster mit eigener Präsentation, z. B. Bar ab 17:00 Getränke, sonst Speisekarte. Kalender-Events und manuelle Auswahl haben Vorrang |
| Vorschau | „Zeitmaschine“: Fernseher, Datum und Uhrzeit wählen → alle Folien, die zu diesem Zeitpunkt laufen würden, als Galerie mit Begründung (Präsentation, vom Kalender eingeschoben, Aktion mit Preis, Tag-Layouts, Overlays). Klick startet den Player ab dieser Folie. Klick auf eine Folie startet den Player genau mit dieser Folie (gleiche Reihenfolge und gleiches Layout wie in der Galerie, auch bei gemischten Präsentationen) |
| Öffnungszeiten | Pro Wochentag mehrere Zeiträume, Sondertage, Vor-/Nachlauf |
| TV-Steuerung | Pro Gruppe: nach Öffnungszeiten, eigener Zeitplan, immer an, manuell. Geschaltet wird nur bei Zeitplan-Wechseln, eine manuelle Änderung bleibt also bis zum nächsten Wechsel bestehen |
| Player | Überblenden/Schieben/Zoom/Ken Burns, Vorladen, Offline-Cache (läuft bei HA-Neustart weiter), Laufschrift, Schwarzbild, Kamera-Wand, täglicher Reload um 04:00 |
| Export/Import | ZIP komplett (inkl. Bilder & Schriften), nur Konfiguration oder JSON |
| Layouts teilen | Einzelne oder mehrere Layouts als `.signage-layout.json` exportieren und auf einem anderen System importieren – verwendete Bilder und Schriften reisen mit |
| Medien & Schriften teilen | Unter Medien: Ordner oder alle Medien und Schriften als `.signage-media.json` exportieren und auf einem anderen System über „Paket importieren“ einspielen (bereits vorhandene Bilder und Schriften werden übersprungen). Einzelne Schriftdateien (TTF/OTF) direkt herunterladen |

### Druck-Layouts

* Eigener Layout-Zweck **„Druck-Layout“** (Layouts → **+ Druck-Layout**): wird nie auf Fernsehern gezeigt, sondern im
  Druckkarten-Editor (Block „Signage-Layout“) verwendet. Gestaltet wird in **1200 dpi** (1 mm = 47,24 px,
  1 pt = 16,7 px); Größe in den Layout-Einstellungen in mm, Raster in mm.
* Vorlagen: **DIN hoch · Foto oben/unten**, **DIN hoch · Drittel** (3 Produkte je Blatt), **DIN hoch · Viertel · Foto
  links/rechts** (4 je Blatt), **DIN quer · Foto links/rechts**, **Highlight · Foto links/rechts** (190 × 80 mm, wie der Highlight-Block) und leer.
  Ein halbiertes DIN-Blatt hat wieder dasselbe Seitenverhältnis – z. B. „Hochformat, 4 Produkte im Raster“ =
  Block mit „DIN quer · 1 Produkt“, 2 nebeneinander.
* Neue Ebenen-Eigenschaft **„Folgt auf Ebene“** (für alle Layouts): die Ebene rückt um den Platz nach oben, den die
  gewählte Ebene darüber nicht braucht (kürzerer Name, einzeilige Beschreibung, keine Tags, kein Foto) – Textstapel
  wie Kategorie → Name → Linie → Tags → Beschreibung → Preis bleiben so ohne Lücken. Optional – die Vorlagen nutzen
  feste Rahmen: jeder Text bleibt in seinem Rahmen (zu lange Namen werden verkleinert, Beschreibungen nach der
  eingestellten Zeilenzahl gekürzt).

### Tags (Advent, Ostern, …) und Overlays

* Layouts können **Tags** bekommen (Layout-Einstellungen), z. B. „Advent“.
* **Overlay** ist ein eigener Layout-Zweck: nur Deko-Ebenen (Lichterkette, Schneefall, Schriftzug …), ohne Hintergrund.
  Ein Overlay passt sich automatisch an jedes Format an (Quer/Hoch, 4K/Full HD).
* Kalender-Event **„Tags aktivieren“**: Solange es aktiv ist, werden Produkt-/Aktions-Layouts mit diesen Tags verwendet
  (gibt es keine, laufen die normalen weiter) und **alle Overlays mit diesen Tags über jedes Layout gelegt**.
* Kalender-Event **„Overlay aktivieren“** (eigene Art, getrennt von den Tags): die angehakten Overlays liegen über
  jeder Produktfolie, solange das Event läuft – auf den Fernsehern, für die es gilt. Overlays brauchen dafür keinen Tag.
  (Events anderer Arten, bei denen in 1.30.0b15 Overlays direkt gewählt wurden, behalten diese.)
* Ohne aktive Tags (und ohne direkt gewählte Overlays) laufen nur Layouts **ohne** Tag; Overlays sind dann unsichtbar. Events können auf Gruppen beschränkt sein – die Übersicht zeigt die aktiven Tags je Gruppe.
* Mehrere Tags können gleichzeitig aktiv sein (z. B. „Winter“ + „Advent“).

### Sondertage automatisch ankündigen

* Unter *Öffnungszeiten → Sondertage*: „Ankündigen ab“ (Standard 7 Tage vorher) und „Liste umfasst“ (Standard 21 Tage).
* Liegt ein Sondertag in der Ankündigungsfrist, ist automatisch der Tag **„Sondertage“** aktiv – Overlays/Layouts mit diesem Tag erscheinen ohne Kalender-Event.
* Platzhalter für Text-Ebenen: `{special_days}` (z. B. „Do, 24.12.2026 - geöffnet von 11:00 bis 14:00“) und
  `{special_days_with_notes}` („… - Heiligabend“), eine Zeile pro Tag; vergangene Tage fallen automatisch heraus.
  Sondertage können mehrere Zeiträume haben (z. B. mit Mittagspause).
* `{opening_hours}` / `{opening_hours_compact}`: reguläre Öffnungszeiten, aufeinanderfolgende gleiche Tage zusammengefasst
  („Mittwoch bis Sonntag: 11:30 bis 14:00 und 17:00 bis 22:00“); optional durch eigenen Text ersetzbar.
* Live-Status (wird bei jeder Folie neu berechnet, inkl. Sondertage – z. B. für einen Fernseher, der durchgehend läuft):
  `{open_status}` („Jetzt geöffnet“ / „Zurzeit geschlossen“), `{open_next}` („Geöffnet bis 22:00“, „Heute geöffnet ab 17:00“,
  „Morgen geöffnet ab 11:30“, „Am Mittwoch geöffnet ab 11:30“), `{open_status_line}` (beides in einer Zeile),
  einzeln: `{next_open_day}` („heute“, „morgen“, „Mittwoch“), `{next_open_time}`, `{close_time}`.
* Layout-Einstellung **Anzeigen**: immer, nur während oder nur außerhalb der Öffnungszeiten. Folien, für die gerade kein
  Layout passt, werden übersprungen.

### Preise mit Stichtag (Preisverlauf)

* *Speisekarte → „Preise ändern“*: neue Preise in die Tabelle eintragen (Änderung in % wird angezeigt), dann
  „Neue Preise übernehmen …“ → **sofort** oder **ab Stichtag** (gilt ab 00:00 Uhr), optional mit Bezeichnung.
* Geplante Änderungen sind mit ⏱ markiert und im Produkt unter „Preisverlauf“ bearbeit- oder verwerfbar.
* Das Produkt bleibt dasselbe – Präsentationen, Fotos und Events müssen nicht angepasst werden.
* Geplante Preise stehen in der Liste direkt in der Spalte Preis bzw. 2. Preis („ab 01.01.: 18,90 €“).
* *Preise ändern → Geplante Umstellung verschieben …*: alle Produkte einer vorgemerkten Umstellung auf ein anderes Datum schieben.
* Direkte Preisänderungen (Produkt-Dialog, Inline-Bearbeitung, CSV, Dienst `set_item`) landen als Eintrag „ab heute“ im Verlauf.

### Titelleiste

Die Hauptreiter stehen direkt in der Titelleiste neben dem App-Icon, rechts die Knöpfe „Suchen“ und „Druckkarten-Editor“. Bei wenig
Platz fällt zuerst der Name „Restaurant Signage“ weg, dann die Beschriftung des Druck-Knopfs; auf schmalen Geräten
werden die Reiter zur Auswahlliste.

### Smartphone-Seite „Signage Handy“

Eigene Seite für unterwegs (Seitenleiste „Signage Handy“, auch in der Home-Assistant-App), gebaut für kleine Bildschirme –
die PC-Oberfläche bleibt unverändert. Öffnet man die PC-Oberfläche am Handy, weist ein Balken auf die Handy-Seite hin.

| Bereich | Was geht |
|---|---|
| Jetzt | Geöffnet/geschlossen, alle Fernseher ein/aus, Laufschrift (alle oder je Gruppe, mit Dauer), je Gruppe Ein/Aus-Schalter, Präsentation wählen, Player neu laden; Tippen auf einen Fernseher: **Live-Bild** der gerade gezeigten Folie als Fernbedienung (links tippen = Folie zurück, rechts = weiter, Mitte = Infos zu Präsentation, Folie, Layout ein/aus – standardmäßig aus), Status, eigene Präsentation, ein/aus, Neu laden, Identifizieren. Die Präsentation läuft danach normal weiter |
| Karte | Suche, Speisen/Getränke, Kategorien; Produkt aktiv/ausverkauft per Schalter; Bearbeiten von Name, Beschreibung, Preisen (geplante Preisänderungen werden angezeigt), Kategorie, Tags, Badge, Allergene, Englisch; **Foto direkt mit der Kamera** hochladen oder aus den Medien wählen; neue Produkte |
| Kalender | Nächste 14 Tage (geschlossene Tage rot), Events mit Aktiv-Schalter; neue Events „Plakat / Folie“ (Bilder, Plakate, Videos) und „Präsentation ersetzen“; bei Aktionen/Tags lassen sich Titel, Zeitraum und Aktiv ändern, der Rest am PC |
| Zeiten | Wochenzeiten und Sondertage (geschlossen oder eigene Zeiten, Notiz) |
| Medien | Ordner, Hochladen (Fotos und Videos), umbenennen, Ordner wechseln, löschen |

Layout-Editor, Präsentationen, Druckkarten und Einstellungen gibt es nur am PC. Beim Hochladen zeigt ein Fenster den
Fortschritt in Prozent (abbrechbar) – auf beiden Oberflächen.

### Gäste-Speisekarte fürs Handy

Speisekarte für die Gäste (z. B. per QR-Code am Tisch): Speisen und Getränke mit Fotos, Tags, Allergenen und
Preisen, Deutsch/Englisch, Suche und Tag-Filter – live aus den Produktdaten. Einschalten unter Einstellungen →
Gäste-Speisekarte. Die Seite ist nur mit einem geheimen Schlüssel erreichbar und wird über die Restaurant-Website
weitergereicht (Proxy), damit die Home-Assistant-Adresse geheim bleibt: Anleitung und PHP-Vorlage in
[docs/gaeste-speisekarte.md](docs/gaeste-speisekarte.md).

### Benachrichtigungen

Einstellungen → Benachrichtigungen. Oben die **Empfänger**: Benachrichtigungsdienste wie `notify.mobile_app_<handy>`
(Companion App), Telegram usw. oder Notify-Entitäten (`notify.send_message`). Darunter die **Regeln**, jede mit Auslöser,
Empfängern (keiner gewählt = alle), Titel und Nachricht mit Platzhaltern, optionaler Ruhezeit und „Testnachricht senden“:

| Auslöser | Einstellung | Platzhalter |
|---|---|---|
| Event beginnt / endet | Vorlauf in Minuten, nur bestimmte Events | `{event} {start} {ende} {zeit} {datum} {wochentag} {minuten} {beschreibung}` |
| Event am Vortag ankündigen | Uhrzeit, Tage vorher | wie oben, dazu `{wann}` (morgen, übermorgen …) |
| Geplante Preisumstellung | Uhrzeit, am selben Tag oder Tage vorher | `{datum} {wochentag} {wann} {anzahl} {produkte}` |
| Fernseher offline | Minuten offline, nur bestimmte TVs, nur zur Öffnungszeit, „wieder online“ melden | `{display} {minuten}` |
| Tageszusammenfassung | Uhrzeit | `{oeffnungszeiten} {events} {anzahl_events} {preise} {fernseher} {datum} {wochentag}` |

`{restaurant}` geht überall. Ganztägige Events werden nur über „am Vortag ankündigen“ gemeldet. Jede Nachricht geht pro
Anlass nur einmal raus; nach einem Neustart wird eine fällige Nachricht noch bis zu 15 Minuten nachgeholt.

**Optionen für die Companion App** je Regel: Dringlichkeit (leise, normal, zeitkritisch, kritisch – kritisch klingelt auch
bei Lautlos und ignoriert die Ruhezeit), Android-Kanal, Tag (ersetzt die vorige Nachricht derselben Regel), Gruppe,
Link beim Antippen, Bild, Icon, Farbe, automatisch entfernen nach x Sekunden, sticky, nicht wegwischbar und bis zu drei
Aktions-Buttons mit Link.

### Events: andere Folien und Events ausblenden

Im Event-Dialog unter „Während dieses Events ausblenden“: **alle anderen eingeblendeten Folien und Aktionen** (Plakate,
Aktionen, Hervorhebungen anderer Events pausieren – Tags/Overlays und Präsentations-Wechsel bleiben) oder **ausgewählte
Folien oder Events**: einzelne Folien (statische Layouts und Bilder, die in Präsentationen oder Plakat-Events vorkommen)
verschwinden überall, ausgewählte Events (jeder Art) pausieren ganz. So ersetzt z. B. die Weihnachts-Willkommensfolie
die normale Willkommensfolie. Gilt nur auf den Fernsehern und in der Zeit, in der das Event selbst läuft – z. B. zeigt eine
Weihnachtsfeier ihre Firmenfolie statt der Advent-Begrüßung, davor und danach läuft die Advent-Folie normal.

### Suche (Strg+K)

Knopf „Suchen“ in der Titelleiste oder Strg+K (Mac: ⌘K): findet Produkte (auch über englischen Namen, Beschreibung,
Tags, Herkunft), Kategorien, Layouts, Präsentationen, Events, Medien, Fernseher, Gruppen, Druckdokumente und
Einstellungsseiten. Pfeiltasten wählen, Enter öffnet direkt den Bearbeiten-Dialog bzw. die Seite.

### Papierkorb

Gelöschte Produkte, Kategorien, Layouts, Präsentationen, Events, Medien, Schriften, Fernseher, Gruppen und Druckdokumente
landen 30 Tage im Papierkorb (Einstellungen → Papierkorb) und lassen sich dort wiederherstellen. Direkt nach dem Löschen
gibt es „Rückgängig“ in der Meldung unten. Bild- und Schriftdateien werden erst beim endgültigen Löschen entfernt.

### Englisch per KI vorschlagen

Braucht in Home Assistant eine Integration mit **AI Task** (z. B. OpenAI, Google Gemini, Anthropic, Ollama); welche
Entität, lässt sich unter Einstellungen → Allgemein → Übersetzung (KI) festlegen (leer = Standard von HA).

* Speisekarte → „Englisch (KI) …“: Vorschläge für alle Felder ohne Übersetzung (oder nur die gewählte Kategorie, auf
  Wunsch mit Kategorien) als Liste zum Prüfen, Ändern und Abhaken – gespeichert wird erst mit „Übernehmen“.
  Pro Durchgang bis zu 160 Felder.
* Produkt-Dialog → „Per KI vorschlagen“ neben „Englisch“: füllt nur leere englische Felder dieses Produkts.

Italienische Namen bleiben, deutsche Texte werden übersetzt; Herkunft, Einheiten und Kategorie-Untertitel werden nur
übernommen, wenn die Übersetzung abweicht (Regeln wie in `docs/speisekarte-regeln.md`).

### Automatische Sicherung

Einstellungen → Export / Import / Sicherung: täglich, wöchentlich oder monatlich zur gewählten Uhrzeit eine Sicherung
(`signage-auto-JJJJMMTT-HHMMSS.zip`) in einen Ordner (Standard `/share/signage-backups`), die letzten N bleiben erhalten.
Wahlweise mit Bildern/Schriften und Originalfotos. Schlägt eine Sicherung fehl, gibt es eine Benachrichtigung an alle
Empfänger (ohne Empfänger: HA-Benachrichtigung) und am nächsten Tag einen neuen Versuch. „Jetzt sichern“ startet sofort.

**Inkrementell (Standard):** Bilder, Schriften und Originalfotos liegen nur einmal im Unterordner `media` des
Sicherungsordners, benannt nach ihrem Inhalt (`media/<sha256>.webp`). Jede Sicherung (ZIP) enthält nur die Daten
(`data.json`) und eine Liste, welche dieser Dateien dazugehören (`manifest.json`) – bei unveränderten Fotos also nur
wenige KB. Neue oder geänderte Fotos kommen bei der nächsten Sicherung dazu.

```
/share/signage-backups/
  signage-auto-20261201-033000.zip   ← Daten + Liste (wenige KB)
  signage-auto-20261208-033000.zip
  media/                             ← alle Bilder, je Inhalt nur einmal
```

* Jede verbleibende Sicherung ist für sich vollständig wiederherstellbar (keine Kette aus Voll- und Teilsicherungen) –
  Voraussetzung ist der Ordner `media` daneben. Beim Kopieren auf einen anderen Datenträger also den ganzen Ordner
  kopieren.
* Die Rotation löscht alte ZIPs und danach Dateien im Ordner `media`, auf die keine Sicherung mehr verweist. Liegt im
  Ordner eine beschädigte ZIP, wird zur Sicherheit nichts aufgeräumt (Warnung im Log).
* Die Liste in den Einstellungen zeigt je Sicherung die ZIP-Größe, die zugehörigen und die neu hinzugekommenen Medien
  sowie die Größe des Medienordners.
* **Wiederherstellen:** Knopf in der Liste oder `restaurant_signage.import_backup` mit dem Pfad der ZIP – die Bilder
  werden aus dem `media`-Ordner daneben geholt (bzw. aus dem eingestellten Sicherungsordner) und beim Kopieren geprüft.
  Fehlt eine Datei, wird nichts ersetzt.
* **Vollständige ZIP:** Knopf in der Liste – schreibt aus einer Sicherung eine eigenständige ZIP mit allen Bildern
  (`signage-komplett-….zip`, im selben Ordner, wird nicht rotiert), z. B. für den Umzug auf ein anderes System.
* Ohne Haken bei „Inkrementell“ ist jede Sicherung wie früher ein Komplett-Export. Ältere vollständige Sicherungen
  bleiben lesbar und importierbar.

### Druckkarten-Editor (Speisekarte, Flyer, Aushang)

*Speisekarte → „Druckkarten-Editor“* öffnet einen eigenen Browser-Tab – ideal neben der Signage.

* **Startseite:** alle Dokumente als Kacheln (Format, Spalten, Anzahl Blöcke) mit Bearbeiten, Umbenennen,
  Duplizieren und Löschen, dazu „Neues Dokument“ (Name, Format, wahlweise mit Titelseite und allen Kategorien
  gefüllt) sowie Export/Import. „Bearbeiten“ öffnet den Editor im selben Tab, der Pfeil oben links führt zurück.
* Aufbau des Editors: Titelleiste mit Dokumentname, Vorschau Dunkel/Druck und Sprache (Mitte) sowie
  „Drucken / PDF“ (rechts). Links die Gliederung mit „Einfügen“ (Blöcke, Seiten- und Spaltenumbruch), rechts die
  Eigenschaften – beide Seitenleisten lassen sich einklappen und in der Breite ziehen (wird gemerkt); die rechte
  klappt bei Auswahl eines Blocks wieder auf. Unter der Vorschau eine Statusleiste mit Speicherstatus und Zoom.

* Vorlagen: A4 hoch, A4 quer 2-spaltig, Flyer 3-spaltig (Wickelfalz), Schaukasten 5-spaltig (A4 quer und A0 quer –
  bei A0 ist jede Spalte etwa A4-breit, daher dieselben Textstile wie A4), A3, Tischaufsteller
  A5/A6, DL oder eigenes Format (Breite, Höhe, Spalten, Ränder frei einstellbar).
* Blöcke: Gerichte mit Beschreibung, Preislisten (Größen werden automatisch gruppiert), Weine mit Herkunft und
  Langtext, Empfehlung mit Produktpreis, Hinweise, Zwischenüberschriften, freie Flächen (Logo, Texte) und ein
  Kopfbereich über alle Spalten. Seiten- und Spaltenumbrüche per Ziehen in der Gliederung.
* **Datenfelder in Texten** (freie Texte, Hinweise, Zwischenüberschriften, Empfehlungen): `{stand}` = Datum „Preise
  gültig am“, `{heute}` = Tag des Drucks – z. B. „Stand: {stand}“ (Deutsch 07.12.2026, Englisch 7 Dec 2026).
  **Öffnungszeiten** aus *Einstellungen → Öffnungszeiten*, die sich dort automatisch mitändern (auf English englisch):
  `{opening_hours_line}` (wie auf der Karte: „Mittwoch bis Sonntag 11.30 – 14.00 Uhr und 17.00 – 22.00 Uhr“,
  Ruhetage am Ende), `{opening_hours}` und `{opening_hours_compact}` (wie im Layout-Editor), `{special_days}` /
  `{special_days_with_notes}` (Sondertage, gleiche Vorlaufzeit wie auf den Bildschirmen) und `{restaurant}`.
  Einfügen über die Auswahl „Datenfeld einfügen“ unter dem Textfeld.
* Textstile je Dokument (Größe, Schrift, Farbe, Abstände). Schriften aus *Einstellungen → Schriften*, Bilder aus den Medien.
  Textstil **„Tags“** für die Tags neben dem Namen: Größe, Schrift, Farbe (für Tags ohne eigene Farbe), Schreibweise
  (klein / wie eingegeben / GROSS) und **Rahmen** ein/aus.
  **Textstile für Textfelder** (freie Flächen, Kopfbereich): Titel, Untertitel, Fließtext, Öffnungszeiten,
  Kleingedrucktes – Größe, Schrift, Farbe, Laufweite, Zeilenhöhe, Großbuchstaben. Ein Textfeld wählt seinen Stil unter
  „Auswahl“; einzelne Werte lassen sich dort überschreiben (markiert „eigener Wert“, „Auf Textstil zurücksetzen“).
  Neue Textfelder bekommen den Stil „Fließtext“, bestehende behalten ihre eigenen Werte.
  **Hinweise, Empfehlungen und Zwischenüberschriften** können unter „Auswahl → Schrift“ einen anderen Textstil
  verwenden (z. B. „Gerichte & Weine: Namen“, damit eine Empfehlung wie ein Gericht aussieht) und Größe, Schrift und
  Farbe für den einzelnen Block überschreiben – auch als Blockvorlage.
* **Live:** Ändert sich ein Produkt, eine Kategorie oder ein Preis, aktualisiert sich der offene Editor sofort.
  Preise werden zum gewählten Datum berechnet („Preise gültig am“) – so lässt sich die Karte mit den Preisen
  einer geplanten Preisänderung drucken, bevor sie gilt.
* Dunkle Vorschau zum Arbeiten; gedruckt wird immer schwarz auf weiß. „Drucken / PDF“ öffnet den Druckdialog
  (für eine PDF „Als PDF speichern“, Ränder „Keine“).
  Der vorgeschlagene Dateiname besteht aus Druckdatum und Dokumentname, z. B. „2026-12-11 Speisekarte A4“.
* **Druckerei (CMYK)**: PDF für die Druckerei in zwei Schritten – zuerst wie gewohnt über den Druckdialog
  „Als PDF speichern“ (Ränder „Keine“, Hintergrundgrafiken an), dann die gespeicherte PDF im Dialog ablegen.
  Home Assistant wandelt alle Farben, Verläufe und Fotos nach CMYK um und gibt „… CMYK.pdf“ zurück; Schrift und
  SVG-Logos bleiben Vektoren. Das Format ist genau die sichtbare Fläche (ohne Beschnitt, ohne Schnittmarken).
  Schwarz und Grautöne werden reines K, Hausfarben nehmen den Wert aus *Einstellungen → Farben → Favoriten*
  (Feld „CMYK für Druck“, z. B. `100 20 90 55`), alle übrigen Farben werden rechnerisch umgerechnet (ohne
  ICC-Profil). Benötigt das Python-Paket `pypdf` (wird von Home Assistant automatisch installiert).
* **Logos als Vektorgrafik**: SVG-Dateien lassen sich in die Medien hochladen. Sie werden beim Hochladen geprüft
  (Skripte, Ereignisse und externe Verweise werden entfernt), bleiben als Vektor erhalten und werden im Druck
  verlustfrei skaliert. Zuschneiden ist bei SVG nicht möglich – dafür das Grafikprogramm verwenden.
* **Direkt-Druck** (per IPP über Home Assistant, ohne Druckdialog): pro Dokument unter *Dokument → Direkt-Druck*
  freischalten – dann erscheint oben der Knopf „Direkt-Druck“. Beim Drücken wird nur die **Anzahl Kopien** abgefragt
  (Vorschlag pro Dokument einstellbar); daneben Druckerstatus (z. B. „Toner fast leer“, „Papierstau“) und die
  Einstellungen. Papiersorte, Fach, Farbe, ein-/beidseitig und Kopien gelten global (*Drucker & Standardwerte …*:
  Drucker-Adresse, aus der HP-/IPP-Integration vorgeschlagen, „Verbindung prüfen“, Auflösung 300/600 dpi) und lassen
  sich pro Dokument überschreiben; Sorten und Fächer meldet der Drucker selbst. Weicht das Papier vom eingelegten ab,
  erscheint „Bitte … einlegen“, danach „Wieder Normalpapier einlegen“. Die Seiten werden im Browser in
  Druckauflösung gerendert und als PDF an den Drucker geschickt (Auftragsname = Dateiname); bis A4/Legal.
* Die Dokumente werden automatisch in Home Assistant gespeichert (knapp eine Sekunde nach jeder Änderung,
  Anzeige links in der Statusleiste; Sammlung `print_docs`, auch im Export enthalten) – einen Speichern-Knopf braucht es nicht.
* Rückgängig/Wiederholen (Strg/Cmd + Z, Strg/Cmd + Umschalt + Z) – auch im Layout-Editor.
* Symbolleiste über der Vorschau: „Preise: Heute“ (Auswahl: heute, die nächsten geplanten Preisänderungen oder ein
  beliebiges Datum), Rückgängig/Wiederholen, Block verschieben, duplizieren, entfernen, Format übertragen,
  Abstände, Vorlagen.
* **Abstände anzeigen:** färbt Außenabstand, Innenabstand und Zeilenabstand jedes Elements ein (ähnlich den
  Formatierungszeichen in Word); mit der Maus über ein Element zeigt die Werte in mm und woher sie kommen.
* Block-Abstände (außen/innen, alle vier Seiten): Standard unter *Dokument*, pro Block unter *Auswahl* überschreibbar.
* Bilder behalten standardmäßig ihr Seitenverhältnis; abgeschaltet lassen sich Breite und Höhe getrennt ziehen
  (ebenso im Layout-Editor, dort mit Knopf „Original-Seitenverhältnis“).
* **Vorlagen** (Symbolleiste): legt fest, wie neu eingefügte Blöcke je Art aussehen (Abstände, Beschreibungen,
  Umbruch, Breite, Standardtext) – mit Vorschau und Abstandsanzeige. Im ausgewählten Block: „Auf Standard
  zurücksetzen“ bzw. „Als Vorlage speichern“. Die Vorlagen gelten **je Format**: A4 hoch und A4 quer teilen sich
  einen Satz, Schaukasten, Flyer, A3, A5, A6, DL und eigenes Format haben jeweils einen eigenen. Eingebaute
  Standardwerte (auf A4 abgestimmt) werden für die anderen Formate im Verhältnis der Textgrößen umgerechnet.
  Die Vorschau zeigt den Block in der echten Spaltenbreite und im Zoom des aktuellen Dokuments.
* Rechte Seitenleiste aufgeräumt: Erklärungen zu einem Feld erscheinen als Tooltip beim Überfahren (Beschriftung
  gepunktet unterstrichen), allgemeine Hinweise über das Info-Symbol an der Überschrift. Abschnitte wie „Abstand je
  Produkt“ oder „Abstände dieses Blocks“ lassen sich einklappen; der Zustand bleibt beim Wechsel zwischen Blöcken.
  Die Produktauswahl (Häkchen bzw. eigene Reihenfolge) öffnet sich als Popup über „Auswählen …“.
* Die **Breite** (halbe Spalte links/rechts) eines Blocks wird beim Überschreiben nie geändert – weder durch
  „Auf Standard zurücksetzen“, „Auf alle Blöcke anwenden“ noch „Format übertragen“.
* Neue Dokumente im Format A4 hoch oder A4 quer bekommen die Textstile der Antonio-Speisekarte A4.
* Gliederung: Badge *angezeigt/gesamt* je Block – orange, wenn Produkte abgewählt oder inaktiv sind, rot, wenn ein
  eingebundenes Produkt bzw. eine Kategorie gelöscht wurde.
* Läuft eine Seite über, warnt die Symbolleiste („Achtung: Seite n läuft über“, Klick springt hin); vor dem
  Drucken kommt ein Hinweis, der sich übergehen lässt.
* Gerichte mit Beschreibung: Beschreibung vor dem Preis umbrechen (Standard) oder bis unter den Preis laufen lassen.
* Freie Elemente lassen sich horizontal und vertikal zentrieren.
* **QR-Code** als Element freier Flächen (Link, Freitext, WLAN oder eigenes Bild eines Codes) – als Vektorgrafik gedruckt, also bei jeder Größe scharf. Inhalte aus anderen Druckkarten und Layouts übernehmbar.
* Preislisten: Beschreibung unter dem Produktnamen (oder daneben); Größe, Farbe, fett, kursiv, Großbuchstaben, Einzug links,
  Abstand zum Namen und Zeilenhöhe je Block – auch als Vorgabe in der Block-Vorlage.
* Preislisten – Tabellen & Spalten: Abstand zwischen den Tabellen (Gruppen mit eigenen Spaltenköpfen, z. B. „0,33 l | 0,5 l“,
  gemessen von der letzten Produktzeile) und nach der letzten Tabelle, Abstand vor/nach den Spaltenköpfen (Standard aus dem
  Textstil „Größen / Spaltenköpfe“), Farbe der Spaltenköpfe (Standard Akzent). Größen und Spaltenköpfe stehen rechtsbündig.
  Senkrechte Linie mittig zwischen den Spalten – nur zwischen zwei Preisspalten oder zwischen allen Spalten; Farbe (Standard
  Akzent), Dicke, Art, Länge (ab Spaltenkopf oder erster Produktzeile, oben/unten verlängern oder kürzen), abschaltbar.
  Je Block und als Vorgabe in der Block-Vorlage.
* Preislisten – Einzelgrößen einordnen (Standard an): Produkte mit nur einer Größe, die zu einem Spaltenkopf einer
  Zwei-Größen-Tabelle passt (z. B. nur 0,3 l oder nur 0,5 l), stehen in dieser Tabelle in der passenden Spalte; die andere
  Zelle bleibt leer. Andere Größen (z. B. 0,2 l, 0,75 l) stehen separat darunter. Größen werden tolerant verglichen
  („0,3l“ = „0,3 L“ = „0,30 l“). Spaltenbreiten aller Tabellen eines Blocks werden angeglichen (abschaltbar), dazu
  Mindest-/Höchstbreite in mm – die Linien stehen so in allen Tabellen untereinander.
* Vorlagen-Editor: Über der Vorschau lässt sich die Beispiel-Kategorie wählen (nur für die Vorschau).
* **Format übertragen** (Pinsel, Druckkarten- und Layout-Editor): Element/Block wählen, Pinsel klicken, Ziel anklicken
  (Klick = einmal, Doppelklick = mehrmals, Esc beendet). Druckkarte: Texte übernehmen Schrift, Größe, Farbe, Laufweite,
  Ausrichtung; Blöcke gleicher Art alle Gestaltungs-Einstellungen, andere Art die Abstände. Layout-Editor: gleiche
  Elementart alle Gestaltungs-Eigenschaften (nicht Position, Größe, Inhalt), Produktlisten auch die Spalten-Schriften;
  andere Art nur Deckkraft und Schatten.
* Preislisten: Preis- und Größenspalten sind nur so breit wie nötig – mehr Platz für Namen und Kennzeichnungen.
* Preislisten: einstellbarer Spaltenabstand und eine Zwischenspalte zwischen den zwei Preisen bzw. Größe und Preis
  (Standard 10 pt, 0 = keine) – die Linie steht in deren Mitte, zusätzlich horizontal verschiebbar (mm).
* Preislisten mit Beschreibung „Neben dem Produktnamen“: passt die Beschreibung nicht in die Zeile, steht sie automatisch
  unter dem Namen (abschaltbar).
* **Preis „ab“**: Checkbox im Produkt – die Speisekarte zeigt „ab 4,00“ (EN „from 4.00“). Für Signage-Layouts gibt es die
  Platzhalter {price_from} („ab“) und {price_from_en} („from“), z. B. „{price_from} {price}“.
* **Tags als Kennzeichnung** (z. B. scharf, vegan, alkoholfrei): unter *Dokument → Tags* wählen, welche Tags der Produkte
  neben dem Namen gedruckt werden (Gerichte, Preislisten, Weine), optional mit Symbol. Pro Block lassen sich einzelne davon
  ausblenden (z. B. „alkoholfrei“ in der Kategorie Alkoholfrei). Ein Tag entfällt, wenn der Name ihn schon enthält
  („Alkoholfreies Bier“); eine Beschreibung, die nur den Tag wiederholt, ebenso. Farbe, Symbol und englischer Text kommen aus
  *Einstellungen → Tags* der Signage.
  Position: direkt nach dem Namen oder **rechtsbündig** (vor Größe/Preis) – im Dokument, pro Block abweichend einstellbar.
* Preislisten: in der Größenspalte steht nur die Einheit des Produkts – Beschreibungen wie „Glas“ bleiben beim Namen.
* **Highlight mit Produktfoto:** ein Abschnitt je Produkt mit großem Foto, Kategorie, Name, Beschreibung und Preis
  (angelehnt an das Signage-Layout „Antonio (Foto links)“) – nur Produkte wählen, der Rest kommt vom Produkt.
  Foto links/rechts/oben/abwechselnd (links oder rechts zuerst; „oben“ passt für Tischaufsteller im Hochformat), Höhe je Produkt, Farben, Schriftgrößen einzeln,
  Kategoriezeile umbenennen oder ausblenden. Preis immer mit Währung (z. B. „17,30 €“); Tags des Produkts als weiße
  Pillen mit Symbol in Tag-Farbe (eigene Schriftgröße, im Block ausblendbar).
* **Signage-Layout (Druck-Layout):** Produkte im Druckkarten-Editor mit einem frei gestalteten Layout aus dem
  Layout-Editor der Signage darstellen – volle Kontrolle über Position von Foto, Texten, Tags und Schriftgrößen.
  Im Block: Druck-Layout wählen, optional ein zweites für jedes 2. Produkt (z. B. Foto rechts), Produkte auswählen
  (Popup wie beim Highlight), Anzahl nebeneinander und Abstand. Das Layout wird auf die Breite skaliert (Höhe nach
  Seitenverhältnis); Produktdaten, Preise am Stichtag, Englisch und Änderungen am Layout kommen live.
  Vorschau mit 150 dpi; beim Drucken (auch **Strg/Cmd+P**) werden die Layouts in der unter *Dokument → Drucken*
  gewählten **Auflösung (300 / 600 / 1200 dpi)** neu gerendert, Fotos dafür in Originalgröße.
* **Abstand je Produkt** (Gerichte, Preislisten, Weine): fester Abstand über/unter jedem Produkt, damit Produkte mit
  und ohne Beschreibung gleichmäßig stehen – Standard unter *Dokument*, pro Block und in den Vorlagen überschreibbar.
  „Zwischen“ fügt zusätzlich einen leeren Bereich nur zwischen zwei Produkten ein.
* Vorlagen-Editor: „Auf alle Blöcke anwenden“ setzt alle Blöcke dieser Art im Dokument auf die Vorlage. Blöcke mit
  eigenen Einstellungen (z. B. engere Abstände) werden aufgelistet und nur nach Bestätigung je Einstellung geändert.
* Weine: Herkunft & Langtext wahlweise vor dem Preis oder bis unter den Preis umbrechen; die Größe (z. B. „0,75 l“) steht
  links neben dem Preis, bei zweitem Preis (z. B. „1/8 l“) darunter.
* Kontextmenüs (Rechtsklick) in Gliederung und Vorschau: einfügen, Umbrüche, verschieben, duplizieren,
  auf Standard zurücksetzen, als Vorlage speichern, zentrieren, entfernen.
* **Export / Import** (Startseite): Vorlagen und wahlweise Dokumente als JSON, z. B. vom Echt- ins Testsystem.
  Fehlen nach dem Import Produkte oder Kategorien, listet ein Dialog sie auf und die Blöcke sind rot markiert.

### Welche Präsentation läuft?

Priorität (höchste zuerst): manuelle Auswahl am Fernseher → manuelle Auswahl an der Gruppe → Kalender-Event
„Präsentation ersetzen“ (höchste Priorität gewinnt) → Standard des Fernsehers → Standard der Gruppe → globaler Standard.
Im Reiter „Übersicht“ und im Sensor *Aktuelle Präsentation* steht jeweils, warum.

Tipp **Mittags-/Abendkarte**: Event „Präsentation ersetzen“, Mo–Fr 11:00–14:30 → Präsentation „Mittagsmenü“.

## Entitäten in Home Assistant

* `switch.*_fernseher`: je Gruppe, alle TVs der Gruppe ein/aus
* `select.*_prasentation`: je Gruppe **und** je Fernseher: Automatisch / Präsentation / Kamera / Schwarz
* `button.*`: Player neu laden, Alle Fernseher ein/aus, Zeitplan anwenden, Laufschrift entfernen, Alle auf Automatik
* `sensor.*_aktuelle_prasentation`, `binary_sensor.*_player_online` (für Ausfall-Benachrichtigungen), `binary_sensor.*_geoffnet`
* `calendar.*_signage_kalender`

Entitäten für neue Gruppen/Fernseher entstehen automatisch.

## Dienste

```yaml
action: restaurant_signage.set_item           # z. B. per NFC-Tag in der Küche: „ausverkauft“
data: { item: "Tiramisu della Casa", active: false }

action: restaurant_signage.show_message
data: { message: "Küche schließt heute um 21:30", duration: 3600 }

action: restaurant_signage.set_presentation   # auto | blank | camera:camera.x | Name/ID
data: { group: "Bar", presentation: "Happy Hour" }

action: restaurant_signage.set_power
data: { group: "Terrasse", power: false }
```

```yaml
# Fernseher per Automation steuern: next, prev, pause, resume, identify
action: restaurant_signage.player_command
data: { display: "TV Bar", command: identify }
```

Außerdem: `reload_players` (optional `group`, `display`, `hard: true` = Zwischenspeicher leeren), `apply_schedule`.

## UniFi Connect / Display Cast anbinden

Pro Fernseher lassen sich optional eintragen:

* **Power-Entität**: `switch`, `media_player`, `light`, `input_boolean`, `remote` (mit `homeassistant.turn_on/off`)
  oder `button` (wird beim Einschalten gedrückt)
* **Skript beim Ein-/Ausschalten**: bekommt die Variablen `display`, `url`, `power`
* **Skript „URL senden“**: bekommt `url`, `display`; z. B. um beim Display Cast die Web-Quelle zu setzen

Damit lässt sich jede Integration anbinden, egal welche Entitäten oder Dienste deine UniFi-Connect-Integration
anbietet. Beispiel:

```yaml
script:
  displaycast_tv1_ein:
    sequence:
      - action: switch.turn_on            # Entität aus deiner UniFi-Connect-Integration
        target: { entity_id: switch.display_cast_tv1_display }
```

Alternativ, falls sich der TV gar nicht schalten lässt: *Einstellungen → „Bildschirm schwarz, wenn Gruppe aus“*.

## Kameras (UniFi Protect)

Kameras unter *Einstellungen → Freigegebene Kameras* eintragen. Danach können sie in jeder Präsentation als Folie
eingebaut oder über das Select als Vollbild bzw. Kachelwand auf beliebig viele Fernseher geschaltet werden.
Der Player bezieht MJPEG über HA (ohne RTSP im Browser); fällt das aus, nimmt er Einzelbilder im Sekundentakt.
Nur freigegebene Kameras sind über die Player-URL erreichbar.

## Hinweise

* Upload-Limit von HA: ca. 16 MB pro Datei.
* Videos: am besten **MP4 mit H.264** (läuft auf allen Fernsehern und Browsern); HEVC/H.265 und manche MOV-Dateien
  spielen nicht überall. Videos werden beim Hochladen in Stücken gespeichert und nicht umgewandelt; Ton bleibt aus.
* Player-URLs sind ohne Login erreichbar (das muss so sein, der Display Cast kann sich nicht anmelden), deshalb
  HA nicht ungeschützt ins Internet stellen bzw. die Signage-URLs nur im lokalen Netz verwenden.
* Bei selbst gehosteten Schriftarten die Lizenz beachten (Google Fonts: OFL, unproblematisch).

## Umzug Testsystem → Echtsystem

*Einstellungen → Export / Import*: „Komplett-Export (ZIP inkl. Bilder & Schriften)“ auf dem Quellsystem, auf dem
Zielsystem importieren (ersetzt alles). Bei großen Bildbeständen sprengt das ZIP das Upload-Limit von HA; dann
„Nur Konfiguration (ZIP)“ importieren und den Ordner `/config/restaurant_signage/` per Samba/SSH 1:1 kopieren.
Danach Basis-URL, Power-Entitäten/Skripte und Kameras auf dem Zielsystem prüfen.

## Fernverwaltung (WebSocket-API, z. B. für ha-mcp / KI-Assistenten)

Ab Version 1.1 gibt es admin-only WebSocket-Befehle (`restaurant_signage/…`), mit ha-mcp aufrufbar über
`ha_set_integration(entry_id=…, ws_command="restaurant_signage/help")`:

| Befehl | Zweck |
|---|---|
| `help` | Übersicht aller Befehle |
| `data` / `upsert` / `delete` / `settings` | Daten lesen und ändern (Produkte, Kategorien, Präsentationen, Events …) |
| `files` | Dateien in `www/`, `media/`, `share/` auflisten (`/local/…` wird als `www/…` verstanden) |
| `import` | Bilder aus diesen Ordnern in die Medienbibliothek übernehmen (WebP-Optimierung) und optional Produkten zuordnen |
| `assign` | Fotos Produkten zuordnen |
| `pdf` | Text einer PDF-Speisekarte auslesen, eingebettete Fotos optional importieren (installiert `pypdf` beim ersten Aufruf) |
| `preview` | Kontaktbogen mit nummerierten Bildern auf `camera.restaurant_signage_vorschau` legen |
| `action` | Player neu laden, Zeitplan anwenden, Laufschrift, TVs schalten |

Andere Pfade als `www/`, `media/` und `share/` werden abgelehnt.

### Großer Export / Umzug auf ein anderes System

**Exportieren:** *Einstellungen → Komplett-Export als Datei nach /share* (oder Aktion `restaurant_signage.export_backup`)
schreibt das ZIP direkt auf die Festplatte – ohne Größenlimit, auch bei vielen Fotos. Die Datei
(`/share/signage-export-<Datum>.zip`) per Samba abholen. Originalfotos sind optional (sehr groß, nur nötig, um
Zuschnitte später neu zu bearbeiten).

```yaml
action: restaurant_signage.export_backup
data:
  originals: false   # optional, Standard: true
  path: /share/signage-export.zip   # optional
```

**Importieren:** Der Browser-Upload ist von HA begrenzt (413 „Content too large“). Das Export-ZIP per Samba nach
`/share/` (oder `/media/`) legen und in *Entwicklerwerkzeuge → Aktionen* aufrufen:

```yaml
action: restaurant_signage.import_backup
data:
  path: /share/signage-export.zip
```

Ersetzt die gesamte Konfiguration, Bilder werden Datei für Datei entpackt (kein Upload, wenig Arbeitsspeicher).

### Verbindung zu den Fernsehern (Rückkanal) und Synchronisation

Jeder Player hält eine **WebSocket-Verbindung** zu Home Assistant (`/api/restaurant_signage/play/<token>/ws`).
Darüber kommt alles sofort an:

* **Neu laden** lädt die Seite wirklich neu – auch bei Pause, während eines Videos oder wenn der Player hängt.
  „Hart neu laden“ verwirft zusätzlich die zwischengespeicherte Playlist. Per Fernseher, Gruppe oder alle
  (Übersicht → ⋮, Handy, Dienst `reload_players`).
* **Änderungen** (Preise, ausverkauft, Präsentation, Laufschrift) erscheinen sofort statt nach bis zu 20 s plus
  Restzeit der Folie; die gerade gezeigte Produktfolie wird mit den neuen Daten neu gezeichnet.
* **Identifizieren** zeigt den Namen des Fernsehers groß an (Gruppe, Auflösung, Rolle bei Synchronisation).
* **Fernbedienung am PC:** In der Übersicht und unter „Fernseher“ hat jeder Fernseher einen Fernbedienungs-Knopf:
  Live-Bild wie am Handy (links klicken = Folie zurück, rechts = weiter, Mitte = Infos), dazu Pause/Fortsetzen,
  Neu laden, Identifizieren, Ein/Aus. Ersetzt die frühere Vorschau.
* **Ohne Verbindung:** Ist ein Fernseher gerade nicht direkt verbunden (Seite hängt), drückt „Neu laden“ den
  Knopf „Reload Web Page“ der UniFi-Connect-Integration. Er wird automatisch am selben Gerät wie die
  Ein/Aus-Entität gefunden oder im Fernseher unter „Neu-laden-Button des Geräts“ gewählt.
* **Vorschau = Spiegel:** Das Live-Bild der Fernbedienung (und „Im Browser öffnen“) zeigt genau das,
  was der Fernseher gerade zeigt, und wechselt im selben Moment (auch mitten in einem Video an derselben Stelle).
  Solange jemand zuschaut, kündigt der Fernseher seine Folien 1,2 s vorher an; die Vorschau zählt nicht als Player.
* **Online-Status** in Echtzeit; in der Übersicht zeigt der Tooltip des Punkts, ob ein Fernseher direkt
  verbunden ist oder nur abfragt.
* Fällt die Verbindung aus, laufen die bisherigen Abfragen weiter (Status alle 20 s, Fernbedienung per Long-Poll);
  der Player verbindet sich selbst wieder.

**Synchron:** In den Gruppeneinstellungen „Fernseher dieser Gruppe synchron“ – alle Fernseher der Gruppe wechseln
gleichzeitig auf dieselbe Folie (mit demselben Layout, wo vorhanden). Ein Fernseher führt und kündigt jede Folie
1,2 s vorher mit einer gemeinsamen Startzeit an; jeder Player gleicht seine Uhr mit Home Assistant ab, die
Wechsel liegen so auf wenige Millisekunden genau beieinander. Fällt der führende Fernseher aus, übernimmt der
nächste; Weiter/Zurück vom Handy wirkt auf die ganze Gruppe. Am besten zeigen alle Fernseher der Gruppe dieselbe
Präsentation (gleiche Folien werden über das Produkt bzw. Bild zugeordnet). In der Übersicht zeigt die Gruppe
„Synchron · 3/6“ (so viele Fernseher laufen gerade im Takt) bzw. „Synchron · wartet“, und bei jedem Fernseher
steht „führt“ oder „folgt“.

### Bedienung des Players per Tastatur / Fernbedienung

`→` nächste Folie, `←` vorherige Folie (mit demselben Layout), `Leertaste` / `OK` Pause. Ob die Fernbedienung des Fernsehers (HDMI-CEC) diese Tasten an den Display Cast weitergibt, hängt vom Gerät ab.
