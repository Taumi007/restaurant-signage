# Ideen / Merkliste

Offene Wünsche, die noch nicht umgesetzt sind.

## Gäste

- **Interaktive Speisekarte** für Gäste (z. B. per QR-Code am Tisch): Kategorien mit Untermenüs, Fotos, Tags,
  Allergene, Deutsch/Englisch – live aus den Produktdaten. Für später.

## Druckkarten

- Datum „zuletzt gedruckt“ als Grundlage für eine Anzeige **„Druckkarte veraltet“** (Preise/Produkte seit dem
  letzten Direkt-Druck geändert).

## Fernseher

- **Instagram-Werbung:** hin und wieder eine Folie mit einem der letzten Posts des Restaurant-Accounts und einem
  QR-Code zum Profil. Posts über die offizielle Instagram Graph API (Business-/Creator-Konto mit Facebook-Seite,
  Zugangsschlüssel, den die Integration selbst verlängert) – Scraping ist unzuverlässig und verstößt gegen die
  Nutzungsbedingungen. Rückfallebene: Post-Bild selbst wählen, Folie mit QR-Code baut die App.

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
- Handy: Live-Bild des Fernsehers, Folie zurück/weiter per Tippen, Infos ein/aus (1.30.0b10).
- QR-Codes als Layout-Ebene und Druckkarten-Element: Link, Freitext, WLAN, eigenes Bild (1.30.0b10).
- Produkte: Saison-Zeiträume mit Jahr (duplizierbar) und „Erscheint auf“ Fernseher/Druck (1.30.0b10).
- Videos als Ebene in Layouts, Ton global und je Präsentation abschaltbar (1.30.0b10).
- Direkt-Druck per IPP (Kopienabfrage, Papiersorte/Fach/Farbe/Duplex global und je Dokument, Papier-Hinweis,
  Druckerstatus) und sprechender Dateiname „Datum Dokumentname“ (1.30.0b11).
- Event duplizieren direkt im Bearbeiten-Dialog (1.30.0b12).
- Rückkanal zu den Fernsehern (WebSocket): echtes Neuladen (auch hart), Änderungen sofort, Identifizieren,
  Online-Status in Echtzeit, Dienst `player_command` (1.30.0b12).
- Synchrone Fernseher je Gruppe (gemeinsamer Takt, führender Fernseher, Uhrabgleich) (1.30.0b12).
- Vorschau eines Fernsehers läuft synchron mit ihm; Player-URL kopieren funktioniert auch über http und auf iOS (1.30.0b13).
- Fernbedienung am PC je Fernseher (ersetzt Vorschau), „Reload Web Page“ der UniFi-Connect-Integration als Rückfall,
  Sync-Anzeige je Gruppe/Fernseher, vergrößertes Produktfoto beim Darüberfahren (1.30.0b14).
- Eigene Layout-Ordner je Zweck, verschachtelt, mit Ziehen & Ablegen und Suche (1.30.0b14).
- Vorschau startet mit der angeklickten Folie; Layouts „Nicht für Kategorien“; Overlays direkt am Event wählbar (1.30.0b15).
- Präsentationen: Übersicht mit eigenen, verschachtelten Ordnern, Editor als eigene Seite (1.30.0b15).
- Eigene Event-Art „Overlay aktivieren“ – Tags und Overlays getrennt (1.30.0b16).
- Druckkarten am Handy ansehen (nur lesen, Sprache, Hell/Dunkel) aus „Signage Handy“ (1.30.0b20).
- Tischaufsteller-Karten 12 × 10 cm (gefaltet, beidseitig lesbar) im Druckeditor (1.30.0b22).
- Ordner für Dokumente in der Druckeditor-Übersicht (1.30.0b23).
- Tischaufsteller zweisprachig (DE/EN je nach Ansicht oben) und Tag-Text als Basis (1.30.0b24).
