"""Pure scheduling / playlist logic (no Home Assistant imports, unit-testable)."""

from __future__ import annotations

import hashlib
import json
import random
import re
from datetime import date, datetime, timedelta
from typing import Any

from . import prices

AUTO = "auto"
BLANK = "blank"
CAMERA_PREFIX = "camera:"

TYPE_LABELS = {"food": "Speisen", "drink": "Getränke"}


# ---------------------------------------------------------------------- helpers
def parse_hm(value: str | None) -> int | None:
    """'HH:MM' -> minutes since midnight."""
    if not value:
        return None
    try:
        hours, minutes = str(value).split(":")[:2]
        return int(hours) * 60 + int(minutes)
    except (ValueError, TypeError):
        return None


def _at(day: date, minutes: int, tzinfo) -> datetime:
    return datetime(day.year, day.month, day.day, tzinfo=tzinfo) + timedelta(minutes=minutes)


def _by_id(coll: list[dict[str, Any]], obj_id: str | None) -> dict[str, Any] | None:
    if not obj_id:
        return None
    return next((o for o in coll if o.get("id") == obj_id), None)


def format_price(value: Any, settings: dict[str, Any]) -> str:
    """Format a price according to settings."""
    if value is None or value == "":
        return ""
    try:
        num = float(str(value).replace(",", "."))
    except ValueError:
        return str(value)
    decimals = int(settings.get("decimals", 2))
    txt = f"{num:.{decimals}f}"
    if settings.get("decimal_separator", ",") == ",":
        txt = txt.replace(".", ",")
    cur = settings.get("currency", "€")
    if not cur:
        return txt
    if settings.get("currency_position", "after") == "before":
        return f"{cur} {txt}"
    return f"{txt} {cur}"


# ---------------------------------------------------------------------- opening hours
def special_intervals(special: dict[str, Any]) -> list[dict[str, Any]]:
    """Opening intervals of a special day (several since 1.16, older data: open/close)."""
    if special.get("intervals"):
        return [iv for iv in special["intervals"] if iv.get("open") and iv.get("close")]
    if special.get("open") and special.get("close"):
        return [{"open": special.get("open"), "close": special.get("close")}]
    return []


def day_intervals(settings: dict[str, Any], day: date) -> list[tuple[int, int]]:
    """Opening intervals of a calendar day in minutes (close may exceed 1440)."""
    iso = day.isoformat()
    entries: list[dict[str, Any]] | None = None
    for special in settings.get("special_days", []):
        if special.get("date") == iso:
            if special.get("closed"):
                return []
            entries = special_intervals(special)
            break
    if entries is None:
        entries = (settings.get("opening_hours") or {}).get(str(day.weekday()), [])
    result = []
    for entry in entries or []:
        start, end = parse_hm(entry.get("open")), parse_hm(entry.get("close"))
        if start is None or end is None:
            continue
        if end <= start:
            end += 1440  # past midnight
        result.append((start, end))
    return result


def special_note(settings: dict[str, Any], day: date) -> str:
    """Note of the special day entry for a calendar day ('' if none)."""
    iso = day.isoformat()
    for special in settings.get("special_days", []):
        if special.get("date") == iso:
            return str(special.get("note") or "").strip()
    return ""


def opening_periods(settings: dict[str, Any], start: datetime, end: datetime) -> list[tuple[datetime, datetime, str]]:
    """Opening intervals overlapping [start, end) as (begin, finish, special-day note).

    An interval past midnight stays one period (it belongs to the day it starts on).
    """
    tz = start.tzinfo
    result = []
    day = start.date() - timedelta(days=1)  # catch an interval from the previous evening
    while day <= end.date():
        note = special_note(settings, day)
        for a, b in day_intervals(settings, day):
            begin, finish = _at(day, a, tz), _at(day, b, tz)
            if finish > start and begin < end:
                result.append((begin, finish, note))
        day += timedelta(days=1)
    result.sort(key=lambda p: p[0])
    return result


def is_open(settings: dict[str, Any], now: datetime, pre: int = 0, post: int = 0) -> bool:
    """True when now lies within opening hours extended by pre/post minutes."""
    for offset in (-1, 0, 1):
        day = now.date() + timedelta(days=offset)
        for start, end in day_intervals(settings, day):
            if _at(day, start - pre, now.tzinfo) <= now < _at(day, end + post, now.tzinfo):
                return True
    return False


def next_opening_change(settings: dict[str, Any], now: datetime, days: int = 14) -> datetime | None:
    """Next moment the restaurant opens (if closed now) or closes (if open now), plain opening hours."""
    intervals = []
    for offset in range(-1, days + 1):
        day = now.date() + timedelta(days=offset)
        for start, end in day_intervals(settings, day):
            intervals.append((_at(day, start, now.tzinfo), _at(day, end, now.tzinfo)))
    intervals.sort()
    # merge touching/overlapping intervals so "17:00–22:30" + "22:30–01:00" counts as one
    merged: list[list[datetime]] = []
    for a, b in intervals:
        if merged and a <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], b)
        else:
            merged.append([a, b])
    for a, b in merged:
        if a <= now < b:
            return b
        if a > now:
            return a
    return None


def opening_schedule(settings: dict[str, Any], now: datetime, days: int = 14) -> dict[str, Any]:
    """Merged opening phases of the coming days for the live fields {open_status}, {open_next} … in the player.

    Times as epoch ms plus local date/"HH:MM", so the player can evaluate "now" itself (state changes while a
    slide is shown) and name the day ("heute", "morgen", "Mittwoch") in HA's time zone.
    """
    intervals = []
    for offset in range(-1, days + 1):
        day = now.date() + timedelta(days=offset)
        for start, end in day_intervals(settings, day):
            intervals.append((_at(day, start, now.tzinfo), _at(day, end, now.tzinfo)))
    intervals.sort()
    merged: list[list[datetime]] = []
    for a, b in intervals:
        if merged and a <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], b)
        else:
            merged.append([a, b])
    return {
        "tz": getattr(now.tzinfo, "key", None),
        "intervals": [
            {"s": int(a.timestamp() * 1000), "e": int(b.timestamp() * 1000), "date": a.date().isoformat(),
             "open": f"{a.hour:02d}:{a.minute:02d}", "close": f"{b.hour:02d}:{b.minute:02d}"}
            for a, b in merged if b > now
        ],
    }


def _allergens(value: Any) -> str:
    """Allergen text for layouts; "keine"/"-" counts as empty so conditional layers stay hidden."""
    txt = str(value or "").strip()
    return "" if txt.lower() in ("keine", "-", "–") else txt


SPECIAL_TAG = "sondertage"
WEEKDAY_SHORT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]


WEEKDAY_LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"]


def _hours_phrase(intervals: list[dict[str, Any]]) -> str:
    """'11:00 bis 14:00 und 17:00 bis 22:00'."""
    parts = [f"{iv.get('open')} bis {iv.get('close')}" for iv in intervals]
    return " und ".join(parts) if len(parts) < 3 else ", ".join(parts[:-1]) + " und " + parts[-1]


def upcoming_special_days(settings: dict[str, Any], today: date) -> list[dict[str, Any]]:
    """Special days from today on within the list window, only if one lies within the lead time."""
    lead = int(settings.get("special_days_lead", 7) or 0)
    window = max(lead, int(settings.get("special_days_window", 21) or 0))
    every: dict[date, dict[str, Any]] = {}
    for sd in settings.get("special_days", []) or []:
        try:
            every[date.fromisoformat(str(sd.get("date")))] = sd
        except ValueError:
            continue
    days = sorted(d for d in every if today <= d <= today + timedelta(days=window))
    if not any(d <= today + timedelta(days=lead) for d in days):
        return []

    def info(sd: dict[str, Any]) -> tuple[str, str]:
        ivs = [] if sd.get("closed") else special_intervals(sd)
        return (f"geöffnet von {_hours_phrase(ivs)}" if ivs else "geschlossen", str(sd.get("note") or "").strip())

    def lbl(d: date, year: bool = True) -> str:
        return f"{WEEKDAY_SHORT[d.weekday()]}, {d.day:02d}.{d.month:02d}." + (str(d.year) if year else "")

    # aufeinanderfolgende Tage mit gleichen Zeiten und gleicher Notiz = ein Zeitraum (auch über das Fenster hinaus)
    out: list[dict[str, Any]] = []
    for d in days:
        if out and out[-1]["end"] >= d:
            continue
        hours, note = info(every[d])
        end = d
        while end + timedelta(days=1) in every and info(every[end + timedelta(days=1)]) == (hours, note):
            end += timedelta(days=1)
        label = lbl(d) if end == d else f"{lbl(d, d.year != end.year)} – {lbl(end)}"
        out.append({"date": d, "end": end, "label": label, "hours": hours, "note": note})
    return out


def special_day_fields(settings: dict[str, Any], today: date) -> dict[str, str]:
    """Template fields {special_days} and {special_days_with_notes} (one line per day)."""
    days = upcoming_special_days(settings, today)
    plain = "\n".join(f"{x['label']} - {x['hours']}" for x in days)
    notes = "\n".join(f"{x['label']} - {x['hours']} - {x['note']}" if x["note"] else f"{x['label']} - {x['hours']}" for x in days)
    return {"special_days": plain, "special_days_with_notes": notes}


def opening_hours_fields(settings: dict[str, Any]) -> dict[str, str]:
    """{opening_hours} (day group on one line, hours on the next) and {opening_hours_compact}.

    Consecutive weekdays with identical hours are grouped ("Mittwoch bis Sonntag");
    a manual text in the settings replaces the automatic one.
    """
    hours = settings.get("opening_hours") or {}
    sig = []
    for d in range(7):
        ivs = [iv for iv in hours.get(str(d), []) or [] if iv.get("open") and iv.get("close")]
        sig.append(tuple((iv["open"], iv["close"]) for iv in ivs))
    groups: list[list[int]] = []
    for d in range(7):
        if groups and sig[groups[-1][-1]] == sig[d]:
            groups[-1].append(d)
        else:
            groups.append([d])

    def name(g: list[int], short: bool) -> str:
        names = WEEKDAY_SHORT if short else WEEKDAY_LONG
        if len(g) == 1:
            return names[g[0]]
        if len(g) == 2:
            return f"{names[g[0]]}{'/' if short else ' und '}{names[g[1]]}"
        return f"{names[g[0]]}{'–' if short else ' bis '}{names[g[-1]]}"

    def text(g: list[int], short: bool) -> str:
        ivs = sig[g[0]]
        if not ivs:
            return "Ruhetag"
        if short:
            return ", ".join(f"{a}–{b}" for a, b in ivs)
        return _hours_phrase([{"open": a, "close": b} for a, b in ivs])

    long_txt = "\n".join(f"{name(g, False)}:\n{text(g, False)}" for g in groups)
    compact = "\n".join(f"{name(g, True)}: {text(g, True)}" for g in groups)
    manual = str(settings.get("opening_hours_text") or "").strip()
    return {"opening_hours": manual or long_txt, "opening_hours_compact": manual or compact}


def opening_text(settings: dict[str, Any], day: date) -> str:
    """Human readable opening hours of a day ('11:00–14:30, 17:00–22:30')."""
    parts = []
    for start, end in day_intervals(settings, day):
        parts.append(f"{start // 60:02d}:{start % 60:02d}–{(end % 1440) // 60:02d}:{end % 60:02d}")
    return ", ".join(parts) if parts else "geschlossen"


# ---------------------------------------------------------------------- calendar events
def event_occurs_on(event: dict[str, Any], day: date) -> bool:
    """Whether the event's date/weekday rule includes a calendar day."""
    iso = day.isoformat()
    if event.get("date_from") and iso < event["date_from"]:
        return False
    if event.get("date_to") and iso > event["date_to"]:
        return False
    weekdays = event.get("weekdays") or []
    if weekdays and day.weekday() not in [int(w) for w in weekdays]:
        return False
    return True


def event_active(event: dict[str, Any], now: datetime, group_id: str | None = None) -> bool:
    """Check whether a calendar event is active at `now` (optionally for a group)."""
    if not event.get("enabled", True):
        return False
    groups = event.get("groups") or []
    if group_id is not None and groups and group_id not in groups:
        return False
    minutes = now.hour * 60 + now.minute
    t_from, t_to = parse_hm(event.get("time_from")), parse_hm(event.get("time_to"))
    day = now.date()
    if t_from is None and t_to is None:
        return event_occurs_on(event, day)
    t_from = 0 if t_from is None else t_from
    t_to = 1440 if t_to is None else t_to
    if t_from < t_to:
        return t_from <= minutes < t_to and event_occurs_on(event, day)
    # window across midnight, e.g. 18:00-02:00
    if minutes >= t_from:
        return event_occurs_on(event, day)
    if minutes < t_to:
        return event_occurs_on(event, day - timedelta(days=1))
    return False


def active_events(data: dict[str, Any], now: datetime, group_id: str | None) -> list[dict[str, Any]]:
    """All active events for a group."""
    return [e for e in data.get("events", []) if event_active(e, now, group_id)]


def event_occurrences(event: dict[str, Any], start: datetime, end: datetime) -> list[tuple[datetime, datetime]]:
    """Expand an event into concrete (start, end) datetimes within a range."""
    result: list[tuple[datetime, datetime]] = []
    t_from, t_to = parse_hm(event.get("time_from")), parse_hm(event.get("time_to"))
    day = (start - timedelta(days=1)).date()
    last = end.date()
    tz = start.tzinfo
    count = 0
    while day <= last and count < 500:
        if event_occurs_on(event, day):
            s_min = 0 if t_from is None else t_from
            e_min = 1440 if t_to is None else t_to
            if e_min <= s_min:
                e_min += 1440
            occ_start, occ_end = _at(day, s_min, tz), _at(day, e_min, tz)
            if occ_end > start and occ_start < end:
                result.append((occ_start, occ_end))
                count += 1
        day += timedelta(days=1)
    return result


# ---------------------------------------------------------------------- power
def event_power(event: dict[str, Any], group_id: str) -> str:
    """What an event does with the TVs of a group: 'on', 'off' or '' (no change).

    Since 1.22 per group in ``power_groups`` ({group_id: 'on'|'off'}); older events: ``power_on`` for
    the event's groups (all if none).
    """
    pg = event.get("power_groups")
    if isinstance(pg, dict) and pg:
        return pg.get(group_id) or ""
    if event.get("power_on"):
        groups = event.get("groups") or []
        return "on" if not groups or group_id in groups else ""
    return ""


def event_target(event: dict[str, Any], display: dict[str, Any]) -> dict[str, Any]:
    """How an event acts on one TV: {content, power, entries, presentation_id}.

    Since 1.23 an event may carry ``target_default`` (all TVs) and ``targets`` – rows for a group or a single
    TV (``kind`` group|display, ``id``); the most specific row wins (TV > group > default). content:
    'event' (the event's own content), 'normal' (normal programme), 'poster' (only the row's ``entries``),
    'presentation' (``presentation_id``). power: '' | 'on' | 'off'.
    Older events: ``groups`` (where the content is shown) and ``power_groups`` / ``power_on``.
    """
    if event.get("targets") is not None or event.get("target_default"):
        rows = event.get("targets") or []
        row = (
            next((r for r in rows if r.get("kind") == "display" and r.get("id") == display.get("id")), None)
            or next((r for r in rows if r.get("kind") == "group" and r.get("id") == display.get("group_id")), None)
            or event.get("target_default") or {}
        )
        return {
            "content": row.get("content") or "event", "power": row.get("power") or "",
            "entries": row.get("entries") or [], "presentation_id": row.get("presentation_id") or "",
        }
    groups = event.get("groups") or []
    shown = not groups or display.get("group_id") in groups
    return {"content": "event" if shown else "normal", "power": event_power(event, display.get("group_id") or ""),
            "entries": [], "presentation_id": ""}


def display_events(data: dict[str, Any], now: datetime, display: dict[str, Any]) -> list[dict[str, Any]]:
    """Active events as they apply to one TV (per-TV content already resolved)."""
    out = []
    for ev in data.get("events", []):
        if not event_active(ev, now):
            continue
        target = event_target(ev, display)
        content = target["content"]
        if content == "event":
            out.append(ev)
        elif content == "poster" and target["entries"]:
            out.append({**ev, "mode": "exclusive", "entries": target["entries"]})
        elif content == "presentation" and target["presentation_id"]:
            out.append({**ev, "mode": "override", "presentation_id": target["presentation_id"],
                        "priority": int(ev.get("priority", 0) or 0) + 1000})
    # an event may hide other events while it runs on this TV (e.g. a Christmas party hides the Advent welcome slide):
    # hide "inserts" = all other slide/promotion insertions, "selected" = the events in hide_ids (any kind)
    hidden: set[str] = set()
    hide_inserts: set[str] = set()
    for ev in out:
        if ev.get("hide") == "inserts":
            hide_inserts.add(ev.get("id", ""))
        elif ev.get("hide") == "selected":
            hidden |= {i for i in ev.get("hide_ids") or [] if i != ev.get("id")}
    if hidden or hide_inserts:
        out = [e for e in out if e.get("id") not in hidden
               and not (hide_inserts and e.get("id") not in hide_inserts and e.get("mode") in ("poster", *HIGHLIGHT_MODES))]
    return out


def _schedule_power(data: dict[str, Any], group: dict[str, Any], now: datetime) -> bool | None:
    """Power of a group by its own schedule / opening hours, without calendar events (None = manual)."""
    settings = data["settings"]
    mode = group.get("power_mode", "opening_hours")
    if mode == "manual":
        return None
    if mode == "always":
        return True
    if mode == "schedule":
        desired = False
        minutes = now.hour * 60 + now.minute
        for entry in group.get("schedule", []):
            on, off = parse_hm(entry.get("on")), parse_hm(entry.get("off"))
            if on is None or off is None:
                continue
            days = [int(d) for d in entry.get("days") or range(7)]
            if on < off:
                if now.weekday() in days and on <= minutes < off:
                    desired = True
            elif (now.weekday() in days and minutes >= on) or ((now.weekday() - 1) % 7 in days and minutes < off):
                desired = True  # across midnight
        return desired
    return is_open(settings, now, int(settings.get("pre_run_min", 0)), int(settings.get("post_run_min", 0)))


def display_desired_power(data: dict[str, Any], display: dict[str, Any], now: datetime) -> bool | None:
    """Desired power of one TV: schedule of its group, then calendar events (off wins). None = manual."""
    group = _by_id(data.get("groups", []), display.get("group_id"))
    if group is None:
        return None
    desired = _schedule_power(data, group, now)
    if desired is None:
        return None
    actions = {event_target(ev, display)["power"] for ev in data.get("events", []) if event_active(ev, now)}
    if "off" in actions:
        return False
    if "on" in actions:
        return True
    return desired


def group_desired_power(data: dict[str, Any], group: dict[str, Any], now: datetime) -> bool | None:
    """Desired power of a group: on if any of its TVs should be on (None = manual)."""
    displays = [d for d in data.get("displays", []) if d.get("group_id") == group.get("id")]
    if not displays:
        return _group_desired_power_legacy(data, group, now)
    values = [display_desired_power(data, d, now) for d in displays]
    if all(v is None for v in values):
        return None
    return any(bool(v) for v in values)


def _group_desired_power_legacy(data: dict[str, Any], group: dict[str, Any], now: datetime) -> bool | None:
    """Desired power state of a group according to schedule (None = manual)."""
    settings = data["settings"]
    mode = group.get("power_mode", "opening_hours")
    if mode == "manual":
        return None
    if mode == "always":
        desired = True
    elif mode == "schedule":
        desired = False
        minutes = now.hour * 60 + now.minute
        for entry in group.get("schedule", []):
            on, off = parse_hm(entry.get("on")), parse_hm(entry.get("off"))
            if on is None or off is None:
                continue
            days = [int(d) for d in entry.get("days") or range(7)]
            if on < off:
                if now.weekday() in days and on <= minutes < off:
                    desired = True
            else:  # across midnight
                if (now.weekday() in days and minutes >= on) or (
                    (now.weekday() - 1) % 7 in days and minutes < off
                ):
                    desired = True
    else:
        desired = is_open(
            settings, now, int(settings.get("pre_run_min", 0)), int(settings.get("post_run_min", 0))
        )
    # calendar: switch on / off (independent of the groups the event content is shown on); off wins
    actions = {event_power(ev, group["id"]) for ev in data.get("events", []) if event_active(ev, now)}
    if "off" in actions:
        return False
    if "on" in actions:
        return True
    return desired


# ---------------------------------------------------------------------- playlist
PROMO_MODES = ("promo_items", "promo_cat")
HIGHLIGHT_MODES = ("highlight", *PROMO_MODES)
FEATURED_EVERY = 4  # Produkt „dauerhaft hervorheben“: eine eigene Folie alle n Folien


def in_season(item: dict[str, Any], today: date) -> bool:
    """Seasonal product: only within one of its date ranges (``seasons``: [{from, to}] ISO dates). No ranges = always."""
    ranges = [r for r in item.get("seasons") or [] if isinstance(r, dict) and (r.get("from") or r.get("to"))]
    if not ranges:
        return True
    day = today.isoformat()
    return any((r.get("from") or "0000") <= day <= (r.get("to") or "9999") for r in ranges)


def on_tv(item: dict[str, Any] | None, today: date) -> bool:
    """Product shown on the TVs: active, not "nur Druck" and in season."""
    return item is not None and item.get("active", True) is not False and item.get("show_on") != "print" and in_season(item, today)


def event_item_ids(ev: dict[str, Any], data: dict[str, Any]) -> list[str]:
    """Items an highlight/promotion event applies to (category promotions are dynamic)."""
    if ev.get("mode") == "promo_cat":
        cats = set(ev.get("categories") or [])
        excluded = set(ev.get("exclude_ids") or [])
        items = [i for i in data.get("items", []) if i.get("category") in cats and i.get("id") not in excluded]
        items.sort(key=lambda i: (str(i.get("category")), i.get("sort") or 0, str(i.get("name", ""))))
        return [i["id"] for i in items]
    return list(ev.get("item_ids") or [])


def _round_to(value: float, step: float) -> float:
    if not step:
        return round(value, 2)
    return round(round(value / step) * step, 2)


def promo_price(ev: dict[str, Any], item_id: str, regular: Any) -> Any:
    """Promotional price of an item under a promotion event (None = no promotional price)."""
    mode = ev.get("price_mode") or ""
    try:
        reg = float(str(regular).replace(",", ".")) if regular not in (None, "") else None
    except ValueError:
        reg = None
    if mode == "fixed":
        return ev.get("promo_price")
    if mode == "each":
        return (ev.get("item_prices") or {}).get(item_id)
    if mode == "percent" and reg is not None:
        pct = float(ev.get("percent") or 0)
        return _round_to(reg * (1 - pct / 100), float(ev.get("rounding") or 0.1))
    return None


def _en(obj: dict[str, Any] | None, key: str) -> str:
    """English text of a field; falls back to the German one when no translation is entered."""
    if not obj:
        return ""
    return str(obj.get(f"{key}_en") or obj.get(key) or "")


def english_item_fields(item: dict[str, Any]) -> dict[str, str]:
    """Second language (English) of a product, each with German fallback."""
    return {f"{k}_en": _en(item, k) for k in ("name", "description", "origin", "long_description", "price_label", "price2_label")}


def category_fields(cat: dict[str, Any] | None) -> dict[str, str]:
    """Category texts in both languages (subtitle e.g. "Antipaste", "ca. 300 g", "2 cl")."""
    cat = cat or {}
    return {
        "category_en": _en(cat, "name"),
        "category_subtitle": str(cat.get("subtitle") or ""),
        "category_subtitle_en": _en(cat, "subtitle"),
        "category_description_en": _en(cat, "description"),
    }


def tag_list(item: dict[str, Any], settings: dict[str, Any]) -> list[dict[str, str]]:
    """Tags of an item with colour, symbol (svg path) and English text from settings["tag_styles"] (frontend/tags.js)."""
    styles = settings.get("tag_styles") or {}
    raw = item.get("tags") or ""
    parts = raw if isinstance(raw, list) else re.split(r"[,;]", str(raw))
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for tag in (str(p).strip() for p in parts):
        key = tag.lower()
        if not tag or key in seen:
            continue
        seen.add(key)
        st = styles.get(key) or {}
        out.append({"key": key, "t": tag, "en": st.get("en") or tag, "color": st.get("color") or "", "path": st.get("path") or ""})
    return out


def item_fields(item: dict[str, Any], data: dict[str, Any], media_url: str, day: date | None = None) -> dict[str, Any]:
    """Data fields of an item as used by layout templates (prices valid on ``day``)."""
    settings = data["settings"]
    price, price2 = prices.effective_prices(item, day) if day else (item.get("price"), item.get("price2"))
    cat = _by_id(data.get("categories", []), item.get("category"))
    img = _by_id(data.get("media", []), item.get("image_id"))
    image = ""
    if img:
        image = f"{media_url}/{img.get('optimized') or img.get('original')}"
    return {
        "id": item.get("id"),
        "name": item.get("name", ""),
        "description": item.get("description", ""),
        "origin": item.get("origin", "") or "",
        "long_description": item.get("long_description", "") or "",
        **english_item_fields(item),
        **category_fields(cat),
        "type": TYPE_LABELS.get(item.get("type", ""), item.get("type", "")),
        "category": cat.get("name", "") if cat else "",
        "price": format_price(price, settings),
        "price_raw": price,
        "price_label": item.get("price_label", ""),
        "price2": format_price(price2, settings),
        "price2_label": item.get("price2_label", ""),
        "price_from": "ab" if item.get("price_from") else "",
        "price_from_en": "from" if item.get("price_from") else "",
        "allergens": _allergens(item.get("allergens", "")),
        "tags": item.get("tags", ""),
        "tag_list": tag_list(item, settings),
        "badge": item.get("badge", ""),
        "image": image,
        "restaurant": settings.get("restaurant_name", ""),
        "highlight_label": "",
        "highlighted": False,
        "price_regular": "",
        "price2_regular": "",
        "on_sale": False,
    }


def _aspect(width: float, height: float) -> float:
    return (width or 1) / (height or 1)


def _tags(obj: dict[str, Any]) -> set[str]:
    """Normalised tags of a layout / theme event (case-insensitive)."""
    raw = obj.get("tags") or []
    if isinstance(raw, str):
        raw = raw.split(",")
    return {str(t).strip().lower() for t in raw if str(t).strip()}


def active_themes(events: list[dict[str, Any]]) -> set[str]:
    """Tags of all active 'Thema' events."""
    themes: set[str] = set()
    for ev in events:
        if ev.get("mode") == "theme":
            themes |= _tags(ev)
    return themes


def active_overlays(data: dict[str, Any], themes: set[str], events: list[dict[str, Any]] | None = None) -> list[str]:
    """Overlay layouts of the active themes (untagged overlays are never shown) plus those chosen in an active event."""
    chosen = {oid for ev in events or [] for oid in (ev.get("overlay_ids") or [])}
    if not themes and not chosen:
        return []
    return [
        lay["id"] for lay in data.get("layouts", [])
        if lay.get("purpose") == "overlay" and lay.get("enabled", True) and (lay.get("id") in chosen or _tags(lay) & themes)
    ]


def layout_needs_photo(lay: dict[str, Any]) -> bool:
    """A layout shows the product photo unconditionally (would be empty / black without one)."""
    for layer in lay.get("layers") or []:
        if layer.get("type") != "image" or layer.get("visible") is False:
            continue
        if (layer.get("source") or "item") == "item" and (layer.get("show_if") or "") not in ("has_image", "no_image"):
            return True
    return False


def _image_shape(data: dict[str, Any], item: dict[str, Any]) -> str | None:
    """'portrait' or 'landscape' for the item's photo, None when unknown."""
    if not item.get("image_id"):
        return None
    img = _by_id(data.get("media", []), item.get("image_id"))
    w, h = (img or {}).get("width") or 0, (img or {}).get("height") or 0
    if not w or not h:
        return None
    return "portrait" if h > w else "landscape"


def layout_candidates(
    data: dict[str, Any], item: dict[str, Any], width: int, height: int, purpose: str = "item",
    themes: set[str] | None = None, folders: list[str] | None = None, _own: bool = False,
) -> list[str]:
    """Layout ids that may be used for an item on a display of the given size.

    folders: Layout-Ordner, auf die eine Präsentation die Zufallsauswahl beschränkt (samt Unterordnern).
    Ohne Beschränkung bleiben Layouts mit „only_chosen“ außen vor – sie gehören nur Präsentationen,
    die ihren Ordner wählen. Liegt in den gewählten Ordnern kein passendes Layout, gilt die normale Auswahl.
    """
    target = _aspect(width, height)
    layouts = [
        lay for lay in data.get("layouts", [])
        if lay.get("enabled", True) and lay.get("purpose", "item") == purpose
    ]
    chosen = [f.strip("/") for f in folders or [] if f and f.strip("/")]
    if chosen:
        def in_folders(lay: dict[str, Any]) -> bool:
            f = (lay.get("folder") or "").strip("/")
            return any(f == c or f.startswith(c + "/") for c in chosen)
        own = [lay for lay in layouts if in_folders(lay)]
        if own:
            found = layout_candidates({**data, "layouts": own}, item, width, height, purpose, themes, _own=True)
            if found:
                return found
    if not _own:
        layouts = [lay for lay in layouts if not lay.get("only_chosen")]
    if not item.get("image_id"):
        # no photo: only layouts that work without one (otherwise the product is skipped)
        layouts = [lay for lay in layouts if not layout_needs_photo(lay)]
    # layouts made for products with a certain text (e.g. wine recommendation with long text)
    layouts = [
        lay for lay in layouts
        if not (lay.get("applies_to") or {}).get("requires") or str(item.get((lay.get("applies_to") or {}).get("requires")) or "").strip()
    ]
    # layouts marked for a photo format (Hoch / Quer / ohne Foto); unmarked = suits every product
    shape = _image_shape(data, item)

    def fits_photo(lay: dict[str, Any]) -> bool:
        want = (lay.get("applies_to") or {}).get("image") or ""
        if not want:
            return True
        if not item.get("image_id"):
            return want == "none"
        if want == "none":
            return False
        return shape is None or want == shape

    if item.get("image_id") and shape:
        # the photo's format is known: a layout made for the other format (or for "no photo") is never used –
        # without a suitable layout the product is skipped instead of showing a squeezed photo
        layouts = [lay for lay in layouts if fits_photo(lay)]
    else:
        layouts = [lay for lay in layouts if fits_photo(lay)] or layouts
    # "not for categories": never for these (unless no other layout is left at all)
    layouts = [
        lay for lay in layouts if item.get("category") not in ((lay.get("applies_to") or {}).get("exclude_categories") or [])
    ] or layouts
    if not layouts:
        return []
    themes = themes or set()
    # a theme only counts if it has layouts of this purpose at all; then it wins over the shape
    if themes and any(_tags(lay) & themes for lay in layouts):
        layouts = [lay for lay in layouts if _tags(lay) & themes]
    else:
        layouts = [lay for lay in layouts if not _tags(lay)] or layouts
    same_shape = [lay for lay in layouts if abs(_aspect(lay["width"], lay["height"]) - target) < 0.15]
    pool = same_shape or layouts

    def matches(lay: dict[str, Any]) -> bool:
        rule = lay.get("applies_to") or {}
        types, cats = rule.get("types") or [], rule.get("categories") or []
        if types and item.get("type") not in types:
            return False
        if cats and item.get("category") not in cats:
            return False
        return True

    matching = [lay for lay in pool if matches(lay)]
    result: list[str] = []
    for lay in matching or pool:
        result.extend([lay["id"]] * max(1, int(lay.get("weight", 1) or 1)))
    return result


def _in_window(days: list[Any] | None, start: int, end: int, now: datetime) -> bool:
    """Weekday/time window (empty days = daily); end <= start means across midnight."""
    days = [int(d) for d in days or range(7)]
    minutes = now.hour * 60 + now.minute
    if start < end:
        return now.weekday() in days and start <= minutes < end
    return (now.weekday() in days and minutes >= start) or ((now.weekday() - 1) % 7 in days and minutes < end)


def scheduled_presentation(obj: dict[str, Any] | None, now: datetime | None) -> tuple[str, str] | None:
    """Presentation from the time plan of a group / TV ({days, from, to, presentation_id}) -> (id, 'HH:MM–HH:MM')."""
    if not obj or now is None:
        return None
    for entry in obj.get("pres_schedule") or []:
        start, end = parse_hm(entry.get("from")), parse_hm(entry.get("to"))
        if not entry.get("presentation_id") or start is None:
            continue
        if end is None:
            end = 1440  # open end = until midnight
        if _in_window(entry.get("days"), start, end, now):
            return entry["presentation_id"], f"{entry.get('from')}–{entry.get('to') or '24:00'}"
    return None


def resolve_presentation(
    data: dict[str, Any], display: dict[str, Any], group: dict[str, Any] | None, events: list[dict[str, Any]],
    manual: bool = True, now: datetime | None = None,
) -> tuple[str, str]:
    """Return (presentation_id or special value, source description)."""
    d_sel = (display.get("select_override") if manual else None) or AUTO
    if d_sel != AUTO:
        return d_sel, "Manuell (Display)"
    g_sel = ((group or {}).get("select_override") if manual else None) or AUTO
    if g_sel != AUTO:
        return g_sel, "Manuell (Gruppe)"
    overrides = [e for e in events if e.get("mode") == "override" and e.get("presentation_id")]
    if overrides:
        overrides.sort(key=lambda e: int(e.get("priority", 0) or 0), reverse=True)
        return overrides[0]["presentation_id"], f"Kalender: {overrides[0].get('title', '')}"
    planned = scheduled_presentation(display, now)
    if planned:
        return planned[0], f"Zeitplan des Fernsehers ({planned[1]})"
    if display.get("presentation_id"):
        return display["presentation_id"], "Display-Standard"
    planned = scheduled_presentation(group, now)
    if planned:
        return planned[0], f"Zeitplan der Gruppe ({planned[1]})"
    if group and group.get("presentation_id"):
        return group["presentation_id"], "Gruppen-Standard"
    return data["settings"].get("default_presentation_id", ""), "Globaler Standard"


def _every_text(every: int) -> str:
    if every <= 0:
        return "einmal pro Durchlauf"
    return "nach jeder Folie eingeschoben" if every == 1 else f"alle {every} Folien eingeschoben"


def _media_slide(media: dict[str, Any], media_url: str, base: dict[str, Any]) -> dict[str, Any]:
    slide = {
        "kind": "media",
        "url": f"{media_url}/{media.get('optimized') or media.get('original')}",
        "fit": base.get("fit") or media.get("fit") or "contain",
        "background": base.get("background") or "#000000",
        "duration": base.get("duration"),
        "transition": base.get("transition") or "",
        "title": media.get("name", ""),
    }
    if media.get("kind") == "video":
        # Video: Standbild für Übergang/Vorschau; ohne eigene Dauer läuft die Folie so lange wie das Video
        slide["video"] = True
        slide["poster"] = f"{media_url}/{media['poster']}" if media.get("poster") else ""
        slide["loop"] = bool(base.get("loop"))
        if not base.get("duration"):
            slide["duration"] = max(2, round(float(media.get("duration") or 0) + 0.5)) if media.get("duration") else None
            slide["until_end"] = True
    return slide


def build_playlist(
    data: dict[str, Any],
    display: dict[str, Any],
    now: datetime,
    media_url: str,
    rng: random.Random | None = None,
    power_on: bool | None = True,
    manual: bool = True,
) -> dict[str, Any]:
    """Resolve the complete playlist for a display.

    Every slide carries ``why`` ({src, text}) explaining where it comes from (used by the preview).
    """
    rng = rng or random.Random()
    settings = data["settings"]
    group = _by_id(data.get("groups", []), display.get("group_id"))
    events = display_events(data, now, display)
    themes = active_themes(events)
    today = now.date()
    sd_fields = special_day_fields(settings, today)
    oh_fields = opening_hours_fields(settings)
    if sd_fields["special_days"]:
        themes.add(SPECIAL_TAG)  # automatic tag while special days are coming up
    pres_id, source = resolve_presentation(data, display, group, events, manual, now)
    width, height = int(display.get("width") or 3840), int(display.get("height") or 2160)

    result: dict[str, Any] = {
        "display": {
            "id": display.get("id"), "name": display.get("name"), "width": width, "height": height,
            "rotation": int(display.get("rotation") or 0),
        },
        "presentation": {"id": pres_id, "name": "", "source": source},
        "events": [{"id": e.get("id"), "title": e.get("title"), "mode": e.get("mode")} for e in events],
        "themes": sorted(themes),
        "overlays": [],
        "slides": [],
        "layouts": {},
        "blank": False,
        "camera": None,
        "opening": opening_schedule(settings, now),
    }

    if pres_id == BLANK or (power_on is False and settings.get("blank_when_off", True)):
        result["blank"] = True
        result["presentation"]["name"] = "Schwarz"
        return result

    if pres_id.startswith(CAMERA_PREFIX):
        entities = pres_id[len(CAMERA_PREFIX):].split(",")
        result["camera"] = {"entities": entities}
        result["presentation"]["name"] = "Kamera"
        return result

    # calendar: "only these slides" on this TV (manual selection still wins)
    exclusive = [e for e in events if e.get("mode") == "exclusive"] if not source.startswith("Manuell") else []
    if exclusive:
        ex = exclusive[0]
        pres = {"id": "", "name": f"Event: {ex.get('title', '')}", "slides": [
            {"kind": "media", "media_id": en.get("id"), "duration": ex.get("duration"), "fit": ex.get("fit")}
            if en.get("kind") != "layout" else {"kind": "layout", "layout_id": en.get("id"), "duration": ex.get("duration")}
            for en in ex.get("entries") or []
        ]}
        result["presentation"]["source"] = f"Kalender: {ex.get('title', '')}"
    else:
        pres = _by_id(data.get("presentations", []), pres_id)
        if pres is None and data.get("presentations"):
            pres = data["presentations"][0]
            result["presentation"]["source"] += " (Fallback)"
    if pres is None:
        return result
    result["presentation"]["id"] = pres["id"]
    result["presentation"]["name"] = pres.get("name", "")
    # Ton der Videos (Video-Folien und Video-Ebenen): global und je Präsentation abschaltbar
    result["sound"] = not settings.get("video_mute") and not pres.get("mute")

    default_duration = pres.get("default_duration") or settings.get("default_duration", 10)
    default_transition = pres.get("default_transition") or settings.get("default_transition", "fade")
    default_pool = pres.get("transition_pool") or settings.get("transition_pool") or []
    lay_folders = [f for f in pres.get("layout_folders") or [] if isinstance(f, str)]
    items_by_id = {i["id"]: i for i in data.get("items", [])}

    highlight: dict[str, dict[str, Any]] = {}
    for ev in events:
        if ev.get("mode") in HIGHLIGHT_MODES:
            for item_id in event_item_ids(ev, data):
                highlight.setdefault(item_id, ev)
    # Produkte mit „Dauerhaft hervorheben“: Hervorhebung ohne Datum (Kalender-Events haben Vorrang).
    # Badge-Text kommt vom Produkt (featured_label); leer = kein Badge.
    featured = [i for i in data.get("items", []) if i.get("featured") and on_tv(i, today)]
    for item in featured:
        highlight.setdefault(item["id"], {"mode": "highlight", "featured": True})

    def item_slide(item: dict[str, Any], base: dict[str, Any], force_layout: str = "") -> dict[str, Any]:
        fields = item_fields(item, data, media_url, now.date())
        hl = highlight.get(item["id"])
        layouts: list[str]
        layout_src = ""
        if force_layout:
            layouts = [force_layout]
        elif hl and hl.get("layout_id"):
            layouts = [hl["layout_id"]]
            layout_src = "Layout des Events"
        elif base.get("layout_id"):
            layouts = [base["layout_id"]]
            layout_src = "Fest in der Präsentation"
        else:
            layouts = []
            if hl:
                layouts = layout_candidates(data, item, width, height, "highlight", themes, lay_folders)
                layout_src = "Aktions-Layouts" if layouts else ""
            if not layouts:
                layouts = layout_candidates(data, item, width, height, "item", themes, lay_folders)
                layout_src = "Zufällig aus den Produkt-Layouts"
        layout_tags: set[str] = set()
        for lay_id in set(layouts):
            lay = _by_id(data.get("layouts", []), lay_id)
            if lay:
                layout_tags |= _tags(lay) & themes
        label = str(item.get("featured_label") or "").strip() if hl and hl.get("featured") else ""
        if hl and (label or not hl.get("featured")):
            fields["highlighted"] = True
            fields["highlight_label"] = label or hl.get("label") or hl.get("title", "")
            if hl.get("mode") in PROMO_MODES:
                regular, regular2 = prices.effective_prices(item, now.date())
                promo = promo_price(hl, item["id"], regular)
                if promo not in (None, ""):
                    fields["price_regular"] = format_price(regular, settings)
                    fields["price"] = format_price(promo, settings)
                    fields["price_raw"] = promo
                    fields["on_sale"] = True
                if hl.get("price_mode") == "percent" and regular2 not in (None, ""):
                    fields["price2_regular"] = format_price(regular2, settings)
                    fields["price2"] = format_price(promo_price(hl, item["id"], regular2), settings)
        return {
            "kind": "item",
            "item_id": item["id"],
            "data": fields,
            "layouts": layouts,
            "duration": base.get("duration"),
            "transition": base.get("transition") or "",
            "layout_src": layout_src,
            "layout_tags": sorted(layout_tags),
            # automatische Layoutauswahl: der Player darf dafür freigegebene Layouts zufällig spiegeln
            "auto": not force_layout and not (hl and hl.get("layout_id")) and not base.get("layout_id"),
            "event": {"title": hl.get("title", ""), "mode": hl.get("mode")} if hl else None,
        }

    def static_slide(layout_id: str, duration: Any = None, transition: Any = None) -> dict[str, Any]:
        return {
            "kind": "item", "item_id": "", "layouts": [layout_id],
            "data": {"restaurant": settings.get("restaurant_name", ""), "name": "", "description": "",
                     "price": "", "image": "", "highlighted": False, "highlight_label": ""},
            "duration": duration, "transition": transition or "", "src_key": f"layout:{layout_id}",
        }

    def list_slides(slide: dict[str, Any]) -> list[dict[str, Any]]:
        """Category as a list (layout purpose 'list'): one slide per category, split into pages if needed."""
        cats = sorted(data.get("categories", []), key=lambda c: (c.get("sort", 0) or 0, c.get("name", "")))
        wanted = slide.get("categories") or []
        if wanted:
            cats = [c for c in cats if c.get("id") in wanted]
        elif slide.get("item_type"):
            cats = [c for c in cats if (c.get("type") or "food") == slide["item_type"]]
        out = []
        for cat in cats:
            members = [i for i in data.get("items", []) if on_tv(i, today) and not i.get("no_list") and i.get("category") == cat.get("id")]
            if not members:
                continue
            members.sort(key=lambda i: (i.get("sort", 0) or 0, i.get("name", "")))
            probe = {"category": cat.get("id"), "type": cat.get("type") or "food", "image_id": "-"}
            layouts = [slide["layout_id"]] if slide.get("layout_id") else layout_candidates(data, probe, width, height, "list", themes, lay_folders)
            if not layouts:
                continue  # no list layout for this display -> nothing to show
            capacity = 0
            for lay_id in set(layouts):
                lay = _by_id(data.get("layouts", []), lay_id) or {}
                for layer in lay.get("layers") or []:
                    if layer.get("type") == "list":
                        rows = max(1, int(float(layer.get("h") or 0) // max(1.0, float(layer.get("row_height") or 100))))
                        capacity = rows if not capacity else min(capacity, rows)
            capacity = capacity or len(members)
            pages = [members[i:i + capacity] for i in range(0, len(members), capacity)]
            for no, page in enumerate(pages, 1):
                rows = [item_slide(i, {})["data"] for i in page]
                out.append({
                    "kind": "item", "item_id": "", "layouts": layouts, "auto": not slide.get("layout_id"),
                    "data": {
                        "restaurant": settings.get("restaurant_name", ""), "name": cat.get("name", ""),
                        "category": cat.get("name", ""), "category_description": cat.get("description", ""),
                        **category_fields(cat), "name_en": _en(cat, "name"), "description_en": _en(cat, "description"),
                        "description": cat.get("description", ""), "price": "", "image": "",
                        "highlighted": any(r.get("highlighted") for r in rows), "highlight_label": "",
                        "items": rows, "page_no": no, "page_count": len(pages),
                        "page": f"Seite {no} / {len(pages)}" if len(pages) > 1 else "",
                    },
                    "duration": slide.get("duration"), "transition": slide.get("transition") or "",
                    "layout_src": "Fest in der Präsentation" if slide.get("layout_id") else "Listen-Layouts",
                    "layout_tags": [], "event": None, "list_category": cat.get("name", ""),
                })
        return out

    base_slides: list[dict[str, Any]] = []
    pres_why = ({"src": "poster", "text": f"Kalender „{exclusive[0].get('title', '')}“ · nur diese Folien"} if exclusive
                else {"src": "presentation", "text": f"Präsentation „{pres.get('name', '')}“"})
    for slide in pres.get("slides", []):
        if slide.get("enabled") is False:
            continue
        kind = slide.get("kind", "item")
        count = len(base_slides)
        if kind == "item":
            item = items_by_id.get(slide.get("item_id"))
            if on_tv(item, today):
                base_slides.append(item_slide(item, slide))
        elif kind == "category":
            members = [
                i for i in data.get("items", [])
                if on_tv(i, today) and not i.get("no_list")
                and (i.get("category") == slide.get("category") or (
                    not slide.get("category") and slide.get("item_type") in (None, "", i.get("type"))
                ))
                and (not slide.get("only_with_image") or i.get("image_id"))
            ]
            members.sort(key=lambda i: (i.get("sort", 0) or 0, i.get("name", "")))
            base_slides.extend(item_slide(i, slide) for i in members)
        elif kind == "media":
            media = _by_id(data.get("media", []), slide.get("media_id"))
            if media:
                base_slides.append({**_media_slide(media, media_url, slide), "src_key": f"media:{media['id']}"})
        elif kind == "camera":
            entities = [e for e in slide.get("camera_entities") or [] if e]
            if entities:
                base_slides.append({
                    "kind": "camera", "entities": entities, "duration": slide.get("duration"),
                    "transition": slide.get("transition") or "",
                })
        elif kind == "layout":
            # static layout without item (e.g. "Happy hour" poster built in the editor)
            base_slides.append(static_slide(slide.get("layout_id"), slide.get("duration"), slide.get("transition")))
        elif kind == "category_list":
            base_slides.extend(list_slides(slide))
        why = dict(pres_why)
        if kind == "category":
            cat = _by_id(data.get("categories", []), slide.get("category"))
            why["text"] += f" · Kategorie {cat.get('name', '') if cat else 'alle'}"
            if slide.get("only_with_image"):
                why["text"] += " · nur mit Foto"
        elif kind == "category_list":
            why["text"] += " · Kategorie als Liste"
        for added in base_slides[count:]:
            added["why"] = why
            # Partikeleffekt und Auswahl für „Zufällig“ je Folie der Präsentation
            if slide.get("transition_pool"):
                added["transition_pool"] = list(slide["transition_pool"])
            if slide.get("particles"):
                added["particles"] = slide["particles"]
                added["particles_delay"] = slide.get("particles_delay")

    # single slides (static layouts / images) hidden by an active event, e.g. the Christmas welcome
    # replaces the normal welcome slide – wherever it appears (presentations, other events' posters)
    hidden_slides = {k for ev in events if ev.get("hide") == "selected" for k in ev.get("hide_slides") or []}
    if hidden_slides:
        base_slides = [sl for sl in base_slides if sl.get("src_key") not in hidden_slides]

    if pres.get("shuffle"):
        rng.shuffle(base_slides)

    # insertion rules from calendar: posters and highlighted items
    rules: list[tuple[int, list[dict[str, Any]]]] = []
    for ev in ([] if exclusive else events):
        every = int(ev.get("every_n") or 0)
        if ev.get("mode") == "poster":
            # entries: [{kind: media|layout, id}] in display order (older events: media_ids only)
            entries = ev.get("entries")
            if not entries:
                media_ids = ev.get("media_ids") or ([ev["media_id"]] if ev.get("media_id") else [])
                entries = [{"kind": "media", "id": mid} for mid in media_ids]
            posters = []
            for entry in entries:
                if entry.get("kind") == "layout":
                    if _by_id(data.get("layouts", []), entry.get("id")):
                        posters.append(static_slide(entry["id"], ev.get("duration"), ev.get("transition")))
                    continue
                media = _by_id(data.get("media", []), entry.get("id"))
                if media:
                    posters.append({**_media_slide(media, media_url, {
                        "duration": ev.get("duration"), "fit": ev.get("fit"), "transition": ev.get("transition"),
                    }), "src_key": f"media:{media['id']}"})
            posters = [p for p in posters if p.get("src_key") not in hidden_slides]
            for poster in posters:
                poster["why"] = {"src": "poster", "text": f"Kalender „{ev.get('title', '')}“ · "
                                 + _every_text(every)}
            if posters:
                rules.append((every, posters))
        elif ev.get("mode") in HIGHLIGHT_MODES and every > 0:
            # one promotion slide every n slides, rotating through the event's products
            hl_slides = []
            for item_id in event_item_ids(ev, data):
                item = items_by_id.get(item_id)
                if on_tv(item, today):
                    extra = item_slide(item, {"duration": ev.get("duration")})
                    extra["why"] = {"src": "promo" if ev.get("mode") in PROMO_MODES else "highlight",
                                    "text": f"Kalender „{ev.get('title', '')}“ · {_every_text(every)}"}
                    hl_slides.append(extra)
            if hl_slides:
                rules.append((every, hl_slides))
    if featured and not exclusive:
        hl_slides = []
        for item in featured:
            extra = item_slide(item, {})
            extra["why"] = {"src": "highlight", "text": f"Produkt dauerhaft hervorgehoben · {_every_text(FEATURED_EVERY)}"}
            hl_slides.append(extra)
        rules.append((FEATURED_EVERY, hl_slides))

    slides: list[dict[str, Any]] = []
    cursors = [0] * len(rules)
    # random start position: the first insertion comes after 1..n slides (not always after exactly n)
    offsets = [rng.randint(0, every - 1) if every > 1 else 0 for every, _ in rules]
    if not base_slides:
        for _, extra in rules:
            slides.extend(extra)
    else:
        for index, slide in enumerate(base_slides):
            slides.append(slide)
            for r_index, (every, extra) in enumerate(rules):
                if every > 0 and (index + 1 + offsets[r_index]) % every == 0:
                    slides.append(extra[cursors[r_index] % len(extra)])
                    cursors[r_index] += 1
        for every, extra in rules:
            if every <= 0:  # once per loop at the end
                slides.extend(extra)

    # products for which no layout fits (e.g. no photo, only photo layouts) are skipped instead of black
    slides = [sl for sl in slides if not (sl.get("kind") == "item" and sl.get("item_id") and not sl.get("layouts"))]
    for slide in slides:
        if isinstance(slide.get("data"), dict):
            slide["data"].update(sd_fields)
            slide["data"].update(oh_fields)
        slide["duration"] = float(slide.get("duration") or default_duration)
        if not slide.get("transition"):
            slide["transition"] = default_transition
            slide.setdefault("transition_pool", list(default_pool))
        elif slide["transition"] == "random" and not slide.get("transition_pool"):
            slide["transition_pool"] = list(default_pool)
        for lay_id in slide.get("layouts", []):
            lay = _by_id(data.get("layouts", []), lay_id)
            if lay:
                result["layouts"][lay_id] = lay
        slide["layouts"] = [lid for lid in slide.get("layouts", []) if lid in result["layouts"]]

    # decorative overlays of the active themes (drawn on top of every layout slide)
    for lay_id in active_overlays(data, themes, events):
        lay = _by_id(data.get("layouts", []), lay_id)
        if lay:
            result["layouts"][lay_id] = lay
            result["overlays"].append(lay_id)
            result.setdefault("overlay_tags", {})[lay_id] = sorted(_tags(lay) & themes)

    # media referenced as layer image / background
    media_map = {}
    video_map = {}
    for lay in result["layouts"].values():
        refs = [lay.get("background_media_id")] + [l.get("media_id") for l in lay.get("layers", [])]
        for mid in refs:
            media = _by_id(data.get("media", []), mid)
            if media:
                # Videos erscheinen in Layouts als Standbild
                fname = media.get("poster") if media.get("kind") == "video" else (media.get("optimized") or media.get("original"))
                if fname:
                    media_map[mid] = f"{media_url}/{fname}"
                if media.get("kind") == "video" and (media.get("optimized") or media.get("original")):
                    video_map[mid] = f"{media_url}/{media.get('optimized') or media.get('original')}"
    result["media"] = media_map
    result["videos"] = video_map
    result["slides"] = slides
    return result


def playlist_signature(data: dict[str, Any], display: dict[str, Any], now: datetime, extra: str = "") -> str:
    """Cheap signature that changes whenever the resolved playlist would change."""
    group = _by_id(data.get("groups", []), display.get("group_id"))
    events = display_events(data, now, display)
    pres_id, _ = resolve_presentation(data, display, group, events, now=now)
    raw = json.dumps([data.get("version"), pres_id, sorted(f"{e.get('id', '')}:{e.get('mode')}" for e in events), extra])
    return hashlib.sha1(raw.encode()).hexdigest()[:12]
