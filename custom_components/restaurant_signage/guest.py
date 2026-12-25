"""Gäste-Speisekarte: öffentliche Seite (ohne Login) für das Handy der Gäste.

Erreichbar nur mit dem geheimen Schlüssel aus den Einstellungen (``guest_menu.key``) unter
``/signage-menu/<schlüssel>/``. Gedacht ist, dass die Restaurant-Website diese Adresse serverseitig
weiterreicht (Proxy) – die Gäste sehen dann weder die Home-Assistant-Adresse noch den Schlüssel.

Ausgeliefert werden nur Daten, die auch auf einer gedruckten Karte stehen (aktive Produkte, nicht
„nur Fernseher“, in der Saison) und nur die Fotos dieser Produkte. Alle Pfade auf der Seite sind
relativ, damit sie unter jedem Pfad des Proxys funktionieren.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
from datetime import date, datetime
from typing import Any

from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.util import dt as dt_util

from . import engine, prices
from .const import DOMAIN

URL_GUEST = "/signage-menu"
HTML_FILE = os.path.join(os.path.dirname(__file__), "frontend", "guest.html")
DEFAULT_HIDE_TAGS = ["nicht auf speisekarte"]
_NAME_RE = re.compile(r"^[A-Za-z0-9._-]{1,120}$")
_html_cache: dict[str, Any] = {"mtime": None, "text": ""}


def guest_settings(settings: dict[str, Any]) -> dict[str, Any]:
    """Einstellungen der Gäste-Speisekarte mit Standardwerten."""
    g = dict(settings.get("guest_menu") or {})
    g.setdefault("enabled", False)
    g.setdefault("key", "")
    g.setdefault("exclude_cats", [])
    g.setdefault("hide_tags", DEFAULT_HIDE_TAGS)
    g.setdefault("images", True)
    g.setdefault("logo", "")
    g.setdefault("logo_dark", "")
    return g


def key_ok(settings: dict[str, Any], key: str) -> bool:
    """Seite nur aktiv mit gesetztem, ausreichend langem Schlüssel; Vergleich zeitkonstant."""
    g = guest_settings(settings)
    real = str(g.get("key") or "")
    return bool(g.get("enabled")) and len(real) >= 16 and secrets.compare_digest(real.encode(), str(key).encode())


def _visible(item: dict[str, Any], day: date, hide: set[str]) -> bool:
    if item.get("active", True) is False or item.get("show_on") == "tv" or item.get("no_list") or not engine.in_season(item, day):
        return False
    tags = {t.strip().lower() for t in re.split(r"[,;]", str(item.get("tags") or "")) if t.strip()}
    return not (tags & hide)


def _allergens(item: dict[str, Any]) -> str:
    if item.get("allergens_none"):
        return ""
    return engine._allergens(item.get("allergens"))


def _today(settings: dict[str, Any], day: date) -> dict[str, Any]:
    """Öffnungszeiten von heute: offen/zu, Zeiten, Grund eines Sondertags."""
    note = ""
    special_closed = False
    for special in settings.get("special_days") or []:
        if special.get("date") == day.isoformat():
            note = str(special.get("note") or "")
            special_closed = bool(special.get("closed"))
            break
    ivs = engine.day_intervals(settings, day)
    return {
        "open": bool(ivs),
        "hours": engine.opening_text(settings, day) if ivs else "",
        "note": note,
        "special": special_closed or bool(note),
    }


def _promos(data: dict[str, Any], now: datetime) -> dict[str, dict[str, Any]]:
    """Laufende Aktionen (Kalender-Events mit Aktionspreis) je Produkt – wie auf den Fernsehern."""
    out: dict[str, dict[str, Any]] = {}
    for ev in data.get("events") or []:
        if ev.get("mode") in engine.PROMO_MODES and engine.event_active(ev, now, None):
            for item_id in engine.event_item_ids(ev, data):
                out.setdefault(item_id, ev)
    return out


def build_menu(data: dict[str, Any], now: datetime) -> dict[str, Any]:
    """Öffentliche Speisekarte (nur, was Gäste sehen dürfen). Rein, ohne HA – testbar."""
    day = now.date()
    settings = data.get("settings") or {}
    promos = _promos(data, now)
    g = guest_settings(settings)
    hide = {str(t).strip().lower() for t in g.get("hide_tags") or [] if str(t).strip()}
    excluded = set(g.get("exclude_cats") or [])
    media = {m.get("id"): m for m in data.get("media") or []}
    images: dict[str, str] = {}

    def img(item: dict[str, Any]) -> dict[str, str] | None:
        m = media.get(item.get("image_id"))
        if not g.get("images") or not m or m.get("kind") == "video" or not m.get("optimized"):
            return None
        name = str(m["optimized"])
        images[name] = name
        if name.lower().endswith(".svg"):  # Vektorgrafik: dient selbst als Vorschau
            return {"full": "img/" + name, "thumb": "img/" + name}
        thumb = re.sub(r"\.[^.]+$", "", name) + ".webp"
        images["t_" + thumb] = os.path.join("thumbs", thumb)
        return {"full": "img/" + name, "thumb": "img/t_" + thumb}

    def price_rows(item: dict[str, Any]) -> tuple[list[dict[str, str]], dict[str, str] | None]:
        """Preise (bei laufender Aktion der Aktionspreis, ``was`` = Normalpreis) und Aktionshinweis."""
        p1, p2 = prices.effective_prices(item, day)
        ev = promos.get(item.get("id"))
        sale = [None, None]
        if ev is not None:
            sale[0] = engine.promo_price(ev, item["id"], p1)
            if ev.get("price_mode") == "percent" and p2 not in (None, ""):
                sale[1] = engine.promo_price(ev, item["id"], p2)
        rows = []
        for n, (value, key) in enumerate(((p1, "price_label"), (p2, "price2_label"))):
            txt = engine.format_price(value, settings)
            if not txt:
                continue
            row = {"p": txt, "l": str(item.get(key) or ""), "l_en": engine._en(item, key)}
            if sale[n] not in (None, ""):
                row["was"] = txt
                row["p"] = engine.format_price(sale[n], settings)
            rows.append(row)
        promo = None
        if ev is not None and any("was" in r for r in rows):
            promo = {"t": str(ev.get("label") or ev.get("title") or "")}  # Englisch: allgemeiner Hinweis auf der Seite
        return rows, promo

    cats = sorted((c for c in data.get("categories") or [] if c.get("id") not in excluded),
                  key=lambda c: (0 if c.get("type", "food") == "food" else 1, c.get("sort") or 0, c.get("name") or ""))
    out_cats = []
    for cat in cats:
        items = [i for i in data.get("items") or [] if i.get("category") == cat.get("id") and _visible(i, day, hide)]
        items.sort(key=lambda i: (i.get("sort") or 0, i.get("name") or ""))
        if not items:
            continue
        out_items = []
        for it in items:
            tags = [t for t in engine.tag_list(it, settings) if t["key"] not in hide]
            rows, promo = price_rows(it)
            out_items.append({
                "id": it.get("id"),
                "nr": str(it.get("number") or ""),
                "name": it.get("name") or "", "name_en": engine._en(it, "name"),
                "desc": it.get("description") or "", "desc_en": engine._en(it, "description"),
                "long": it.get("long_description") or "", "long_en": engine._en(it, "long_description"),
                "origin": it.get("origin") or "", "origin_en": engine._en(it, "origin"),
                "from": bool(it.get("price_from")),
                "prices": rows,
                "promo": promo,
                "allergens": _allergens(it),
                "tags": [{"k": t["key"], "t": t["t"], "en": t["en"], "c": t["color"], "p": t["path"]} for t in tags],
                "img": img(it),
            })
        out_cats.append({
            "id": cat.get("id"), "type": cat.get("type") or "food",
            "name": cat.get("name") or "", "name_en": engine._en(cat, "name"),
            "sub": cat.get("subtitle") or "", "sub_en": engine._en(cat, "subtitle"),
            "desc": cat.get("description") or "", "desc_en": engine._en(cat, "description"),
            "items": out_items,
        })
    def logo_of(media_id: Any) -> str:
        lm = media.get(media_id)
        if lm and lm.get("optimized") and lm.get("kind") != "video":
            images[str(lm["optimized"])] = str(lm["optimized"])
            return "img/" + str(lm["optimized"])
        return ""

    logo = logo_of(g.get("logo"))
    logo_dark = logo_of(g.get("logo_dark")) if logo else ""
    return {
        "restaurant": settings.get("restaurant_name") or "",
        "logo": logo,
        "logo_dark": logo_dark,
        "today": _today(settings, day),
        "date": day.isoformat(),
        "categories": out_cats,
        # veröffentlichte PDF je Sprache (Datum für den Hinweis „Stand …“); Link relativ wie die Bilder
        "pdf": _pdf_info(data, day.isoformat()),
        "_images": images,  # intern: erlaubte Bilddateien (wird vor der Auslieferung entfernt)
    }


def _active_pdf(data: dict[str, Any], lang: str, today: str) -> dict[str, Any] | None:
    """Heute gültige veröffentlichte PDF einer Sprache (versions.py)."""
    from . import versions

    return versions.active_entry(versions.pub_entries((data.get("runtime") or {}).get("guest_pdf"), lang), today)


def _pdf_info(data: dict[str, Any], today: str) -> dict[str, Any]:
    out = {}
    for lang in ("de", "en"):
        e = _active_pdf(data, lang, today)
        if e:  # „Stand“: ab wann diese Fassung gilt
            out[lang] = {"url": f"speisekarte-{lang}.pdf", "date": e["valid_from"]}
    return out


def _menu(request: web.Request) -> dict[str, Any] | None:
    sig = request.app["hass"].data.get(DOMAIN)
    return None if sig is None else sig


async def _html(hass) -> str:
    def load() -> tuple[float, str]:
        mtime = os.path.getmtime(HTML_FILE)
        if _html_cache["mtime"] == mtime:
            return mtime, _html_cache["text"]
        with open(HTML_FILE, encoding="utf-8") as fh:
            return mtime, fh.read()
    mtime, text = await hass.async_add_executor_job(load)
    _html_cache.update(mtime=mtime, text=text)
    return text


_HEADERS = {
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
}


class GuestPageView(HomeAssistantView):
    """HTML-Seite der Gäste-Speisekarte."""

    url = URL_GUEST + "/{key}"
    extra_urls = [URL_GUEST + "/{key}/"]
    name = f"{DOMAIN}:guest_menu"
    requires_auth = False

    async def get(self, request: web.Request, key: str) -> web.Response:
        sig = _menu(request)
        if sig is None or not key_ok(sig.data["settings"], key):
            return web.Response(text="Nicht gefunden", status=404, headers=_HEADERS)
        return web.Response(text=await _html(request.app["hass"]), content_type="text/html",
                            headers={**_HEADERS, "Cache-Control": "no-cache"})


class GuestDataView(HomeAssistantView):
    """Speisekarte als JSON."""

    url = URL_GUEST + "/{key}/menu.json"
    name = f"{DOMAIN}:guest_menu_data"
    requires_auth = False

    async def get(self, request: web.Request, key: str) -> web.Response:
        sig = _menu(request)
        if sig is None or not key_ok(sig.data["settings"], key):
            return web.Response(text="Nicht gefunden", status=404, headers=_HEADERS)
        menu = build_menu(sig.data, dt_util.now())
        menu.pop("_images", None)
        body = json.dumps(menu, ensure_ascii=False, separators=(",", ":")).encode()
        etag = '"' + hashlib.sha1(body).hexdigest()[:20] + '"'
        headers = {**_HEADERS, "ETag": etag, "Cache-Control": "public, max-age=60"}
        if request.headers.get("If-None-Match") == etag:
            return web.Response(status=304, headers=headers)
        return web.Response(body=body, content_type="application/json", charset="utf-8", headers=headers)


class GuestImageView(HomeAssistantView):
    """Fotos der angezeigten Produkte (nur diese, keine anderen Medien)."""

    url = URL_GUEST + "/{key}/img/{name}"
    name = f"{DOMAIN}:guest_menu_img"
    requires_auth = False

    async def get(self, request: web.Request, key: str, name: str) -> web.StreamResponse:
        sig = _menu(request)
        if sig is None or not key_ok(sig.data["settings"], key) or not _NAME_RE.match(name):
            return web.Response(text="Nicht gefunden", status=404, headers=_HEADERS)
        rel = build_menu(sig.data, dt_util.now())["_images"].get(name)
        path = os.path.join(sig.media_dir, rel) if rel else None
        if not path or not await request.app["hass"].async_add_executor_job(os.path.isfile, path):
            return web.Response(text="Nicht gefunden", status=404, headers=_HEADERS)
        headers = {**_HEADERS, "Cache-Control": "public, max-age=86400"}
        if name.lower().endswith(".svg"):  # SVG direkt geöffnet: nichts ausführen, nichts nachladen
            headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; img-src data:"
        return web.FileResponse(path, headers=headers)


class GuestPdfView(HomeAssistantView):
    """Veröffentlichte Speisekarte als PDF (im Druckeditor „Als Gäste-Speisekarte veröffentlichen“)."""

    url = URL_GUEST + "/{key}/speisekarte-{lang}.pdf"
    name = f"{DOMAIN}:guest_menu_pdf"
    requires_auth = False

    async def get(self, request: web.Request, key: str, lang: str) -> web.StreamResponse:
        from . import versions

        sig = _menu(request)
        if sig is None or not key_ok(sig.data["settings"], key) or lang not in versions.LANGS:
            return web.Response(text="Nicht gefunden", status=404, headers=_HEADERS)
        entry = _active_pdf(sig.data, lang, dt_util.now().date().isoformat())
        if not entry:
            return web.Response(text="Nicht gefunden", status=404, headers=_HEADERS)
        path = versions.published_path(sig.base_dir, entry["file"])
        if not await request.app["hass"].async_add_executor_job(os.path.isfile, path):
            return web.Response(text="Nicht gefunden", status=404, headers=_HEADERS)
        name = re.sub(r"[^A-Za-z0-9 ._-]+", "", str(sig.data["settings"].get("restaurant_name") or "")).strip()
        fname = f"Speisekarte {name}".strip() + (" (English)" if lang == "en" else "") + ".pdf"
        return web.FileResponse(path, headers={
            **_HEADERS, "Cache-Control": "no-cache", "Content-Type": "application/pdf",
            "Content-Disposition": f'inline; filename="{fname}"'})


VIEWS = (GuestPageView, GuestDataView, GuestImageView, GuestPdfView)
