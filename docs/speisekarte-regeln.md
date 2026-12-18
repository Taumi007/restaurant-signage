# Regeln: Speisekarte (Word-Datei) → Restaurant Signage

Gilt für das Übernehmen der Speisekarte (`Antonio_Speisekarte_…docx`) in die Produktdaten der
Signage-Integration auf dem Produktivsystem (Antonio HA). Das Testsystem (Taumihause) ist dafür
nicht zuständig.

## Ablauf

1. Text aus der .docx auslesen. Achtung: Die Karte ist mehrspaltig, im extrahierten Text stehen
   Name, Beschreibung und Preis teils getrennt oder in falscher Reihenfolge – immer im Kontext prüfen.
2. Mit den Daten in HA abgleichen (WebSocket `restaurant_signage/data`, Schreiben mit
   `restaurant_signage/upsert`, Felder werden zusammengeführt).
3. **Zuerst nur die Unterschiede zeigen** (neu, entfallen, Preis geändert, Text geändert) –
   ändern erst nach Freigabe, Abschnitt für Abschnitt.

## Preise

- **Welche Quelle gilt wann:** Die Word-Datei (`.docx`) enthält die **aktuell gültigen** Preise.
  Die PDF-Karten (Druckvorlage „Speisekarte Dez 2026“) enthalten bereits die **neuen Preise ab
  01.01.2027** – diese nie als aktuelle Preise übernehmen. Im Zweifel beim Betreiber nachfragen,
  welcher Stand gemeint ist.
- Stand 04.12.2026: Aktuelle Preise = Word-Datei. Die PDF-Preise sind für 123 Produkte als geplante
  Preisänderung „Preisanpassung 2027“ ab 01.01.2027 eingetragen (offen: Aperol/Hugo, siehe unten).
- **Künftige Preisänderungen** kommen nicht als direkte Änderung, sondern als **geplante Preisänderung
  mit Gültigkeitsdatum** (Eintrag in `price_history` mit `valid_from` in der Zukunft und Bezeichnung,
  z. B. „Preisanpassung 2027“). Erst eintragen, wenn die neuen Preise vorliegen und freigegeben sind.
- Preisangaben in Beschreibungen (z. B. Zweigelt-Flasche) bei Preisänderungen mit anpassen.
- **Neue Produkte** (nicht in HA vorhanden) mit dem Preis aus der Karte anlegen und **aktiv** setzen.
- **Kleine Portion** („Kleine Portion minus € 1,00“): `price2` = Preis − 1,00, `price2_label` =
  „kleine Portion“. Gilt für alle Pizzen sowie Spaghetti, Linguini, Penne, Pasta al Forno,
  Tagliatelle, Tortellini, Gnocchi, Risotto. **Nicht** für die Familienpizzen und Produkte ohne Preis.
  Bei jeder Preisänderung `price2` mit neu berechnen.
- „ab“-Preise (z. B. Grappa „ab 4,00“): nicht gesondert abbilden, Preis als normalen Preis,
  Beschreibung „Verschiedene Sorten (Preis ab)“. (Inhalt der Karte noch ungeklärt.)

## Produkte & Größen

- Zwei Größen eines Produkts → `price`/`price_label` und `price2`/`price2_label`
  (z. B. Bier 0,3 l / 0,5 l, offene Weine 1/8 l / 1/4 l).
- Eine eigene Zeile in der Karte mit eigener Größe/Variante → **eigenes Produkt**:
  - „Bier Pfiff“ (0,2 l) ist ein eigenes Produkt mit nur einer Größe.
  - „Holundersirup mit Wasser“ und „Holundersirup mit Soda“ sind zwei Produkte.
  - Alkoholfrei: oben in der Karte stehen Flaschen und Dosen (Cola Zero und Cola light gibt es nur
    als Glasflasche). „Durstlöscher gespritzt“ sind offene Getränke von der Schankanlage (Apfel-,
    Orangen-, Mango-, Johannisbeersaft, Cola, Spezi, Sprite), gespritzt mit Mineral- oder Leitungswasser.
    Eistee wird nicht gespritzt. Diese Produkte pflegt der Betreiber selbst – nur kontrollieren.
- Größe „0,3 l“ in der Karte ist bei Getränken als **„0,33 l“** einzutragen.
  - „Knoblauchbrot (3 Stk)“ ist ein eigenes Produkt; die Empfehlungstexte
    („Zu den Vorspeisen/Suppen/Salaten empfehlen wir …“) werden nicht übernommen.
- Schnäpse, Liköre, Whisky, Cognac und Longdrinks: `price_label` „2 cl“ (Longdrinks festgelegt
  vom Betreiber am 05.12.2026).
- Familienpizzen bleiben als eigene Produkte erhalten.
- **Menünummern** der Karte ignorieren (die neue Kassa verwendet sie nicht mehr).

## Texte

- **Beschreibung** (`description`): kurz, für Listen. Gewicht („ca. 300 g“) und Saucenwahl bleiben
  in der Beschreibung.
- **Flaschenweine**: Name mit Klassifikation (D.O.C., IGT …).
  - `origin` (Herkunft / Produzent) = Produzentenzeile der Karte, z. B. „Cantina Zeni, Gardaland, Veneto“
    (Region mit „–“ abgesetzt, z. B. „Marchesi Antinori, Firenze – Toscana“).
  - `long_description` (Langtext) = vollständiger Beschreibungstext der Karte, Satzanfang groß,
    mit Punkt am Ende; offensichtliche Tippfehler korrigieren.
  - `description` = kurzer Auszug daraus, **ohne** Produzent.
- Weinart (rot/weiß/rosé) und offen/Flasche bleiben wie bisher (Kategorie bzw. Beschreibung),
  keine eigenen Tags.
- Allgemeine Hinweise der Karte (Abholung, Allergen-Hinweis, „Preise inkl. Steuern“, Website)
  werden nicht übernommen.

## Englisch (zweite Sprache)

Quelle: englische Karte (`Antonio_Speisekarte_EN_…`). Felder mit Endung `_en`; leer = deutscher Text.

- **Immer übersetzen:** Name (`name_en`, auch wenn gleich – dann gilt es als geprüft), Beschreibung,
  Langtext, Kategoriename. Italienische Gerichtsnamen bleiben gleich, deutsche werden übersetzt
  (z. B. „Marinierte Miesmuscheln“ → „Marinated mussels“, „Marille“ → „Apricot“).
- **Nur wenn abweichend:** Herkunft (z. B. „Friaul“ → „Friuli“), Einheiten („kleine Portion“ →
  „small portion“; Liter- und cl-Angaben bleiben), Kategorie-Untertitel („ca. 300 g“ → „approx. 300 g“,
  „Antipaste“ bleibt).
- **Nicht übersetzt:** Preise, Allergen-Codes, Tags, Badges.
- Tippfehler der englischen Karte korrigieren („Potatosalad“, „Mixed Salat“, doppelte Herkunftszeile
  beim Bardolino).

## Tags

- Speisen: `vegetarisch`, `vegan`, `scharf`, `Rind`, `Schwein`, `Geflügel`, `Fisch`, `Meeresfrüchte`
  (mehrere möglich, z. B. Grillteller „Rind, Geflügel, Schwein“). `scharf` aus der Karte übernehmen.
  - `Schwein` auch für Schinken, Salami, Speck, Parmaschinken (Stand 12.12.2026).
  - `Fisch` (Lachs, Thunfisch, Sardellen, Forelle) und `Meeresfrüchte` (Scampi, Crevetten, Muscheln,
    Meeresfrüchte-Mix) getrennt; früher gemeinsamer Tag „Fisch & Meeresfrüchte“ (entfallen).
  - Antipasto Misto (laut Foto: Roh- und Kochschinken, Salami, Räucherlachs, Crevetten-Cocktail, Käse,
    Gemüse): Schwein, Fisch, Meeresfrüchte.
- **vegetarisch** = kein Fleisch und kein Fisch; Milch, Käse und Eier sind erlaubt.
  **vegan** = keinerlei tierische Produkte (auch kein Käse, Ei, Butter, Rahm).
- Farbe, Icon und englischer Name der Tags stehen in den Einstellungen (`tag_styles`).
- Getränke: `alkoholfrei` für alle alkoholfreien Getränke inkl. Kaffee/Tee, alkoholfreies Bier,
  Säfte, Sirupe, Softdrinks.
- vegetarisch/vegan nur setzen, wenn eindeutig; Zweifelsfälle mit der Küche klären
  (offen: Minestrone und Kartoffelsalat – Brühe?, Bratkartoffeln – Speck?; vegan: Arrabbiata, Aglio Olio,
  Linguine al Pomodoro, Spaghetti alla Napoletana, Bruschetta, Insalata Verde, Pommes, Reis, Gemüsereis).
  Tortellini-Füllung ist vegetarisch (Küche, 18.12.2026) → Tag nur nach Sauce/Beilage (z. B. Schinken → Schwein).
- Nudelgerichte mit Herkunftsnamen heißen „… alla Napoletana“, „… alla Toscana“, „… alla Marinara“ (nicht „Napoli“).
  Ausnahme: „Pizza Napoli“ (feststehender Pizzaname).

## Allergene

- Österreichische Kennzeichnung A–R. „keine“ / „-“ → `allergens_none = true`, `allergens` leer.
  Nicht angegeben → beides leer.
- Die Karte enthält keine Allergen-Codes. Stand 12.12.2026: für alle Produkte ein **Entwurf** nach
  üblichen Rezepturen eingetragen (z. B. Pizza A, G; Eierteigwaren C; Wein/Prosecco O; Bier A;
  Brände/Spirituosen keine). Der Koch prüft ihn – erst danach Allergene in der Druckkarte drucken.

## Offene Punkte

- Allergen-Entwurf vom Koch prüfen lassen.
- Pizza Lachs: italienischer Name? (Pizzen sollen italienische Namen haben, z. B. „Pizza al Salmone“).
- Redbitter Soda/Orange: Größe „2 cl“ passt nicht (alkoholfrei) – beim Betreiber nachfragen.
- Cantina „Pozi“ (Sicilia Rosso): Schreibweise am Etikett prüfen.
- Penne al Forno: Beschreibung sagt „Maccheroni“ – welche Nudel ist es?
- Chardonnay del Friuli: Klassifikation fehlt im Namen (IGT?).

- Zweigelt Umathum: Flasche 0,75 l steht derzeit in der Beschreibung (nicht entschieden, ob eigenes Produkt).
- Mengenangabe Longdrinks in der Karte unklar.
- Aperol Spritz / Hugo 2027: PDF nennt unter „Aperitifs“ 6,90/7,90, unter „Spritzer“ 7,10/8,10 –
  noch keine geplante Preisänderung eingetragen.
- Die englische PDF-Karte hat bei den Getränken noch die alten Preise (Speisen sind neu).
