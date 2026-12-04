# Restaurant Signage – Hinweise für Claude

- Antworten auf Deutsch. In der Oberfläche keine Emojis, sondern SVG-Icons (`I.*` in `frontend/ui.js`).
- Release: `VERSION` in `custom_components/restaurant_signage/const.py` und `manifest.json` erhöhen,
  committen, auf `main` pushen – eine GitHub Action erstellt das Release (Versionen mit `b`/`rc`
  werden Vorabversionen). Push auf `main` = Release, daher nur nach Freigabe; sonst auf einen WIP-Branch.
- Speisekarte in die Produktdaten übernehmen: Regeln in [docs/speisekarte-regeln.md](docs/speisekarte-regeln.md).
