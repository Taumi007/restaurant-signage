# Ideen / Merkliste

Offene Wünsche, die noch nicht umgesetzt sind.

## Smartphone

- „Folie weiter“ / aktuelle Folie am Handy anzeigen (braucht eine Player-Erweiterung).

## Gäste

- **Interaktive Speisekarte** für Gäste (z. B. per QR-Code am Tisch): Kategorien mit Untermenüs, Fotos, Tags,
  Allergene, Deutsch/Englisch – live aus den Produktdaten. Für später.

## Videos

- Videos **innerhalb von Layouts** (z. B. Produktvideo als Ebene) – bisher nur als ganze Folie
  (Präsentation, Kalender-Plakat); in Layouts erscheint ein Video als Standbild.

## Kalender / Events

- **Event duplizieren** direkt im Bearbeiten-Dialog: ein neues Event auf Basis des gerade geöffneten anlegen.
  (In der Kalenderansicht per Rechtsklick und in der Event-Liste gibt es „Duplizieren“ schon.)

## QR-Codes

- **QR-Code als Ebene** in Layouts (Fernseher) und als Element in Druckkarten: Link zu einer Webseite
  (Homepage, Speisekarte, Bewertungen, Reservierung, WLAN …). Ziel fest eingetragen oder als Datenfeld
  (z. B. Produkt-Link), Farbe/Hintergrund einstellbar, ohne externen Dienst erzeugt.

## Produkte

- **Saison-Produkte** mit **mehreren Datumsbereichen** (z. B. Spargelwochen jedes Jahr zu anderer Zeit, Martinigansl,
  Glühwein): außerhalb der Bereiche automatisch inaktiv – auf Fernsehern und in Druckkarten.
- **Produkte nicht drucken** (temporäre Produkte): Einstellung am Produkt „Erscheint auf: Fernseher und Druck /
  nur Fernseher / nur Druck“ – Druckkarten lassen „nur Fernseher“ automatisch weg, ohne Abwählen in jedem Block.

## Druckkarten

- **Zwei Druck-Buttons** im Druckkarten-Editor:
  - **„Drucken / PDF“** wie bisher: öffnet den Druckdialog des Browsers.
  - **„Direkt-Druck“**: schickt die Karte ohne Dialog an den Netzwerkdrucker (per IPP von Home Assistant aus).
    - Druckeinstellungen (Drucker, Papierformat, Duplex, Farbe, Fach …) global festgelegt, pro Dokument überschreibbar.
    - Muss in den Dokumenteneinstellungen **freigeschaltet** werden – z. B. der A0-Schaukasten bleibt ohne Direkt-Druck.
    - Beim Drücken nur eine Abfrage: **Anzahl Kopien**, mit pro Dokument voreinstellbarem Vorschlag
      (Tischaufsteller immer mit derselben Anzahl).
    - **Papier-Hinweis:** pro Dokument das Papier festlegen (z. B. „Karton 250 g, A4“, Fach). Vor dem Senden
      erscheint „Bitte … einlegen“, wenn es vom zuletzt verwendeten bzw. vom Drucker gemeldeten Papier abweicht
      (IPP meldet Format/Sorte je Fach); danach optional „Wieder Normalpapier einlegen“.
    - Drucker: HP Color LaserJet MFP M283fdn („Drucker“, Raum Theke, 10.80.10.26) – AirPrint/IPP, bis A4,
      automatischer Duplex. In HA über die HP-Integration eingebunden (Status, Toner) – Status vor dem Senden
      prüfen (aus, Papierstau, Papier leer) und als Meldung anzeigen.
    - Braucht eine PDF ohne Browser-Dialog: die App rendert die Seiten selbst (als Bild in Druckauflösung je Seite).
  - Das Datum „zuletzt gedruckt“ wird erst beim Direkt-Druck gesetzt (Grundlage für „Druckkarte veraltet“).
- **Sprechender Dateiname** für PDF/Druckauftrag: mindestens Druckdatum + Dokumentname,
  z. B. „2026-12-10 Speisekarte A4.pdf“.

## Fernseher

- **Geteilter Bildschirm (teilweise statische Folien):** ein Bereich zeigt dauerhaft eine statische Folie / ein
  Plakat (Info, Öffnungszeiten, Aktion), im anderen läuft die normale Präsentation durch.
  - Querformat links/rechts geteilt, Hochformat oben/unten; Aufteilung einstellbar (z. B. 1/3 – 2/3).
  - Einstellung pro Fernseher bzw. Gruppe, optional auch per Kalender-Event (z. B. nur während einer Aktion).
  - Der wechselnde Bereich hat ein eigenes Seitenverhältnis (halbes 16:9 ≈ 8:9) – die Layout-Auswahl muss dafür
    passende Layouts nehmen bzw. es braucht Layouts in diesem Format.

## Erledigt

- Datenfeld „Stand des Drucks“: `{stand}` / `{heute}` in Druckkarten-Texten (1.30.0b1).
- Smartphone-Seite „Signage Handy“ (1.30.0b2).
- Upload mit Fortschrittsanzeige (1.30.0b2).
