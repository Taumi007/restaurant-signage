"""Persistent storage for Restaurant Signage."""

from __future__ import annotations

import copy
import secrets
import time
import uuid
from collections.abc import Callable
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import prices
from .const import COLLECTIONS, QUIET_COLLECTIONS, STORAGE_KEY, STORAGE_VERSION


def new_id() -> str:
    """Return a short random id."""
    return uuid.uuid4().hex[:10]


def new_token() -> str:
    """Return a random, URL-safe display token."""
    return secrets.token_urlsafe(9)


DEFAULT_SETTINGS: dict[str, Any] = {
    "restaurant_name": "Mein Restaurant",
    "currency": "€",
    "currency_position": "after",  # before | after
    "decimal_separator": ",",
    "decimals": 2,
    "default_presentation_id": "",
    "default_duration": 10,
    "default_transition": "fade",
    "transition_duration": 1.2,
    "poll_interval": 20,
    "base_url": "",
    "opening_hours": {
        "0": [],
        "1": [{"open": "11:00", "close": "14:30"}, {"open": "17:00", "close": "22:30"}],
        "2": [{"open": "11:00", "close": "14:30"}, {"open": "17:00", "close": "22:30"}],
        "3": [{"open": "11:00", "close": "14:30"}, {"open": "17:00", "close": "22:30"}],
        "4": [{"open": "11:00", "close": "14:30"}, {"open": "17:00", "close": "23:00"}],
        "5": [{"open": "11:00", "close": "23:00"}],
        "6": [{"open": "11:00", "close": "21:00"}],
    },
    "special_days": [],
    "special_days_lead": 7,     # tag 'Sondertage' becomes active this many days before a special day
    "special_days_window": 21,  # {special_days} lists the special days of this many days
    "opening_hours_text": "",  # optional manual text for {opening_hours} on the TVs
    "pre_run_min": 30,
    "post_run_min": 30,
    "blank_when_off": True,
    "send_url_on_power_on": False,
    "remotelink_max_hours": 4,
    "remotelink_mode": "switch",  # RemoteLink: switch = TV changes to a slim page, overlay = over the signage  # RemoteLink: a PC screen on a TV ends after this many hours (0 = never)
    "cameras": [],  # [{entity_id, name}]
    "image_max_long_edge": 3840,
    "image_quality": 82,
    "ticker_style": {"background": "#000000cc", "color": "#ffffff", "size": 64},
    "palette": [],  # [{name, color, cmyk?}] global colour favourites (cmyk: "C M Y K" in % for print)
    "tag_styles": {},  # {tag (lower case): {color, icon (mdi:…), path (svg), en}} see frontend/tags.js
    "notify_targets": [],  # [{id, name, service}] notify service or notify entity
    "notify_rules": [],  # see notify.py
    "ai_task_entity": "",  # AI Task entity for translation suggestions ("" = HA default)
    "backup_enabled": False,  # automatic backups, see backup.py
    "backup_every": 7,
    "backup_time": "03:30",
    "backup_dir": "/share/signage-backups",
    "backup_keep": 8,
    "backup_media": True,
    "backup_originals": False,
    "backup_incremental": True,  # media once in <backup_dir>/media, each ZIP only data + list
    "backup_optimized": True,  # False: optimized images (re-created from the originals) are not backed up
    "backup_on_change": False,  # back up a few minutes after every change
    "backup_notify": True,
}


def _demo_layouts() -> list[dict[str, Any]]:
    """Build a few ready-to-use layouts."""
    return [
        {
            "id": "lay_classic",
            "name": "Klassisch (Foto links)",
            "purpose": "item",
            "enabled": True,
            "weight": 1,
            "width": 3840,
            "height": 2160,
            "background": "#16120f",
            "background_media_id": "",
            "applies_to": {"types": [], "categories": []},
            "layers": [
                {"id": "l1", "type": "image", "name": "Foto", "x": 0, "y": 0, "w": 2300, "h": 2160,
                 "source": "item", "fit": "cover", "radius": 0},
                {"id": "l2", "type": "rect", "name": "Verlauf", "x": 2000, "y": 0, "w": 300, "h": 2160,
                 "fill": "#16120f00", "fill2": "#16120f", "gradient": "horizontal"},
                {"id": "l3", "type": "text", "name": "Kategorie", "x": 2450, "y": 330, "w": 1250, "h": 110,
                 "text": "{category}", "font_family": "sans-serif", "font_size": 80, "font_weight": "600",
                 "color": "#d9a441", "uppercase": True, "letter_spacing": 12, "align": "left", "valign": "top"},
                {"id": "l4", "type": "text", "name": "Name", "x": 2450, "y": 470, "w": 1250, "h": 520,
                 "text": "{name}", "font_family": "serif", "font_size": 190, "font_weight": "700",
                 "color": "#ffffff", "align": "left", "valign": "top", "line_height": 1.05,
                 "max_lines": 3, "auto_shrink": True},
                {"id": "l5", "type": "line", "name": "Linie", "x": 2450, "y": 1060, "w": 500, "h": 0,
                 "stroke": "#d9a441", "stroke_width": 10},
                {"id": "l6", "type": "text", "name": "Beschreibung", "x": 2450, "y": 1140, "w": 1250, "h": 520,
                 "text": "{description}", "font_family": "sans-serif", "font_size": 78, "font_weight": "400",
                 "color": "#e9e2d8", "align": "left", "valign": "top", "line_height": 1.3, "max_lines": 5},
                {"id": "l7", "type": "text", "name": "Preis", "x": 2450, "y": 1700, "w": 1250, "h": 250,
                 "text": "{price}", "font_family": "sans-serif", "font_size": 210, "font_weight": "800",
                 "color": "#d9a441", "align": "left", "valign": "bottom"},
                {"id": "l8", "type": "rect", "name": "Badge", "x": 120, "y": 120, "w": 900, "h": 170,
                 "fill": "#c0392b", "radius": 85, "show_if": "highlighted"},
                {"id": "l9", "type": "text", "name": "Badge-Text", "x": 120, "y": 120, "w": 900, "h": 170,
                 "text": "{highlight_label}", "font_family": "sans-serif", "font_size": 80, "font_weight": "700",
                 "color": "#ffffff", "align": "center", "valign": "middle", "uppercase": True,
                 "auto_shrink": True, "show_if": "highlighted"},
            ],
        },
        {
            "id": "lay_full",
            "name": "Vollbild mit Balken",
            "purpose": "item",
            "enabled": True,
            "weight": 1,
            "width": 3840,
            "height": 2160,
            "background": "#000000",
            "background_media_id": "",
            "applies_to": {"types": [], "categories": []},
            "layers": [
                {"id": "f1", "type": "image", "name": "Foto", "x": 0, "y": 0, "w": 3840, "h": 2160,
                 "source": "item", "fit": "cover"},
                {"id": "f2", "type": "rect", "name": "Verlauf", "x": 0, "y": 1200, "w": 3840, "h": 960,
                 "fill": "#00000000", "fill2": "#000000e6", "gradient": "vertical"},
                {"id": "f3", "type": "text", "name": "Name", "x": 180, "y": 1560, "w": 2600, "h": 260,
                 "text": "{name}", "font_family": "serif", "font_size": 200, "font_weight": "700",
                 "color": "#ffffff", "align": "left", "valign": "bottom", "auto_shrink": True, "max_lines": 1,
                 "shadow": True},
                {"id": "f4", "type": "text", "name": "Beschreibung", "x": 180, "y": 1840, "w": 2600, "h": 200,
                 "text": "{description}", "font_family": "sans-serif", "font_size": 76, "color": "#dddddd",
                 "align": "left", "valign": "top", "max_lines": 2, "line_height": 1.25},
                {"id": "f5", "type": "rect", "name": "Preis-Hintergrund", "x": 2960, "y": 1600, "w": 720, "h": 380,
                 "fill": "#d9a441", "radius": 40},
                {"id": "f6", "type": "text", "name": "Preis", "x": 2960, "y": 1600, "w": 720, "h": 380,
                 "text": "{price}", "font_family": "sans-serif", "font_size": 170, "font_weight": "800",
                 "color": "#1a1a1a", "align": "center", "valign": "middle", "auto_shrink": True, "max_lines": 1},
                {"id": "f7", "type": "text", "name": "Restaurant", "x": 180, "y": 120, "w": 2000, "h": 120,
                 "text": "{restaurant}", "font_family": "serif", "font_size": 90, "font_style": "italic",
                 "color": "#ffffff", "align": "left", "valign": "top", "shadow": True},
                {"id": "f8", "type": "text", "name": "Badge", "x": 2440, "y": 120, "w": 1240, "h": 150,
                 "text": "★ {highlight_label}", "font_family": "sans-serif", "font_size": 90, "font_weight": "700",
                 "color": "#ffd166", "align": "right", "valign": "top", "shadow": True, "uppercase": True,
                 "show_if": "highlighted"},
            ],
        },
        {
            "id": "lay_portrait",
            "name": "Hochformat",
            "purpose": "item",
            "enabled": True,
            "weight": 1,
            "width": 2160,
            "height": 3840,
            "background": "#f5efe6",
            "background_media_id": "",
            "applies_to": {"types": [], "categories": []},
            "layers": [
                {"id": "p1", "type": "image", "name": "Foto", "x": 0, "y": 0, "w": 2160, "h": 2200,
                 "source": "item", "fit": "cover"},
                {"id": "p2", "type": "text", "name": "Kategorie", "x": 160, "y": 2340, "w": 1840, "h": 110,
                 "text": "{category}", "font_family": "sans-serif", "font_size": 80, "font_weight": "600",
                 "color": "#a0522d", "uppercase": True, "letter_spacing": 10},
                {"id": "p3", "type": "text", "name": "Name", "x": 160, "y": 2470, "w": 1840, "h": 460,
                 "text": "{name}", "font_family": "serif", "font_size": 180, "font_weight": "700",
                 "color": "#2b2118", "max_lines": 2, "auto_shrink": True, "line_height": 1.05},
                {"id": "p4", "type": "text", "name": "Beschreibung", "x": 160, "y": 2960, "w": 1840, "h": 400,
                 "text": "{description}", "font_family": "sans-serif", "font_size": 76, "color": "#5a4a3c",
                 "max_lines": 4, "line_height": 1.3},
                {"id": "p5", "type": "text", "name": "Preis", "x": 160, "y": 3440, "w": 1840, "h": 260,
                 "text": "{price}", "font_family": "sans-serif", "font_size": 200, "font_weight": "800",
                 "color": "#a0522d", "align": "right", "valign": "bottom"},
            ],
        },
    ]


def _demo_data() -> dict[str, Any]:
    """Initial data so that the system shows something right away."""
    cats = [
        {"id": "cat_pizza", "name": "Pizza", "type": "food", "sort": 10},
        {"id": "cat_pasta", "name": "Pasta", "type": "food", "sort": 20},
        {"id": "cat_dessert", "name": "Dessert", "type": "food", "sort": 30},
        {"id": "cat_wein", "name": "Wein", "type": "drink", "sort": 40},
        {"id": "cat_bier", "name": "Bier", "type": "drink", "sort": 50},
    ]

    def item(i, name, desc, typ, cat, price, label="", p2=None, l2=""):
        return {
            "id": f"item_{i}", "name": name, "description": desc, "type": typ, "category": cat,
            "price": price, "price_label": label, "price2": p2, "price2_label": l2,
            "allergens": "", "tags": "", "badge": "", "image_id": "", "active": True, "sort": i,
        }

    items = [
        item(1, "Pizza Margherita", "Tomatensauce, Fior di Latte, frisches Basilikum, Olivenöl", "food", "cat_pizza", 10.9),
        item(2, "Pizza Diavola", "Tomatensauce, Mozzarella, scharfe Salami, Chili", "food", "cat_pizza", 13.5),
        item(3, "Spaghetti Carbonara", "Guanciale, Eigelb, Pecorino Romano, schwarzer Pfeffer", "food", "cat_pasta", 14.9),
        item(4, "Tiramisu della Casa", "Mascarpone, Espresso, Savoiardi, Kakao", "food", "cat_dessert", 7.5),
        item(5, "Grüner Veltliner", "Weingut Musterhof, Weinviertel DAC", "drink", "cat_wein", 4.2, "1/8 l", 7.9, "1/4 l"),
        item(6, "Zwickl naturtrüb", "Vom Fass", "drink", "cat_bier", 3.9, "0,3 l", 4.9, "0,5 l"),
    ]
    pres = {
        "id": "pres_standard",
        "name": "Standard",
        "shuffle": False,
        "default_duration": 10,
        "default_transition": "fade",
        "slides": [
            {"id": new_id(), "kind": "category", "category": c["id"], "layout_id": "", "duration": None,
             "transition": "", "enabled": True}
            for c in cats
        ],
    }
    group = {
        "id": "grp_main", "name": "Gastraum", "presentation_id": "", "power_mode": "opening_hours",
        "schedule": [{"days": [1, 2, 3, 4, 5, 6], "on": "10:30", "off": "23:00"}],
        "select_override": "auto",
    }
    display = {
        "id": "disp_1", "name": "TV 1", "token": new_token(), "group_id": "grp_main",
        "width": 3840, "height": 2160, "rotation": 0, "presentation_id": "", "select_override": "auto",
        "power_entity": "", "on_script": "", "off_script": "", "url_script": "", "notes": "",
    }
    settings = copy.deepcopy(DEFAULT_SETTINGS)
    settings["default_presentation_id"] = "pres_standard"
    return {
        "version": 1,
        "settings": settings,
        "displays": [display],
        "groups": [group],
        "items": items,
        "categories": cats,
        "layouts": _demo_layouts(),
        "presentations": [pres],
        "events": [],
        "media": [],
        "fonts": [],
        "runtime": {"power": {}},
    }


class SignageStore:
    """Holds and persists all signage configuration."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.data: dict[str, Any] = {}
        self._listeners: list[Callable[[], None]] = []

    async def async_load(self) -> None:
        """Load data from disk or create demo data."""
        data = await self._store.async_load()
        if not data:
            data = _demo_data()
        self.data = self._normalize(data)

    @staticmethod
    def _normalize(data: dict[str, Any]) -> dict[str, Any]:
        data.setdefault("version", 1)
        settings = copy.deepcopy(DEFAULT_SETTINGS)
        settings.update(data.get("settings") or {})
        data["settings"] = settings
        for coll in COLLECTIONS:
            if not isinstance(data.get(coll), list):
                data[coll] = []
        data.setdefault("runtime", {}).setdefault("power", {})
        if not isinstance(data.get("trash"), list):
            data["trash"] = []
        for disp in data["displays"]:
            disp.setdefault("token", new_token())
            disp.setdefault("select_override", "auto")
        for grp in data["groups"]:
            grp.setdefault("select_override", "auto")
        # price versions (1.17): start entry for items of older versions, mirror today's price
        today = dt_util.now().date()
        for item in data["items"]:
            prices.ensure_history(item, today)
            prices.sync(item, today)
        return data

    # ------------------------------------------------------------------ listeners
    @callback
    def add_listener(self, cb: Callable[[], None]) -> Callable[[], None]:
        """Register a change listener, returns an unsubscribe callable."""
        self._listeners.append(cb)

        def _remove() -> None:
            if cb in self._listeners:
                self._listeners.remove(cb)

        return _remove

    @callback
    def notify(self) -> None:
        """Inform all listeners about a change."""
        for cb in list(self._listeners):
            cb()

    # ------------------------------------------------------------------ persistence
    @callback
    def save(self, bump: bool = True) -> None:
        """Schedule saving and notify listeners."""
        if bump:
            self.data["version"] = int(self.data.get("version", 0)) + 1
        self._store.async_delay_save(lambda: self.data, 1)
        self.notify()

    async def async_save_now(self) -> None:
        """Save immediately (used on shutdown / import)."""
        await self._store.async_save(self.data)

    @callback
    def replace_all(self, data: dict[str, Any]) -> None:
        """Replace the complete dataset (import)."""
        version = int(self.data.get("version", 0)) + 1
        self.data = self._normalize(data)
        self.data["version"] = version
        self.save(bump=False)

    # ------------------------------------------------------------------ CRUD
    def coll(self, name: str) -> list[dict[str, Any]]:
        """Return a collection."""
        return self.data[name]

    def get(self, name: str, obj_id: str | None) -> dict[str, Any] | None:
        """Return one object or None."""
        if not obj_id:
            return None
        for obj in self.data.get(name, []):
            if obj.get("id") == obj_id:
                return obj
        return None

    @callback
    def upsert(self, name: str, obj: dict[str, Any], save: bool = True) -> dict[str, Any]:
        """Insert or update an object (merges fields)."""
        coll = self.data[name]
        obj = dict(obj)
        if not obj.get("id"):
            obj["id"] = new_id()
        existing = self.get(name, obj["id"])
        if name == "items":
            return self._upsert_item(obj, existing, save)
        if existing is not None:
            existing.update(obj)
            obj = existing
        else:
            if name == "displays":
                obj.setdefault("token", new_token())
                obj.setdefault("select_override", "auto")
            if name == "groups":
                obj.setdefault("select_override", "auto")
            coll.append(obj)
        if save:
            self.save(bump=name not in QUIET_COLLECTIONS)
        return obj

    def _upsert_item(self, payload: dict[str, Any], existing: dict[str, Any] | None, save: bool) -> dict[str, Any]:
        """Items: keep price, price2 and the price history consistent.

        - payload with price_history (price dialog, planned changes): history wins, price/price2 mirror it
        - payload with price/price2 only (editor, inline edit, service, CSV): recorded as a change from today
        """
        today = dt_util.now().date()
        if existing is None:
            item = payload
            self.data["items"].append(item)
            if item.get("price_history"):
                prices.sync(item, today)
            else:
                prices.ensure_history(item, today)
        else:
            before = (prices._num(existing.get("price")), prices._num(existing.get("price2")))
            existing.update(payload)
            item = existing
            if "price_history" in payload:
                prices.sync(item, today)
            elif ("price" in payload or "price2" in payload) and before != (prices._num(item.get("price")), prices._num(item.get("price2"))):
                if not item.get("price_history"):
                    # first change of an item from an older version: keep the old price as start entry
                    old = dict(item, price=before[0], price2=before[1])
                    prices.ensure_history(old, today)
                    item["price_history"] = old.get("price_history") or []
                prices.record_direct_change(item, today)
        if save:
            self.save()
        return item

    @callback
    def delete(self, name: str, obj_id: str, save: bool = True, trash: bool = True) -> bool:
        """Delete an object; it goes to the trash (restorable for TRASH_DAYS days, files are kept until then)."""
        coll = self.data[name]
        obj = next((o for o in coll if o.get("id") == obj_id), None)
        if obj is None:
            return False
        self.data[name] = [o for o in coll if o.get("id") != obj_id]
        if trash:
            self.data.setdefault("trash", []).append(
                {"id": new_id(), "coll": name, "obj": obj, "deleted_at": time.time()})
        if save:
            self.save(bump=name not in QUIET_COLLECTIONS)
        return True

    @callback
    def restore(self, trash_id: str) -> dict[str, Any]:
        """Put a deleted object back (an object with the same id must not exist again)."""
        entry = next((t for t in self.data.get("trash", []) if t.get("id") == trash_id), None)
        if entry is None:
            raise ValueError("Nicht mehr im Papierkorb")
        name, obj = entry["coll"], entry["obj"]
        if name not in COLLECTIONS:
            raise ValueError("Unbekannter Bereich")
        if any(o.get("id") == obj.get("id") for o in self.data[name]):
            raise ValueError("Ein Objekt mit dieser ID existiert bereits")
        self.data[name].append(obj)
        self.data["trash"] = [t for t in self.data["trash"] if t.get("id") != trash_id]
        self.save(bump=name not in QUIET_COLLECTIONS)
        return entry

    def trash_take(self, trash_ids: list[str] | None = None, older_than: float | None = None) -> list[dict[str, Any]]:
        """Remove entries from the trash for good and return them (the caller deletes their files)."""
        keep, gone = [], []
        for t in self.data.get("trash", []):
            hit = (trash_ids is None or t.get("id") in trash_ids) and (older_than is None or t.get("deleted_at", 0) < older_than)
            (gone if hit else keep).append(t)
        if gone:
            self.data["trash"] = keep
            self.save(bump=False)
        return gone
