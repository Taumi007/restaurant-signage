# Übergabe – Stand 15.12.2026

Arbeitsstand für eine neue Claude-Session. Ergänzt [CLAUDE.md](../CLAUDE.md),
[speisekarte-regeln.md](speisekarte-regeln.md) und [ideen.md](ideen.md) – diese zuerst lesen.

## Stand

- Installiert auf dem Produktivsystem (Antonio HA): **1.30.0b51** (Vorabversion).
- Arbeits-Branch: `wip/print-editor` (= Stand von `main`, alles released). Neue Arbeit dort weiterführen.
- Push auf `main` = Release (GitHub Action baut das Release). Nur nach ausdrücklicher Freigabe.

## Systeme

- **Antonio HA** = Produktivsystem des Restaurants. Zugriff über den MCP-Connector „Antonio HA“
  (Werkzeuge `ha_set_integration`, `ha_manage_hacs`, `ha_restart`, `ha_get_integration`, `ha_get_logs`).
  Adresse und Config-Entry-ID gibt der Betreiber der Session direkt (nicht im Repo).
- Taumihause HA = Testsystem, für die Speisekarte nicht zuständig. Test_HA war zuletzt nicht erreichbar.
- Neustarts von Antonio HA immer vorher ankündigen.

## Daten lesen und schreiben (WebSocket über `ha_set_integration` mit `ws_command`)

- `restaurant_signage/data` mit `{"collections": [...], "compact": false}` – große Antworten landen in einer
  Datei, dann mit Python/jq auswerten.
- `restaurant_signage/upsert` mit `{"collection": "...", "items": [{id, …}]}` – Felder werden auf oberster
  Ebene zusammengeführt (verschachtelte Objekte/Arrays wie `applies_to`, `layers`, `blocks` immer komplett senden).
- `restaurant_signage/settings` mit `{"settings": {...}}` – führt oberste Schlüssel zusammen
  (z. B. `tag_styles` immer vollständig senden).
- Sammlungen u. a.: items, categories, layouts, presentations, events, media, print_docs, groups, displays.

## Release-Ablauf (nach Freigabe)

1. `VERSION` in `custom_components/restaurant_signage/const.py` und `manifest.json` erhöhen (z. B. b18 → b19).
2. Commit „Version 1.30.0bX“, dann prüfen, dass `origin/main` Vorfahre ist, und `HEAD:main` sowie
   `HEAD:wip/print-editor` pushen.
3. Warten, bis das Release `v1.30.0bX` auf GitHub existiert (`gh api repos/Taumi007/restaurant-signage/releases/tags/v…`).
4. Auf Antonio: `ha_manage_hacs` `update_information`, dann `download` (repository_id
   `Taumi007/restaurant-signage`, version `v1.30.0bX`).
5. Neustart ankündigen, `ha_restart(confirm=True)`, ca. 2 Minuten warten.
6. Prüfen: `ha_get_integration(entry_id)` → `state: loaded`; `ha_get_logs(source="system", search="restaurant_signage")` leer.

## Architektur-Notizen

- Frontend: `frontend/panel.js` (Grundgerüst: Daten, Speichern, Navigation, Suche) mit den Bereichen in
  `panel-*.js` (overview, items, media, folders, layouts, presentations, calendar, displays, settings; Klassen
  `…Part`, per `mixin()` als Methoden von `SignagePanel` eingehängt, `this` = Panel) und `panel-shared.js`
  (Konstanten, Allergene, Datum/Preis-Helfer). Neue Panel-Methode: in die passende `panel-*.js`; doppelte
  Namen bricht `mixin()` beim Laden ab.
- Druckeditor: `print-editor.js` (Editor-Zustand, Seitenleiste, Ereignisse), `print-ui.js` (CSS, Symbole, Markup),
  `print-model.js` (Daten/Texte/Datenfelder, Textstile, Formate, Vorlagen, Speichern), `print-blocks.js` (Blöcke als
  HTML, Seitenaufbau), `print-tools.js` (Seitenleisten-, Farb-, Druck-, Ordner-Helfer); Abhängigkeiten nur in
  dieser Richtung (model ← blocks ← tools ← editor). Gemeinsame Objekte (`DATA`, `DOCS`, `S`) liegen in
  `print-model.js`; Variablen, die neu zugewiesen werden (`SET`, `byId`, `FONTS` …), bleiben im Editor.
- Weitere: `ui.js` (Helfer, Icons `I.*`, CSS, `lsGet`/`lsSet`/`fmtDate`), `layout-editor.js`, `render.js`,
  `player.js`, `mobile.js`, `tags.js`. Dateien liegen flach in `frontend/` (live.py prüft nur diese Ebene).
  Keine Emojis, SVG-Icons verwenden.
- `live.py` liefert das Frontend „live“ (ohne Neustart) aus; Unterordner wie `vendor/` sind seit b17 erlaubt.
- `engine.py`: `build_playlist`, `layout_candidates` (Layout-Auswahl: Foto, Hoch/Quer – seit b18 strikt,
  Kategorien, „Nicht für Kategorien“, Tags/Themen), `display_events` (Ausblenden anderer Events),
  `active_overlays`.
- Eigene Ordner (b14/b15) für Layouts und Präsentationen: `obj.folder = "A/B/C"`, leere Ordner in
  `settings.layout_folders[purpose]` bzw. `settings.presentation_folders[""]`.
- Events: Arten theme, overlay (b16), poster, promo_items, promo_cat, highlight, override.
  „Während dieses Events ausblenden“: `hide = "inserts" | "selected"`, `hide_ids` (Events) und seit b17
  `hide_slides` (`"layout:<id>"` / `"media:<id>"`).

## Testen

- Backend: Engine mit gestubbten `homeassistant`-Modulen in Python laden und `build_playlist` /
  `layout_candidates` mit echten (lokal gespeicherten) Daten aufrufen.
- Frontend: Playwright (vorinstalliert) mit einer Mock-Seite, die `panel.js` lädt und `hass`
  (`callWS`, `fetchWithAuth`) mit Daten aus einer JSON-Datei nachbildet; Konsolenfehler sammeln.
- Echte Restaurant-Daten nicht ins Repo committen. Frutiger-Schriften nie committen.

## Zuletzt erledigt (b14–b18, Daten)

- b14: Fernbedienungs-Dialog, Reload-Button-Erkennung, eigene Layout-Ordner.
- b15: Vorschau startet bei angeklickter Folie, „Nicht für Kategorien“, Overlays direkt im Event,
  Präsentationen mit Ordnern und eigener Editor-Seite.
- b16: Event-Art „Overlay aktivieren“.
- b17: einzelne Folien während eines Events ausblenden; Druckkarten-Editor lud nicht (404 auf `vendor/`).
- b18: Fotoformat Hoch/Quer strikt.
- b19: Druckeditor – gelöschte Dokumentfelder werden beim Speichern als `null` gesendet (der Server führt nur
  mitgeschickte Felder zusammen; z. B. Tag-Position „Direkt nach dem Namen“ sprang beim Öffnen auf „Rechtsbündig“ zurück).
- b20: Leseansicht der Druckkarten für „Signage Handy“ (Karte → „Druckkarten ansehen“): `print-editor.js` mit
  `/restaurant-signage-print?view=<id>` – nur ansehen, Dokument wählen, Deutsch/Englisch, Hell/Dunkel, Zoom; speichert nichts.
- b21: Signage Handy scrollt am iPhone nur innen (Schalter-Kästchen ohne Bezugsrahmen vergrößerten die Seite;
  Panelhöhe aus dem sichtbaren Bereich, HA polstert das Panel selbst um Notch/Home-Indikator).
- b22: Druckeditor-Block „Tischaufsteller-Karte“ (`t: "tent"`, Felder `ttag`, `text`, `sub`, `tfs`, `sfs`, `tcol`, `tagcol`,
  `icon`, `cw`, `ch`, `nocut`) und Format `tent` (2 Karten 12 × 10 cm je A4, obere Hälfte auf dem Kopf).
- b23: Druckeditor-Übersicht mit Ordnern (Baum links, Kacheln, Brotkrumen, Ziehen/Ablegen, Verschieben-Dialog,
  Umbenennen/Löschen – Dokumente wandern beim Löschen eine Ebene hoch). Dokument: `folder: "A/B"`;
  leere Ordner in `pd__settings.folders`. Neue Dokumente landen im offenen Ordner.
- b24: Tischaufsteller übernehmen den Tag-Namen (früherer Platzhalter „Text“ zählt als leer, Tag-Wechsel räumt
  alten Tag-Text weg); Option `bi` = zweisprachig (oben Ansichtssprache, darunter die andere, Größe `sfs`, Standard 24 pt).
- b25: Gäste-Speisekarte (`guest.py`, `frontend/guest.html`, Einstellungen →
  Gäste-Speisekarte, Anleitung `docs/gaeste-speisekarte.md`, PHP-Proxy-Vorlage `docs/gaeste-speisekarte-proxy/`);
  mit Aktionspreisen wie auf den Fernsehern, Logo und „Heute geöffnet“; Druckkarten am Handy und in der Leseansicht
  nach Ordnern gruppiert; Ablegen im Ordnerraster des Druckeditors nur noch einmal verbunden.
- b26: Aufräumen, Runde 1: unbenutzte Variablen/Importe entfernt (ruff, eslint sauber), `lsGet`/`lsSet`/`fmtDate`
  zentral in `ui.js`; gespeicherter Panel-Tab stürzt bei gesperrtem localStorage nicht mehr ab.
- b27: Aufräumen, Runde 2: `panel.js` und `print-editor.js` in Module aufgeteilt (siehe Struktur oben), toter Code
  entfernt, Adressen zentral in `urls.js`; Druckdokumente ohne Textstile stürzen nicht mehr ab.
- b51: RemoteLink-Modus `remotelink_mode` (Standard `switch`): Player wechselt bei einer Übertragung per location.replace auf `/signage/<token>?cast=1` (`frontend/cast.js`, nur Socket + iframe) und danach zurück; `overlay` wie bisher über der angehaltenen Signage. iframe-Steuerung/Watchdog gemeinsam in `frontend/cast-frame.js`; Socket-Nachricht `cast` trägt `mode`.
- b50: RemoteLink: unter dem PC-Bild halten Effekte, Partikel und Kamera-Streams an (danach nächste Folie). Ton optional auf Sonos: GET displays liefert `speakers` (id = Entity, ip = Gruppenkoordinator), POST cast nimmt `audio` {speaker, url, format} an; `sonos.snapshot`/`restore` mit Gruppe, Stream als `x-rincon-mp3radio://`, Besitz je Gruppe (`speaker_owner`, Schlüssel = Koordinator-IP).
- b49: RemoteLink (`remotelink.py`): PC-Bildschirm als Vollbild-iframe auf einem Fernseher. Kopplungsschlüssel (SHA-256, Header `X-RemoteLink-Key`) nur für `GET /api/restaurant_signage/remotelink/displays`, `POST …/cast`, `POST …/stop`; URL nur `http://<private IPv4>:<Port>/cast/…`, nie geloggt. Casts nur im Speicher (Socket `cast`, auch nach `hello`; Spiegel bekommen nur den Titel), Player meldet `cast_end`; Watchdog 20 s / 60 s, Höchstdauer `remotelink_max_hours`. Dienste `cast_pc`, `stop_cast`; Reiter „RemoteLink“ in den Einstellungen.
- b48: Layout-Editor: Live-Vorschau der Animationen (`frontend/anim-preview.js`, schwebendes Fenster im Shadow-Root): ganze Folie oder nur gewähltes Element, in Schleife mit dem aktuellen Stand. Player und Vorschau teilen `frontend/slide-anim.js` (`layerBoxes`, `runTransition`, `playElements`).
- b47: 3D-Übergänge mit gemeinsamem Fluchtpunkt (`perspective` auf `#stage` statt `perspective()` je Folie); Würfel dreht um seine Mitte (`transform-origin` mit `--half` = halbe Displaybreite).
- b46: Folienübergänge neu (`frontend/transitions.js`: CSS-Animationen auf zwei Folien-Containern `.sbox`, u. a. Wisch, Lichtstreif, Kreis, Vorhang, Umblättern, Uhrzeiger, Lamellen, 3D-Würfel/-Tür/-Klappe/-Wurf/-Zoomflug, Stern, Punkte, Glitch, „Zufällig“ mit `transition_pool` je Folie bzw. Präsentation). Partikel (`frontend/particles.js`, eigene Zeichenfläche `#pfx`): je Folie `particles` + `particles_delay` (ab Beginn des Übergangs), je Ebene `particles`/`particles_delay` am Rahmen des Elements. Ebenen-Animation `anim`/`anim_delay`/`anim_duration`: `renderLayout(..., {layerCtx})` zeichnet animierte Ebenen auf eigene Zeichenflächen, Ebenen darüber auf Zwischen-Flächen (`.el.seg`), damit die Reihenfolge stimmt. Präsentation `layout_folders` (Zufallslayouts nur aus diesen Ordnern, sonst normale Auswahl), Layout `only_chosen` (nur in Präsentationen, die den Ordner wählen).
- b45: Gäste-PDF als Text-PDF (Druckdialog „Als PDF speichern“, dann in den Veröffentlichen-Dialog ziehen; Bild-PDF bleibt als Ausweg) und ab Datum: Preisdatum in der Zukunft = Fassung gilt ab diesem Tag, `runtime.guest_pdf[lang]` ist eine Liste mit `valid_from`, Dateien `published/speisekarte-<lang>-<datum>.pdf`, überholte werden entfernt.
- b44: Druckeditor „Versionen“ (versions.py, ws `doc_versions`: automatisch vor Änderungen höchstens alle 30 min, letzte 40; gespeichert/veröffentlicht/vor Wiederherstellung bleiben; Ablage `restaurant_signage/versions/<doc_id>`) und „Veröffentlichen“: Dokument als PDF (150 dpi) der Gäste-Speisekarte je Sprache (`/api/restaurant_signage/publish`, Upload stückweise über `/print/cmyk/<job>`, Angaben in `runtime.guest_pdf`, Datei `restaurant_signage/published/speisekarte-<lang>.pdf`); Gäste-Seite zeigt „Speisekarte als PDF“.
- b43: Medien (Originale, optimierte Bilder, Schriften, Videos) liegen unter `/config/.cache/restaurant_signage` und sind nicht mehr im HA-Backup (Umzug beim Start). Eigene Sicherung: `backup_on_change` (einige Minuten nach jeder Änderung, Fehler alle 30 min neu), `backup_optimized` (aus = nur Originale, Schriften, Videos). Fehlende Dateien werden beim Start aus der neuesten Sicherung zurückgeholt, optimierte Bilder neu erzeugt. Markerdatei `.restaurant_signage_backup` schützt vor Schreiben in eine nicht verbundene Freigabe. Export-Zwischenspeicher von `.storage` nach `.cache`. Produktiv: `/share/SignageBackup` (Netzfreigabe auf der Antonio UNAS).
- b42: „Dauerhaft hervorheben“ zeigt kein festes Badge „Dauerhaft hervorgehoben“ mehr; Badge-Text kommt aus dem Produktfeld `featured_label` („Text der Hervorhebung“), leer = kein Badge. Kalender-Events haben Vorrang.
- b41: Sondertage-Listen (`{special_days}`, `{special_days_with_notes}`) fassen aufeinanderfolgende Tage mit gleichen Zeiten und Notiz zu einem Zeitraum zusammen („Di, 24.08. – Di, 14.09.2027“), auch über das Listenfenster hinaus; gleiche Regel in `engine.upcoming_special_days` und `frontend/specialdays.js` (Druckeditor, Panel).
- b40: Produkt-Einstellungen „Nicht auf Speisekarte“ (`no_list`: nicht in Druck-Kategorielisten, Gäste-Speisekarte, TV-Kategorie-Folien/-Listen; einzeln weiter druckbar) und „Dauerhaft hervorheben“ (`featured`: Hervorhebungs-Folie alle `FEATURED_EVERY`=4 Folien, ohne Event). Highlight-Block: eigene Inhalte `ovName`/`ovDesc`/`ovPrice`/`ovImg`, auch ohne Produkt, `noDesc`/`noPrice`, Bildausschnitt `imX`/`imY`.
- b39: Druckeditor: Dokument-Option „Falzmarken drucken“ (`foldMarks`, Klasse `.fmark`): kurze Striche oben/unten an jeder Spaltengrenze, Standard beim Format Flyer (fly3).
- b38: Neue Entities aus Öffnungszeiten + Sondertagen (`engine.opening_periods`, `engine.special_note`): `calendar.restaurant_signage_offnungszeiten` (ein Termin „Geöffnet“ pro Intervall, Sondertag-Notiz als Beschreibung, über Mitternacht ein Termin) und `binary_sensor.restaurant_signage_offnungstag` (ganztägig an, wenn der Tag ein Intervall hat; Attribute `heute`, `sondertag`; Timer schaltet exakt um Mitternacht).
- b37: Highlight-Block: Option „Ohne Verlauf vom Foto zum Hintergrund“ (`noFade`, Klasse `.hlr.nf`).
  Bei zwei CMYK-Fassungen je ein Knopf „Herunterladen“ statt zwei automatischer Downloads
  (die kamen als zweimal dieselbe Datei an). Eine Fassung wird weiter automatisch gespeichert.
- b36: CMYK-Umwandlung überträgt in 2-MB-Stücken (`/print/cmyk/{job}` POST/GET/DELETE,
  dann `/print/cmyk` mit JSON) mit Wiederholung – über Nabu Casa brach die 22-MB-PDF als Einzelanfrage ab
  („Failed to fetch“). Neu: Druckprofil (ICC) in Druckkarten → Einstellungen → Druckerei; lässt sich direkt
  aus .ai/.pdf der Designerin lesen (Coated FOGRA27). Zweite Fassung „CMYK FOGRA27“: Fotos wahrnehmungsorientiert,
  übrige Farben relativ farbmetrisch, Hausfarben/Grau wie gehabt, Profil als OutputIntent. Profil liegt in
  `<config>/restaurant_signage…/print_profile.icc` (nicht im Repo – Adobe-Profil).
- b35: Uploads (CMYK-Umwandlung, Direktdruck, Bilder, Import) werden stückweise eingelesen
  (`_read_part`, Grenze 300 MB). Neuere aiohttp-Versionen wandten die 16-MB-Grenze von HA auch auf
  `part.read()` an – große Druck-PDFs scheiterten mit HTTP 413.
- b34: Druckeditor-Übersicht: Ordner als eigene Kachelreihe, Dokumente als Liste (Standard) oder
  Kacheln, Vorschaubild der ersten Seite (beim Verlassen eines geänderten Dokuments gerastert, ws `print_thumb`,
  Datei `media/printthumbs/<id>.webp`). Editor: Name über dem Format, eingeklappte Seitenleisten bleiben schmal.
  HA-Seitenleiste: eigener Eintrag „Druckkarten“. Gäste-Speisekarte mit eigenem Logo für den Dunkelmodus (Einstellungen > Gäste-Speisekarte,
  „Logo im Dunkelmodus“; <picture> mit prefers-color-scheme). Daten (18.12.): Dunkel-Logo = negativ transparent
  mit Bludenz, doppelte schwarze Krone im Papierkorb, Zelte 18 × 5,7 cm angelegt.
  Druck-Einstellungen (Übersicht > „Einstellungen“, Modul print-settings.js, gespeichert in pd__settings):
  Papierformate ändern/ausblenden/eigene anlegen (formats, fmtHidden; PRESETS wird per applyFormats aufgebaut),
  Textstile je Format (fmtSty, im Dokument „Als Standard für dieses Format speichern“), Block-Vorlagen je Format
  (A4 = allgemein, Grundlage der anderen), Standards neuer Dokumente (newDoc), Direkt-Druck-Übersicht, CMYK der
  Palette (aus den Signage-Einstellungen hierher verschoben), Allergene (alg.on/fmt, Dokument d.alg, Block noAlg,
  Datenfelder {allergen_legend_line} / {allergen_legend}). Layouts spiegeln: layout.mirror "h"/"v"/"hv" – der
  Player spiegelt bei automatischer Layoutauswahl (Folie „auto“ aus engine.py) zufällig (render.js mirrorLayout:
  Positionen, Ausrichtung, Verläufe, Drehung, Listen-Spalten; „folgt auf Ebene“ auch vertikal). Layout-Liste:
  „Gespiegelte Kopie“, Layout-Editor: Vorschau „Ansicht: gespiegelt“.
- b33: „Als PDF speichern“ schlägt den Dokumentnamen als Dateinamen vor (Titel auch auf der
  obersten HA-Seite gesetzt, der Editor läuft im iframe). Restliche feste Farben im Code (Handy-Akzent, Abzeichen, TV-Kennung) auf #005737 / #f9b304.
  Daten (18.12.): Schaukasten A0 mit offizieller Krone (Logo-Paket), Palette nur noch Logo-Farben,
  selbstgebaute Krone im Papierkorb.
- b32: CMYK-Umwandlung kann Chromes Verläufe mit Transparenz (PDF-Funktion Typ 4, z. B. Foto -> Grün im
  Highlight-Block): werden ausgewertet und als CMYK-Stützwerte abgetastet, Palettenfarben exakt. Vorher blieben
  sie RGB, in der Druckerei entstand dadurch ein helleres Grün und eine harte Kante zur Fläche.
- b31: Medienauswahl mit Format-Filter „Vektor (SVG) | Pixel | Alle“ (Panel, Layout-Editor bei festen Dateien,
  Druckeditor); Vorauswahl Vektor, sobald SVG-Dateien vorhanden sind. Gäste-Speisekarte in Hausfarben
  (#005737 / #f9b304). Daten (17.12.): TV- und Drucklayouts auf SVG-Logos und Hausfarben umgestellt,
  alte Logo-PNGs im Papierkorb.
- b30: Farbrollen im Druckeditor auf die Logo-Farben (Grün #005737, Gold #f9b304, Text #1d1d1b), Highlight-Akzent = Hausgold.
- b29: CMYK-Umwandlung läuft mit pypdf 7 (HA installiert die neueste Version).
- b28: Druckerei-PDF: Knopf „Druckerei (CMYK)“ im Druckeditor, Umwandlung in
  `pdf_cmyk.py` (pypdf + numpy/Pillow, Endpunkt `POST /api/restaurant_signage/print/cmyk`, Bericht im Header
  `X-Signage-Report`); Palette hat optional `cmyk` ("C M Y K" in %). SVG-Upload (`media.sanitize_svg`,
  `core._async_add_svg`): Original = optimiert = bereinigte SVG, kein Vorschaubild, `vector: true`.
- Daten (12.–14.12.): Allergen-**Entwurf** für alle Produkte, Tags Schwein/Fisch/Meeresfrüchte mit Icons
  und Farben, Tippfehler/Italienisch korrigiert, Übersetzungen, Layout „Klassisch - Offene Weine (Foto links)“,
  „hausgemachtes Brot“ bei Burgern entfernt.

## Offen

- Allergen-Entwurf vom Koch prüfen lassen, erst danach in Druckkarten drucken.
- Neues Layout „Offene Weine“ in der Vorschau ansehen (Abstände nur rechnerisch gesetzt).
- Rückfragen Speisekarte: siehe „Offene Punkte“ in [speisekarte-regeln.md](speisekarte-regeln.md),
  außerdem: vegan-Kandidaten bestätigen.
- Druckkarten A4/A0 drucken nur die Tags alkoholfrei, scharf, vegetarisch – neue Tags ggf. dort aktivieren.
- Direkt-Druck am echten Drucker testen (Betreiber).
- Merkliste in [ideen.md](ideen.md): Druckkarte veraltet, geteilter Bildschirm, Instagram-Werbung,
  interaktive Speisekarte.
