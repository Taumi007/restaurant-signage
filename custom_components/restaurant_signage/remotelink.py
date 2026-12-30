"""RemoteLink: show a PC screen on a TV (full screen iframe over the signage).

The RemoteLink app talks to three endpoints with its pairing key (header ``X-RemoteLink-Key``):

  GET  /api/restaurant_signage/remotelink/displays
  POST /api/restaurant_signage/remotelink/cast   {"title", "casts": [{"display", "url"}]}
  POST /api/restaurant_signage/remotelink/stop   {"displays": [id, ...]}

The key is created in the panel (settings, "RemoteLink"), shown once and stored only as SHA-256 hash.
It allows nothing but these three endpoints.

A cast lives in memory only (``RemoteLink.casts``) and goes to the player sockets of the TV
(``{"t": "cast", "cid", "url", "title"}``, end: ``{"t": "cast", "url": null}``), also with each ``hello``
so it survives a reload. Mirrors / previews only get the title, never the URL: the PC binds its ticket
to the first device that opens it. The URL is never logged nor shown in entities.
"""
from __future__ import annotations

import hashlib
import hmac
import ipaddress
import logging
import re
import secrets
import time
from http import HTTPStatus
from typing import TYPE_CHECKING, Any
from urllib.parse import quote, urlsplit

from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import callback

from .const import DOMAIN, URL_API

if TYPE_CHECKING:
    from .core import Signage

_LOGGER = logging.getLogger(__name__)

HEADER = "X-RemoteLink-Key"
KEY_HASH = "remotelink_key_hash"
KEY_CREATED = "remotelink_key_created"
MAX_HOURS = "remotelink_max_hours"
DEFAULT_PORT = 5980
_URL_RE = re.compile(r"^http://[0-9.]+(?::[0-9]{1,5})?/cast/[A-Za-z0-9_\-./?=&%+~]*$")


def _hash(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def private_ipv4(host: str) -> bool:
    """A literal private IPv4 address of the LAN (no loopback, link-local, multicast, 0.0.0.0)."""
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    return (ip.version == 4 and ip.is_private and not ip.is_loopback and not ip.is_link_local
            and not ip.is_multicast and not ip.is_unspecified and str(ip) == host)


def valid_cast_url(url: Any) -> bool:
    """http only, host a private IPv4, path /cast/…, no credentials or fragment."""
    if not isinstance(url, str) or len(url) > 600 or not _URL_RE.match(url):
        return False
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return False
    if parts.username or parts.password or parts.fragment or (port is not None and not 0 < port < 65536):
        return False
    return private_ipv4(parts.hostname or "") and parts.path.startswith("/cast/")


class RemoteLink:
    """Pairing key and the casts running now."""

    def __init__(self, sig: Signage) -> None:
        self.sig = sig
        self.casts: dict[str, dict[str, Any]] = {}  # display id -> {cid, url, title, since}
        self._timers: dict[str, Any] = {}

    # ------------------------------------------------------------------ key
    @property
    def settings(self) -> dict[str, Any]:
        return self.sig.data["settings"]

    def enabled(self) -> bool:
        return bool(self.settings.get(KEY_HASH))

    def new_key(self) -> str:
        key = secrets.token_urlsafe(32)  # 32 bytes -> 43 characters
        self.settings[KEY_HASH] = _hash(key)
        self.settings[KEY_CREATED] = time.time()
        self.sig.store.save()
        return key

    def disable(self) -> None:
        self.settings.pop(KEY_HASH, None)
        self.settings.pop(KEY_CREATED, None)
        self.sig.store.save()
        for did in list(self.casts):
            self.stop(did)

    def check(self, key: str | None) -> bool:
        stored = self.settings.get(KEY_HASH)
        if not stored or not key:
            return False
        return hmac.compare_digest(_hash(key), str(stored))

    def info(self) -> dict[str, Any]:
        return {"enabled": self.enabled(), "created": self.settings.get(KEY_CREATED)}

    # ------------------------------------------------------------------ casts
    def public(self, display_id: str) -> dict[str, Any] | None:
        cast = self.casts.get(display_id)
        return {"title": cast["title"], "since": cast["since"]} if cast else None

    def player_msg(self, display_id: str, observer: bool = False) -> dict[str, Any]:
        """Socket message for a player (with URL) or a mirror (title only)."""
        cast = self.casts.get(display_id)
        if cast is None:
            return {"t": "cast", "url": None}
        if observer:
            return {"t": "cast", "url": None, "note": cast["title"]}
        return {"t": "cast", "cid": cast["cid"], "url": cast["url"], "title": cast["title"]}

    async def async_cast(self, display_id: str, url: str, title: str) -> bool:
        """Show the URL on the TV; False if no player is connected (then nothing is kept)."""
        hub = self.sig.hub
        if not hub.connected(display_id):
            return False
        cast = {"cid": secrets.token_hex(6), "url": url, "title": title, "since": int(time.time())}
        old = self.casts.get(display_id)
        self.casts[display_id] = cast
        if await hub.async_send(self.player_msg(display_id), display_id) == 0:
            if old:
                self.casts[display_id] = old
            else:
                self.casts.pop(display_id, None)
            return False
        await self._tell_observers(display_id)
        self._arm(display_id)
        _LOGGER.info("RemoteLink: „%s“ auf %s", title, self._name(display_id))
        self.sig.store.notify()
        return True

    @callback
    def stop(self, display_id: str, cid: str | None = None) -> bool:
        """End the cast of a TV (only that cast if cid is given). Returns whether one ran."""
        cast = self.casts.get(display_id)
        if cast is None or (cid and cast["cid"] != cid):
            return False
        self.casts.pop(display_id, None)
        timer = self._timers.pop(display_id, None)
        if timer:
            timer.cancel()
        self.sig.hub.send_soon({"t": "cast", "url": None}, display_id)
        self.sig.hass.async_create_background_task(self._tell_observers(display_id), "restaurant_signage_cast")
        _LOGGER.info("RemoteLink: Übertragung auf %s beendet", self._name(display_id))
        self.sig.store.notify()
        return True

    async def _tell_observers(self, display_id: str) -> None:
        msg = self.player_msg(display_id, observer=True)
        for c in self.sig.hub.clients:
            if c.observer and c.display_id == display_id and not c.ws.closed:
                await c.send(msg)

    def _arm(self, display_id: str) -> None:
        """Maximum duration (settings, hours; 0 = none)."""
        timer = self._timers.pop(display_id, None)
        if timer:
            timer.cancel()
        try:
            hours = float(self.settings.get(MAX_HOURS, 4) or 0)
        except (TypeError, ValueError):
            hours = 4
        if hours > 0:
            cid = self.casts[display_id]["cid"]
            self._timers[display_id] = self.sig.hass.loop.call_later(hours * 3600, self.stop, display_id, cid)

    def _name(self, display_id: str) -> str:
        display = self.sig.store.get("displays", display_id)
        return display.get("name", display_id) if display else display_id

    def close(self) -> None:
        for timer in self._timers.values():
            timer.cancel()
        self._timers.clear()
        self.casts.clear()


def ask_url(host: str, port: int, name: str) -> str:
    """URL of the PC that asks its user first (service cast_pc, no ticket)."""
    return f"http://{host}:{port}/cast/ask?name={quote(name, safe='')}"


# ====================================================================== HTTP


def _rl(request: web.Request) -> RemoteLink:
    return request.app["hass"].data[DOMAIN].remotelink


class _KeyView(HomeAssistantView):
    requires_auth = False
    cors_allowed = False

    def _denied(self, request: web.Request) -> web.Response | None:
        rl = _rl(request)
        if not rl.enabled():
            return self.json({"ok": False, "message": "RemoteLink ist in der Signage abgeschaltet."}, HTTPStatus.FORBIDDEN)
        if not rl.check(request.headers.get(HEADER)):
            return self.json({"ok": False, "message": "Schlüssel nicht angenommen."}, HTTPStatus.UNAUTHORIZED)
        return None

    async def _body(self, request: web.Request) -> dict[str, Any] | None:
        try:
            body = await request.json()
        except ValueError:
            return None
        return body if isinstance(body, dict) else None


class DisplaysView(_KeyView):
    url = URL_API + "/remotelink/displays"
    name = f"api:{DOMAIN}:remotelink_displays"

    async def get(self, request: web.Request) -> web.Response:
        if (denied := self._denied(request)) is not None:
            return denied
        rl = _rl(request)
        sig = rl.sig
        groups = {g.get("id"): g.get("name", "") for g in sig.data["groups"]}
        out = [{
            "id": d["id"],
            "name": d.get("name", ""),
            "group": groups.get(d.get("group_id"), ""),
            "online": sig.hub.connected(d["id"]),
            "cast": rl.public(d["id"]),
        } for d in sig.data["displays"]]
        return self.json({"v": 1, "displays": out}, headers={"Cache-Control": "no-store"})


class CastView(_KeyView):
    url = URL_API + "/remotelink/cast"
    name = f"api:{DOMAIN}:remotelink_cast"

    async def post(self, request: web.Request) -> web.Response:
        if (denied := self._denied(request)) is not None:
            return denied
        rl = _rl(request)
        body = await self._body(request)
        casts = body.get("casts") if body else None
        if not isinstance(casts, list) or not casts or len(casts) > 50:
            return self.json({"ok": False, "message": "Keine Fernseher angegeben."}, HTTPStatus.BAD_REQUEST)
        title = str(body.get("title") or "PC")[:80]
        for c in casts:
            if not isinstance(c, dict) or rl.sig.store.get("displays", str(c.get("display"))) is None:
                return self.json({"ok": False, "message": "Unbekannter Fernseher."}, HTTPStatus.BAD_REQUEST)
            if not valid_cast_url(c.get("url")):
                return self.json({"ok": False, "message": "Adresse nicht erlaubt (nur http://<private IPv4>:<Port>/cast/…)."},
                                 HTTPStatus.BAD_REQUEST)
        results = []
        for c in casts:
            did = str(c["display"])
            results.append({"display": did, "delivered": await rl.async_cast(did, c["url"], title)})
        return self.json({"ok": True, "results": results})


class StopView(_KeyView):
    url = URL_API + "/remotelink/stop"
    name = f"api:{DOMAIN}:remotelink_stop"

    async def post(self, request: web.Request) -> web.Response:
        if (denied := self._denied(request)) is not None:
            return denied
        rl = _rl(request)
        body = await self._body(request)
        ids = body.get("displays") if body else None
        if not isinstance(ids, list):
            return self.json({"ok": False, "message": "Keine Fernseher angegeben."}, HTTPStatus.BAD_REQUEST)
        for did in ids[:50]:
            rl.stop(str(did))
        return self.json({"ok": True})


VIEWS = (DisplaysView, CastView, StopView)
