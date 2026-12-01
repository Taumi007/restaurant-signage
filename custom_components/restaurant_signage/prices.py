"""Price versions of menu items (pure Python, no Home Assistant imports).

Every item may carry ``price_history``: a list of entries

    {"valid_from": "YYYY-MM-DD", "price": 12.9, "price2": None, "label": "Preisanpassung 2027"}

The entry with the latest ``valid_from`` that has been reached is the current price (valid from
00:00 of that day); later entries are planned and become active automatically. ``item["price"]`` and
``item["price2"]`` always mirror the current entry, so older versions, CSV export and services keep
working.
"""

from __future__ import annotations

from datetime import date
from typing import Any


def _num(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(str(value).replace(",", "."))
    except ValueError:
        return None


def history(item: dict[str, Any]) -> list[dict[str, Any]]:
    """Valid history entries sorted by date."""
    out = []
    for entry in item.get("price_history") or []:
        try:
            date.fromisoformat(str(entry.get("valid_from")))
        except ValueError:
            continue
        out.append(entry)
    return sorted(out, key=lambda e: str(e["valid_from"]))


def effective_entry(item: dict[str, Any], day: date) -> dict[str, Any] | None:
    """History entry valid on ``day`` (None if the item has no history before that day)."""
    current = None
    for entry in history(item):
        if str(entry["valid_from"]) <= day.isoformat():
            current = entry
    return current


def effective_prices(item: dict[str, Any], day: date) -> tuple[Any, Any]:
    """(price, price2) valid on ``day``; falls back to the item fields."""
    entry = effective_entry(item, day)
    if entry is None:
        return item.get("price"), item.get("price2")
    return entry.get("price"), entry.get("price2")


def planned(item: dict[str, Any], day: date) -> list[dict[str, Any]]:
    """Entries that become valid after ``day``."""
    return [e for e in history(item) if str(e["valid_from"]) > day.isoformat()]


def ensure_history(item: dict[str, Any], day: date) -> bool:
    """Give items of older versions a start entry ('Erstanlage'). Returns True if changed."""
    if item.get("price_history"):
        return False
    if item.get("price") in (None, "") and item.get("price2") in (None, ""):
        item["price_history"] = []
        return False
    item["price_history"] = [{
        "valid_from": day.isoformat(), "price": _num(item.get("price")), "price2": _num(item.get("price2")),
        "label": "Erstanlage",
    }]
    return True


def record_direct_change(item: dict[str, Any], day: date, label: str = "Direkte Änderung") -> None:
    """A price was changed directly (editor, inline, service, CSV): add/replace the entry of today."""
    entries = [e for e in history(item) if str(e["valid_from"]) != day.isoformat()]
    entries.append({"valid_from": day.isoformat(), "price": _num(item.get("price")), "price2": _num(item.get("price2")), "label": label})
    item["price_history"] = sorted(entries, key=lambda e: str(e["valid_from"]))


def sync(item: dict[str, Any], day: date) -> bool:
    """Mirror the price valid on ``day`` into item.price / item.price2. Returns True if changed."""
    entry = effective_entry(item, day)
    if entry is None:
        return False
    changed = False
    for key in ("price", "price2"):
        if _num(item.get(key)) != _num(entry.get(key)):
            item[key] = entry.get(key)
            changed = True
    return changed
