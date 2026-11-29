"""Current presentation per display."""

from __future__ import annotations

from homeassistant.components.sensor import SensorEntity
from homeassistant.util import dt as dt_util

from . import engine
from .const import URL_MEDIA
from .entity import SignageEntity, setup_dynamic


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    setup_dynamic(hass, entry, async_add_entities, lambda s: {
        f"d_{d['id']}": (lambda did=d["id"]: CurrentPresentation(s, did)) for d in s.data["displays"]
    })


class CurrentPresentation(SignageEntity, SensorEntity):
    """Which presentation is currently playing (and why)."""

    _attr_icon = "mdi:presentation"

    def __init__(self, sig, display_id) -> None:
        super().__init__(sig, "displays", display_id, "current")
        self._attr_name = "Aktuelle Präsentation"
        self._cache = None

    def _playlist(self):
        obj = self.obj
        if obj is None:
            return None
        return engine.build_playlist(self.sig.data, obj, dt_util.now(), URL_MEDIA,
                                     power_on=self.sig.group_power(obj.get("group_id")))

    @property
    def native_value(self):
        pl = self._playlist()
        if pl is None:
            return None
        self._cache = pl
        return pl["presentation"].get("name") or "–"

    @property
    def extra_state_attributes(self):
        pl = self._cache or self._playlist()
        if not pl:
            return {}
        return {"quelle": pl["presentation"].get("source"), "folien": len(pl["slides"]),
                "events": [e["title"] for e in pl["events"]], "schwarz": pl["blank"]}
