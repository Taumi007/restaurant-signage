"""Online state of players and opening state."""

from __future__ import annotations

from datetime import timedelta

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.core import callback
from homeassistant.helpers.event import async_track_point_in_time
from homeassistant.util import dt as dt_util

from . import engine
from .entity import SignageEntity, setup_dynamic


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    sig = entry.runtime_data
    async_add_entities([OpenSensor(sig), OpeningDaySensor(sig)])

    setup_dynamic(hass, entry, async_add_entities, lambda s: {
        f"d_{d['id']}": (lambda did=d["id"]: PlayerOnline(s, did)) for d in s.data["displays"]
    })


class PlayerOnline(SignageEntity, BinarySensorEntity):
    """Player has polled recently."""

    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY

    def __init__(self, sig, display_id) -> None:
        super().__init__(sig, "displays", display_id, "online")
        self._attr_name = "Player online"

    @property
    def is_on(self) -> bool:
        return self.sig.is_online(self.obj_id)

    @property
    def extra_state_attributes(self):
        info = self.sig.player_info.get(self.obj_id) or {}
        obj = self.obj or {}
        return {"url": self.sig.display_url(obj) if obj else None, **info}


class OpenSensor(SignageEntity, BinarySensorEntity):
    """Restaurant open according to the opening hours."""

    _attr_icon = "mdi:storefront"

    def __init__(self, sig) -> None:
        super().__init__(sig, None, None, "open")
        self._attr_name = "Geöffnet"

    @property
    def is_on(self) -> bool:
        return engine.is_open(self.sig.data["settings"], dt_util.now())

    @property
    def extra_state_attributes(self):
        settings = self.sig.data["settings"]
        now = dt_util.now()
        return {
            "heute": engine.opening_text(settings, now.date()),
            "mit_vor_nachlauf": engine.is_open(
                settings, now, int(settings.get("pre_run_min", 0)), int(settings.get("post_run_min", 0))
            ),
        }


class OpeningDaySensor(SignageEntity, BinarySensorEntity):
    """On all day (00:00–24:00) when today has at least one opening interval."""

    _attr_icon = "mdi:calendar-check"
    _unsub_timer = None

    def __init__(self, sig) -> None:
        super().__init__(sig, None, None, "opening_day")
        self._attr_name = "Öffnungstag"

    @property
    def is_on(self) -> bool:
        return bool(engine.day_intervals(self.sig.data["settings"], dt_util.now().date()))

    @property
    def extra_state_attributes(self):
        settings = self.sig.data["settings"]
        today = dt_util.now().date()
        return {"heute": engine.opening_text(settings, today), "sondertag": engine.special_note(settings, today)}

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self._schedule()

    @callback
    def _schedule(self) -> None:
        """Fire at the next local midnight (DST-safe: start_of_local_day of tomorrow)."""
        tomorrow = dt_util.now().date() + timedelta(days=1)
        self._unsub_timer = async_track_point_in_time(self.hass, self._midnight, dt_util.start_of_local_day(tomorrow))

    @callback
    def _midnight(self, _now) -> None:
        self._unsub_timer = None
        self.async_write_ha_state()
        self._schedule()

    async def async_will_remove_from_hass(self) -> None:
        if self._unsub_timer:
            self._unsub_timer()
            self._unsub_timer = None
