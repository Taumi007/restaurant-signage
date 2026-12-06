"""Notifications: rules from the settings, evaluated by the scheduler tick, sent via notify services.

settings["notify_targets"] = [{"id", "name", "service"}]      service: "notify.mobile_app_x" (service)
                                                              or a notify entity "notify.xyz" (notify.send_message)
settings["notify_rules"]   = [{"id", "name", "enabled", "trigger", "targets": [ids], "title", "message",
                               "lead", "at", "days_ahead", "event_ids", "display_ids", "delay", "recover",
                               "only_open", "quiet_from", "quiet_to", "opts": {...}}]

Triggers
  event_start   – N minutes (lead) before an event starts (0 = at the start)
  event_end     – N minutes (lead) before an event ends
  event_ahead   – at a time of day (at), events of the day days_ahead days later (1 = tomorrow)
  price_change  – at a time of day (at), planned price changes days_ahead days later (0 = today)
  display_off   – a TV/player has been offline for `delay` minutes (optionally "back online" again)
  daily         – daily summary at a time of day (at)
"""

from __future__ import annotations

import logging
import time
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from . import engine, prices

_LOGGER = logging.getLogger(__name__)

WEEKDAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"]
CATCH_UP = 15 * 60  # a due message is still sent this long after its moment (restart, short outage)

DEFAULTS: dict[str, dict[str, Any]] = {
    "event_start": {"title": "{event}", "message": "„{event}“ beginnt in {minuten} Minuten ({start} Uhr).", "lead": 15},
    "event_end": {"title": "{event}", "message": "„{event}“ endet in {minuten} Minuten ({ende} Uhr).", "lead": 15},
    "event_ahead": {"title": "Morgen: {event}", "message": "{wochentag}, {datum}: „{event}“ {zeit}.", "at": "18:00", "days_ahead": 1},
    "price_change": {"title": "Preisumstellung {wann}", "message": "Am {datum} gelten neue Preise für {anzahl} Produkt(e): {produkte}",
                     "at": "09:00", "days_ahead": 1},
    "display_off": {"title": "{display} offline", "message": "Der Fernseher „{display}“ meldet sich seit {minuten} Minuten nicht.",
                    "delay": 10, "recover": True, "only_open": True},
    "daily": {"title": "Heute im {restaurant}", "message": "{oeffnungszeiten}\nEvents: {events}\nPreisänderungen: {preise}\nFernseher: {fernseher}",
              "at": "10:00"},
}


class _Fmt(defaultdict):
    def __missing__(self, key: str) -> str:
        return "{" + key + "}"


def render(template: str, fields: dict[str, Any]) -> str:
    """Fill {placeholders}; unknown ones stay as they are."""
    try:
        return str(template or "").format_map(_Fmt(str, {k: "" if v is None else v for k, v in fields.items()}))
    except (ValueError, IndexError):
        return str(template or "")


def _hm(value: str | None, fallback: str) -> tuple[int, int]:
    m = engine.parse_hm(value) if value else None
    if m is None:
        m = engine.parse_hm(fallback) or 0
    return m // 60, m % 60


def _fmt_date(day: date) -> str:
    return day.strftime("%d.%m.%Y")


def _when(days: int) -> str:
    return {0: "heute", 1: "morgen", 2: "übermorgen"}.get(days, f"in {days} Tagen")


def in_quiet(rule: dict[str, Any], now: datetime) -> bool:
    """Within the rule's quiet hours (from–to, may span midnight)."""
    q_from, q_to = engine.parse_hm(rule.get("quiet_from")), engine.parse_hm(rule.get("quiet_to"))
    if q_from is None or q_to is None or q_from == q_to:
        return False
    minutes = now.hour * 60 + now.minute
    return q_from <= minutes < q_to if q_from < q_to else (minutes >= q_from or minutes < q_to)


def build_data(opts: dict[str, Any], tag: str = "") -> dict[str, Any]:
    """Extra `data` for the Companion app (iOS + Android keys; other notify services ignore them)."""
    opts = opts or {}
    data: dict[str, Any] = {}
    level = opts.get("level") or "normal"  # passive | normal | time-sensitive | critical
    push: dict[str, Any] = {}
    if level == "passive":
        push["interruption-level"] = "passive"
        data["importance"] = "low"
    elif level == "time-sensitive":
        push["interruption-level"] = "time-sensitive"
        data.update({"importance": "high", "priority": "high", "ttl": 0})
    elif level == "critical":
        push["interruption-level"] = "critical"
        push["sound"] = {"name": "default", "critical": 1, "volume": float(opts.get("volume") or 1.0)}
        data.update({"importance": "high", "priority": "high", "ttl": 0, "channel": opts.get("channel") or "alarm_stream"})
    if push:
        data["push"] = push
    if opts.get("channel"):
        data["channel"] = opts["channel"]
    tag = opts.get("tag") or tag
    if tag:
        data["tag"] = tag
    if opts.get("group"):
        data["group"] = opts["group"]
        data.setdefault("push", {})["thread-id"] = opts["group"]
    if opts.get("sticky"):
        data["sticky"] = "true"
    if opts.get("persistent"):
        data["persistent"] = True
        data.setdefault("tag", tag or "restaurant_signage")
    if opts.get("timeout"):
        data["timeout"] = int(opts["timeout"])
    if opts.get("color"):
        data["color"] = opts["color"]
    if opts.get("icon"):
        data["notification_icon"] = opts["icon"]
    url = opts.get("url")
    if url:
        data["url"] = url
        data["clickAction"] = url
    if opts.get("image"):
        data["image"] = opts["image"]
    actions = [a for a in (opts.get("actions") or []) if a.get("title")]
    if actions:
        data["actions"] = [
            {"action": "URI" if a.get("uri") else (a.get("action") or "RS_" + a["title"].upper().replace(" ", "_")),
             "title": a["title"], **({"uri": a["uri"]} if a.get("uri") else {})}
            for a in actions
        ]
    return data


class Notifier:
    """Evaluates the notification rules (called from the 30 s scheduler tick)."""

    def __init__(self, hass: HomeAssistant, sig) -> None:
        self.hass = hass
        self.sig = sig
        self._offline_since: dict[str, float] = {}
        self._alerted: set[str] = set()
        self._started = time.time()

    # --------------------------------------------------------------- state
    @property
    def settings(self) -> dict[str, Any]:
        return self.sig.data["settings"]

    @property
    def sent(self) -> dict[str, float]:
        return self.sig.data["runtime"].setdefault("notify_sent", {})

    def _once(self, key: str) -> bool:
        """True the first time a key is seen (persisted, pruned after 3 days)."""
        if key in self.sent:
            return False
        self.sent[key] = time.time()
        return True

    def _prune(self) -> None:
        limit = time.time() - 3 * 86400
        for key in [k for k, t in self.sent.items() if t < limit]:
            del self.sent[key]

    # --------------------------------------------------------------- sending
    def _targets(self, rule: dict[str, Any]) -> list[dict[str, Any]]:
        ids = rule.get("targets") or []
        pool = rule.get("_targets") if rule.get("_targets") is not None else self.settings.get("notify_targets") or []
        return [t for t in pool if t.get("service") and (not ids or t.get("id") in ids)]

    async def async_send_to(self, target: dict[str, Any], title: str, message: str, data: dict[str, Any]) -> None:
        """Send via a notify service (notify.mobile_app_x) or a notify entity (notify.send_message)."""
        service = str(target.get("service") or "").strip()
        domain, _, name = service.partition(".")
        if not name:
            raise ValueError(f"Ungültiger Dienst: {service}")
        if domain == "notify" and self.hass.services.has_service("notify", name):
            payload: dict[str, Any] = {"message": message}
            if title:
                payload["title"] = title
            if data:
                payload["data"] = data
            await self.hass.services.async_call("notify", name, payload, blocking=True)
        elif domain == "notify" and self.hass.states.get(service) is not None:
            payload = {"entity_id": service, "message": message}
            if title:
                payload["title"] = title
            await self.hass.services.async_call("notify", "send_message", payload, blocking=True)
        elif domain == "persistent_notification":
            await self.hass.services.async_call("persistent_notification", "create",
                                                {"title": title, "message": message}, blocking=True)
        else:
            raise ValueError(f"Benachrichtigungsdienst {service} nicht gefunden")

    async def async_send(self, rule: dict[str, Any], fields: dict[str, Any], tag: str = "", test: bool = False) -> int:
        """Send one rule's message to all its targets; returns the number of successful sends."""
        defaults = DEFAULTS.get(rule.get("trigger"), {})
        fields = {"restaurant": self.settings.get("restaurant_name", ""), **fields}
        title = render(rule.get("title") or defaults.get("title", ""), fields)
        message = render(rule.get("message") or defaults.get("message", ""), fields)
        if test:
            title = title or "Test"
        opts = {k: render(v, fields) if isinstance(v, str) else v for k, v in (rule.get("opts") or {}).items()}
        data = build_data(opts, tag)
        ok = 0
        for target in self._targets(rule):
            try:
                await self.async_send_to(target, title, message, data)
                ok += 1
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("Benachrichtigung „%s“ an %s fehlgeschlagen: %s", rule.get("name"), target.get("service"), err)
                if test:
                    raise
        return ok

    # --------------------------------------------------------------- fields
    def _events(self, rule: dict[str, Any]) -> list[dict[str, Any]]:
        ids = rule.get("event_ids") or []
        return [e for e in self.sig.data.get("events", []) if e.get("enabled", True) and (not ids or e.get("id") in ids)]

    @staticmethod
    def _event_fields(ev: dict[str, Any], start: datetime, end: datetime, now: datetime) -> dict[str, Any]:
        all_day = engine.parse_hm(ev.get("time_from")) is None and engine.parse_hm(ev.get("time_to")) is None
        return {
            "event": ev.get("title") or "Event", "beschreibung": ev.get("description") or "",
            "start": start.strftime("%H:%M"), "ende": end.strftime("%H:%M"),
            "zeit": "ganztägig" if all_day else f"{start.strftime('%H:%M')}–{end.strftime('%H:%M')} Uhr",
            "datum": _fmt_date(start.date()), "wochentag": WEEKDAYS[start.weekday()],
            "minuten": max(0, round((start - now).total_seconds() / 60)),
        }

    def _price_changes(self, day: date) -> list[dict[str, Any]]:
        iso = day.isoformat()
        return [i for i in self.sig.data["items"]
                if any(str(e.get("valid_from")) == iso and e.get("label") not in ("Direkte Änderung", "Erstanlage") for e in prices.history(i))
                and str(prices.history(i)[0].get("valid_from")) != iso]

    def _summary_fields(self, now: datetime) -> dict[str, Any]:
        today = now.date()
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        evs = []
        for ev in self.sig.data.get("events", []):
            if not ev.get("enabled", True):
                continue
            for s, e in engine.event_occurrences(ev, start, start + timedelta(days=1)):
                if s.date() == today or (s < start < e):
                    evs.append((s, self._event_fields(ev, s, e, now)))
        evs.sort(key=lambda x: x[0])
        changes = self._price_changes(today)
        offline = [d.get("name") or "?" for d in self.sig.data["displays"] if not self.sig.is_online(d["id"])]
        return {
            "datum": _fmt_date(today), "wochentag": WEEKDAYS[today.weekday()],
            "oeffnungszeiten": "Geöffnet: " + (engine.opening_text(self.settings, today) or "geschlossen"),
            "events": ", ".join(f"{f['event']} ({f['zeit']})" for _, f in evs) or "keine",
            "anzahl_events": len(evs),
            "preise": f"{len(changes)} Produkt(e) ab heute" if changes else "keine",
            "fernseher": f"{len(offline)} offline ({', '.join(offline)})" if offline else "alle online",
        }

    # --------------------------------------------------------------- evaluation
    async def async_tick(self, now: datetime | None = None) -> None:
        now = now or dt_util.now()
        rules = [r for r in self.settings.get("notify_rules") or [] if r.get("enabled", True) and r.get("trigger")]
        self._track_displays()
        if not rules or not self.settings.get("notify_targets"):
            return
        changed = False
        for rule in rules:
            try:
                changed |= await self._eval(rule, now)
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Benachrichtigungsregel %s", rule.get("name"))
        if changed:
            self._prune()
            self.sig.store.save(bump=False)

    def _track_displays(self) -> None:
        now = time.time()
        for d in self.sig.data["displays"]:
            if self.sig.is_online(d["id"]):
                self._offline_since.pop(d["id"], None)
            else:
                # after a restart nothing is known yet: count from the start of the integration
                last = self.sig.last_seen.get(d["id"])
                self._offline_since.setdefault(d["id"], last if last else self._started)

    def _due(self, moment: datetime, now: datetime) -> bool:
        return moment <= now and (now - moment).total_seconds() < CATCH_UP

    async def _fire(self, rule: dict[str, Any], key: str, fields: dict[str, Any], now: datetime, tag: str = "") -> bool:
        if in_quiet(rule, now) and (rule.get("opts") or {}).get("level") != "critical":
            self._once(key)  # skipped, not postponed
            return True
        if not self._once(key):
            return False
        await self.async_send(rule, fields, tag)
        return True

    async def _eval(self, rule: dict[str, Any], now: datetime) -> bool:
        trig = rule["trigger"]
        d = DEFAULTS.get(trig, {})
        rid = rule.get("id", "")
        changed = False
        if trig in ("event_start", "event_end"):
            lead = int(rule.get("lead") if rule.get("lead") not in (None, "") else d["lead"])
            for ev in self._events(rule):
                if engine.parse_hm(ev.get("time_from")) is None and engine.parse_hm(ev.get("time_to")) is None:
                    continue  # all-day events have no start time worth announcing (use "event_ahead")
                for s, e in engine.event_occurrences(ev, now - timedelta(days=1), now + timedelta(days=2)):
                    point = s if trig == "event_start" else e
                    moment = point - timedelta(minutes=lead)
                    if self._due(moment, now) and now < point + timedelta(minutes=1):
                        fields = self._event_fields(ev, s, e, now)
                        fields["minuten"] = max(0, round((point - now).total_seconds() / 60))
                        changed |= await self._fire(rule, f"{rid}|{ev.get('id')}|{point.isoformat()}", fields, now,
                                                    f"rs_{rid}_{ev.get('id')}")
        elif trig in ("event_ahead", "price_change", "daily"):
            hh, mm = _hm(rule.get("at"), d.get("at", "09:00"))
            moment = now.replace(hour=hh, minute=mm, second=0, microsecond=0)
            if not self._due(moment, now):
                return False
            days = int(rule.get("days_ahead") if rule.get("days_ahead") not in (None, "") else d.get("days_ahead", 0))
            day = now.date() + timedelta(days=days)
            if trig == "daily":
                changed |= await self._fire(rule, f"{rid}|{now.date()}", self._summary_fields(now), now, f"rs_{rid}")
            elif trig == "price_change":
                items = self._price_changes(day)
                if items:
                    names = [i.get("name") or "?" for i in items]
                    fields = {"datum": _fmt_date(day), "wochentag": WEEKDAYS[day.weekday()], "wann": _when(days),
                              "anzahl": len(items), "produkte": ", ".join(names[:15]) + (" …" if len(names) > 15 else "")}
                    changed |= await self._fire(rule, f"{rid}|{day}", fields, now, f"rs_{rid}")
            else:
                start = datetime.combine(day, datetime.min.time(), now.tzinfo)
                for ev in self._events(rule):
                    for s, e in engine.event_occurrences(ev, start, start + timedelta(days=1)):
                        if s.date() != day:
                            continue
                        fields = self._event_fields(ev, s, e, now)
                        fields["wann"] = _when(days)
                        changed |= await self._fire(rule, f"{rid}|{ev.get('id')}|{s.isoformat()}", fields, now,
                                                    f"rs_{rid}_{ev.get('id')}")
        elif trig == "display_off":
            delay = float(rule.get("delay") if rule.get("delay") not in (None, "") else d["delay"])
            ids = rule.get("display_ids") or []
            only_open = rule.get("only_open", d["only_open"])
            for disp in self.sig.data["displays"]:
                if ids and disp["id"] not in ids:
                    continue
                akey = f"{rid}|{disp['id']}"
                since = self._offline_since.get(disp["id"])
                name = disp.get("name") or "?"
                if since is None:
                    if akey in self._alerted:
                        self._alerted.discard(akey)
                        if rule.get("recover", d["recover"]) and not in_quiet(rule, now):
                            await self.async_send(rule | {"title": "{display} wieder online",
                                                          "message": "Der Fernseher „{display}“ ist wieder erreichbar."},
                                                  {"display": name, "minuten": 0}, f"rs_{rid}_{disp['id']}")
                    continue
                if akey in self._alerted:
                    continue
                minutes = (time.time() - since) / 60
                if minutes < delay:
                    continue
                if only_open and not (self.sig.display_power(disp) and engine.is_open(self.settings, now)):
                    continue
                if in_quiet(rule, now) and (rule.get("opts") or {}).get("level") != "critical":
                    continue
                self._alerted.add(akey)
                await self.async_send(rule, {"display": name, "minuten": round(minutes)}, f"rs_{rid}_{disp['id']}")
        return changed

    # --------------------------------------------------------------- test
    def sample_fields(self, rule: dict[str, Any]) -> dict[str, Any]:
        """Example values for the test button."""
        now = dt_util.now()
        trig = rule.get("trigger")
        if trig == "daily":
            return self._summary_fields(now)
        if trig == "display_off":
            disp = next(iter(self.sig.data["displays"]), {})
            return {"display": disp.get("name") or "TV Bar", "minuten": int(rule.get("delay") or 10)}
        if trig == "price_change":
            days = int(rule.get("days_ahead") or 1)
            day = now.date() + timedelta(days=days)
            items = self._price_changes(day) or self.sig.data["items"][:3]
            return {"datum": _fmt_date(day), "wochentag": WEEKDAYS[day.weekday()], "wann": _when(days),
                    "anzahl": len(items), "produkte": ", ".join(i.get("name") or "?" for i in items[:15])}
        ev = next(iter(self._events(rule)), {"title": "Beispiel-Event", "time_from": "18:00", "time_to": "22:00"})
        hh, mm = _hm(ev.get("time_from"), "18:00")
        s = now.replace(hour=hh, minute=mm, second=0, microsecond=0)
        eh, em = _hm(ev.get("time_to"), "22:00")
        e = now.replace(hour=eh, minute=em, second=0, microsecond=0)
        if e <= s:
            e += timedelta(days=1)
        fields = self._event_fields(ev, s, e, now)
        fields["minuten"] = int(rule.get("lead") if rule.get("lead") not in (None, "") else 15)
        fields["wann"] = _when(int(rule.get("days_ahead") or 1))
        return fields
