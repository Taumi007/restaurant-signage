"""Calendar entity showing signage events."""

from __future__ import annotations

from datetime import datetime, timedelta

from homeassistant.components.calendar import CalendarEntity, CalendarEvent
from homeassistant.util import dt as dt_util

from . import engine
from .entity import SignageEntity

def _power_text(data, ev) -> str:
    parts = []
    for grp in data.get("groups", []):
        act = engine.event_power(ev, grp["id"])
        if act:
            parts.append(f"{grp.get('name')} {'ein' if act == 'on' else 'aus'}")
    return (" · TVs: " + ", ".join(parts)) if parts else ""


MODE_LABEL = {"poster": "Plakat", "highlight": "Hervorhebung", "promo_items": "Aktion", "promo_cat": "Aktion", "override": "Präsentation", "theme": "Tags", "overlay": "Overlay"}


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    async_add_entities([SignageCalendar(entry.runtime_data), OpeningCalendar(entry.runtime_data)])


class SignageCalendar(SignageEntity, CalendarEntity):
    """Read-only calendar of signage events."""

    _attr_icon = "mdi:calendar-star"

    def __init__(self, sig) -> None:
        super().__init__(sig, None, None, "calendar")
        self._attr_name = "Signage-Kalender"

    def _events(self, start: datetime, end: datetime) -> list[CalendarEvent]:
        result = []
        for ev in self.sig.data["events"]:
            if not ev.get("enabled", True):
                continue
            for occ_start, occ_end in engine.event_occurrences(ev, start, end):
                result.append(CalendarEvent(
                    start=occ_start, end=occ_end, summary=ev.get("title") or "Event",
                    description=f"{MODE_LABEL.get(ev.get('mode'), ev.get('mode'))}"
                                + _power_text(self.sig.data, ev),
                    uid=ev.get("id"),
                ))
        result.sort(key=lambda e: e.start)
        return result

    @property
    def event(self) -> CalendarEvent | None:
        now = dt_util.now()
        events = [e for e in self._events(now, now + timedelta(days=60)) if e.end > now]
        return events[0] if events else None

    async def async_get_events(self, hass, start_date: datetime, end_date: datetime) -> list[CalendarEvent]:
        return self._events(dt_util.as_local(start_date), dt_util.as_local(end_date))


class OpeningCalendar(SignageEntity, CalendarEntity):
    """Opening hours incl. special days: one event per opening interval."""

    _attr_icon = "mdi:calendar-clock"

    def __init__(self, sig) -> None:
        super().__init__(sig, None, None, "opening_calendar")
        self._attr_name = "Öffnungszeiten"

    def _events(self, start: datetime, end: datetime) -> list[CalendarEvent]:
        return [
            CalendarEvent(start=begin, end=finish, summary="Geöffnet", description=note or None,
                          uid=f"open_{begin.isoformat()}")
            for begin, finish, note in engine.opening_periods(self.sig.data["settings"], start, end)
        ]

    @property
    def event(self) -> CalendarEvent | None:
        now = dt_util.now()
        events = [e for e in self._events(now, now + timedelta(days=60)) if e.end > now]
        return events[0] if events else None

    async def async_get_events(self, hass, start_date: datetime, end_date: datetime) -> list[CalendarEvent]:
        return self._events(dt_util.as_local(start_date), dt_util.as_local(end_date))
