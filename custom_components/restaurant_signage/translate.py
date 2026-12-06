"""English suggestions for missing translations via Home Assistant's AI Task (ai_task.generate_data).

Nothing is saved here: the panel shows the suggestions, the user checks/edits them and saves.
Rules follow docs/speisekarte-regeln.md ("Englisch").
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any

from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)

# (field, label, always): always = stored even if identical (counts as checked); otherwise only if it differs
ITEM_FIELDS = [("name", "Name", True), ("description", "Beschreibung", True), ("long_description", "Langtext", True),
               ("origin", "Herkunft", False), ("price_label", "Bezeichnung Preis", False), ("price2_label", "Bezeichnung 2. Preis", False)]
CAT_FIELDS = [("name", "Name", True), ("subtitle", "Untertitel", False), ("description", "Beschreibung", True)]
MAX_FIELDS = 160
CHUNK = 40
PLAIN_UNIT = re.compile(r"^\s*(\d+([.,/]\d+)?\s*(l|cl|ml|g|kg|stk\.?)?|\d+/\d+\s*l)\s*$", re.I)

INSTRUCTIONS = """Du übersetzt Texte der Speisekarte eines italienischen Restaurants in Österreich ins Englische (für Gäste).
Regeln:
- Italienische Gerichts- und Produktnamen bleiben unverändert (z. B. "Spaghetti Carbonara", "Tiramisù", "Bardolino Classico D.O.C.").
  Deutsche Wörter werden übersetzt (z. B. "Marinierte Miesmuscheln" -> "Marinated mussels", "Marille" -> "Apricot").
- Österreichische Begriffe sinngemäß übersetzen (Paradeiser = tomatoes, Schlagobers = whipped cream, Topfen = curd cheese).
- Mengen und Einheiten: Liter- und cl-Angaben unverändert lassen; "ca. 300 g" -> "approx. 300 g"; "kleine Portion" -> "small portion".
- Herkunft: Ortsnamen nur ändern, wenn es eine übliche englische Form gibt (Friaul -> Friuli, Südtirol -> South Tyrol), Produzenten nie.
- Stil: kurz, natürlich, appetitlich, britisches oder amerikanisches Englisch einheitlich; Satzanfang groß; Punkt am Ende nur, wenn der deutsche Text einen hat.
- Keine Preise, Allergen-Codes oder Zusätze erfinden; nichts weglassen.
Antworte NUR mit einem JSON-Objekt, das jeden Schlüssel der Eingabe genau einmal enthält und als Wert den englischen Text hat.
Eingabe: Schlüssel -> {"text": deutscher Text, "kontext": Kategorie/Produkt zur Orientierung – der Kontext wird NICHT übersetzt und nicht ausgegeben}:
"""


def collect(data: dict[str, Any], item_ids: list[str] | None, categories: bool) -> list[dict[str, Any]]:
    """Fields with German text and no English translation."""
    out: list[dict[str, Any]] = []
    cats = {c.get("id"): c for c in data.get("categories", [])}
    for it in data.get("items", []):
        if item_ids is not None and it.get("id") not in item_ids:
            continue
        for field, label, always in ITEM_FIELDS:
            de = str(it.get(field) or "").strip()
            if not de or str(it.get(f"{field}_en") or "").strip():
                continue
            if not always and PLAIN_UNIT.match(de):
                continue
            ctx = (cats.get(it.get("category")) or {}).get("name", "")
            out.append({"coll": "items", "id": it.get("id") or "new", "field": field, "label": label, "always": always,
                        "obj": it.get("name") or "", "ctx": f"{ctx}, {it.get('name')}" if field != "name" else ctx, "de": de})
    if categories:
        used = {it.get("category") for it in data.get("items", []) if item_ids is None or it.get("id") in item_ids}
        for cat in data.get("categories", []):
            if item_ids is not None and cat.get("id") not in used:
                continue
            for field, label, always in CAT_FIELDS:
                de = str(cat.get(field) or "").strip()
                if not de or str(cat.get(f"{field}_en") or "").strip():
                    continue
                if not always and PLAIN_UNIT.match(de):
                    continue
                out.append({"coll": "categories", "id": cat["id"], "field": field, "label": "Kategorie: " + label, "always": always,
                            "obj": cat.get("name") or "", "ctx": "Kategorie der Speisekarte", "de": de})
    return out


def _parse(text: Any) -> dict[str, str]:
    if isinstance(text, dict):
        return {str(k): str(v) for k, v in text.items()}
    s = str(text or "").strip()
    s = re.sub(r"^```(json)?\s*|\s*```$", "", s)
    start, end = s.find("{"), s.rfind("}")
    if start < 0 or end < start:
        raise ValueError("Die KI hat kein JSON geliefert")
    return {str(k): str(v) for k, v in json.loads(s[start:end + 1]).items()}


def ai_entities(hass: HomeAssistant) -> list[str]:
    return sorted(hass.states.async_entity_ids("ai_task"))


async def async_suggest(hass: HomeAssistant, data: dict[str, Any], entity_id: str | None,
                        item_ids: list[str] | None, categories: bool) -> dict[str, Any]:
    """Ask the AI for English versions; returns {suggestions, remaining}."""
    if not hass.services.has_service("ai_task", "generate_data"):
        raise ValueError("Keine KI eingerichtet: In Home Assistant wird eine Integration mit „AI Task“ benötigt "
                         "(z. B. OpenAI, Google Gemini, Anthropic oder Ollama) – Einstellungen → System → Allgemein → KI-Vorschläge.")
    todo = collect(data, item_ids, categories)
    batch, remaining = todo[:MAX_FIELDS], max(0, len(todo) - MAX_FIELDS)
    suggestions: list[dict[str, Any]] = []
    for start in range(0, len(batch), CHUNK):
        part = batch[start:start + CHUNK]
        src = {f"k{start + n}": {"text": e["de"], "kontext": e["ctx"]} for n, e in enumerate(part)}
        payload: dict[str, Any] = {"task_name": "Restaurant Signage: Übersetzung",
                                   "instructions": INSTRUCTIONS + json.dumps(src, ensure_ascii=False, indent=0)}
        if entity_id:
            payload["entity_id"] = entity_id
        resp = await hass.services.async_call("ai_task", "generate_data", payload, blocking=True, return_response=True)
        result = _parse((resp or {}).get("data"))
        for n, e in enumerate(part):
            en = str(result.get(f"k{start + n}") or "").strip()
            if not en or (not e["always"] and en == e["de"]):
                continue
            suggestions.append({**e, "en": en})
    return {"suggestions": suggestions, "remaining": remaining, "checked": len(batch)}
