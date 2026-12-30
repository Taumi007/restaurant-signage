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

Sound on a Sonos speaker (optional, ``"audio": {"speaker", "url", "format"}`` in POST cast): Home Assistant
saves the speaker's state (``sonos.snapshot`` with its group), plays the PC's endless MP3 stream as radio
stream on it and restores it (``sonos.restore``) when the cast ends in any way, or when a new cast of the
same TV goes elsewhere. Home Assistant never fetches the stream itself; the PC binds its ticket to the IP
of the speaker (the group coordinator, which fetches the stream). GET displays lists the speakers.
"""
from __future__ import annotations

import asyncio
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
MODE = "remotelink_mode"  # switch: TV changes to the slim page ?cast=1 (frees memory) · overlay: over the signage
DEFAULT_PORT = 5980
_URL_RE = re.compile(r"^http://[0-9.]+(?::[0-9]{1,5})?/cast/[A-Za-z0-9_\-./?=&%+~]*$")
_AUDIO_RE = re.compile(r"^http://([0-9.]+)(?::([0-9]{1,5}))?/audio/[A-Za-z0-9_-]{43}\.mp3$")
SONOS_TIMEOUT = 15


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


def valid_audio_url(url: Any) -> bool:
    """http://<private IPv4>[:port]/audio/<43 character ticket>.mp3"""
    if not isinstance(url, str) or len(url) > 200:
        return False
    m = _AUDIO_RE.match(url)
    if not m or (m.group(2) and not 0 < int(m.group(2)) < 65536):
        return False
    return private_ipv4(m.group(1))


def _sonos_speakers(hass) -> list[Any]:
    """The speakers the Sonos integration found (SonosSpeaker objects; empty if it is not set up)."""
    out: list[Any] = []
    for entry in hass.config_entries.async_entries("sonos"):
        data = getattr(entry, "runtime_data", None)
        out.extend((getattr(data, "discovered", None) or {}).values())
    if not out:  # older Home Assistant versions kept it in hass.data
        out.extend((getattr(hass.data.get("sonos"), "discovered", None) or {}).values())
    return out


class RemoteLink:
    """Pairing key and the casts running now."""

    def __init__(self, sig: Signage) -> None:
        self.sig = sig
        self.casts: dict[str, dict[str, Any]] = {}  # display id -> {cid, url, title, since, speaker?}
        self._timers: dict[str, Any] = {}
        self.speaker_owner: dict[str, dict[str, str]] = {}  # coordinator IP -> {display, entity (saved one)}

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
        mode = "overlay" if self.settings.get(MODE) == "overlay" else "switch"
        return {"t": "cast", "cid": cast["cid"], "url": cast["url"], "title": cast["title"], "mode": mode}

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
        if old and old.get("skey"):  # the new cast takes the sound along (async_audio) or gives it back
            cast["skey"], cast["speaker"] = old["skey"], old.get("speaker")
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
        if cast.get("skey"):
            self.sig.hass.async_create_background_task(
                self._release(cast["skey"], display_id), "restaurant_signage_sonos_restore")
        self.sig.hub.send_soon({"t": "cast", "url": None}, display_id)
        self.sig.hass.async_create_background_task(self._tell_observers(display_id), "restaurant_signage_cast")
        _LOGGER.info("RemoteLink: Übertragung auf %s beendet", self._name(display_id))
        self.sig.store.notify()
        return True

    # ------------------------------------------------------------------ Sonos
    def speakers(self) -> list[dict[str, Any]]:
        """Sonos speakers with a media player entity: id (entity id), name, ip (of the group coordinator)."""
        from homeassistant.helpers import entity_registry as er

        hass = self.sig.hass
        reg = er.async_get(hass)
        out = []
        for spk in _sonos_speakers(hass):
            try:
                uid = spk.soco.uid
                coord = spk.coordinator or spk
                ip = coord.soco.ip_address
                name = spk.zone_name
            except AttributeError:
                continue
            entity_id = reg.async_get_entity_id("media_player", "sonos", uid)
            if not entity_id or not private_ipv4(str(ip)):
                continue
            entry = reg.async_get(entity_id)
            state = hass.states.get(entity_id)
            if (entry and entry.disabled_by) or state is None or state.state == "unavailable":
                continue
            out.append({"id": entity_id, "name": name or entity_id, "ip": str(ip)})
        return sorted(out, key=lambda s: s["name"].lower())

    async def async_audio(self, display_id: str, audio: Any) -> dict[str, Any]:
        """Play the PC's sound on a Sonos speaker for the cast of this TV. Errors never stop the picture.

        Ownership goes by Sonos group (IP of its coordinator, ``cast["skey"]``): speakers of one group play
        the same, so a group is saved once and given back once, whichever of its speakers was chosen.
        """
        cast = self.casts.get(display_id)
        if cast is None:
            return {"delivered": False, "message": "Kein Bild auf dem Fernseher."}
        if not isinstance(audio, dict) or not valid_audio_url(audio.get("url")) or audio.get("format", "mp3") != "mp3":
            await self.leave_old(cast, display_id, None)
            return {"delivered": False, "message": "Tonadresse nicht erlaubt (nur http://<private IPv4>:<Port>/audio/<Ticket>.mp3)."}
        speaker = str(audio.get("speaker") or "")
        key = next((s["ip"] for s in self.speakers() if s["id"] == speaker), None)
        if key is None:
            await self.leave_old(cast, display_id, None)
            return {"delivered": False, "message": "Unbekannter oder nicht erreichbarer Sonos-Lautsprecher."}
        await self.leave_old(cast, display_id, key)
        hass = self.sig.hass
        try:
            async with asyncio.timeout(SONOS_TIMEOUT):
                own = self.speaker_owner.get(key)
                if own is None:  # this group plays no cast yet: remember what it played before
                    await hass.services.async_call("sonos", "snapshot", {"entity_id": speaker, "with_group": True},
                                                   blocking=True)
                    own = self.speaker_owner[key] = {"display": display_id, "entity": speaker}
                elif own["display"] != display_id:  # another TV's cast loses its sound to this one
                    other = self.casts.get(own["display"])
                    if other:
                        other.pop("skey", None)
                        other.pop("speaker", None)
                    own["display"] = display_id
                cast["skey"], cast["speaker"] = key, speaker
                # endless stream: as radio stream, else Sonos treats it as a track of unknown length
                uri = "x-rincon-mp3radio://" + audio["url"][len("http://"):]
                await hass.services.async_call("media_player", "play_media", {
                    "entity_id": speaker, "media_content_id": uri, "media_content_type": "music",
                }, blocking=True)
        except Exception as err:  # noqa: BLE001 - any service error: sound fails, picture stays
            _LOGGER.warning("RemoteLink: Ton auf %s nicht möglich: %s", speaker, err)
            if cast.get("skey") == key:
                cast.pop("skey", None)
                cast.pop("speaker", None)
                await self._release(key, display_id)
            return {"delivered": False, "message": "Sonos hat den Ton nicht angenommen."}
        _LOGGER.info("RemoteLink: Ton von %s auf %s", self._name(display_id), speaker)
        return {"delivered": True}

    async def leave_old(self, cast: dict[str, Any], display_id: str, new_key: str | None) -> None:
        """A new cast of the TV sends its sound to another group (or nowhere): give the old one back."""
        old = cast.get("skey")
        if old and old != new_key:
            cast.pop("skey", None)
            cast.pop("speaker", None)
            await self._release(old, display_id)

    async def _release(self, key: str, display_id: str) -> None:
        """Restore the Sonos group if this TV's cast still owns it."""
        own = self.speaker_owner.get(key)
        if own is None or own["display"] != display_id:
            return
        del self.speaker_owner[key]
        speaker = own["entity"]
        hass = self.sig.hass
        try:
            async with asyncio.timeout(SONOS_TIMEOUT):
                await hass.services.async_call("sonos", "restore", {"entity_id": speaker, "with_group": True},
                                               blocking=True)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("RemoteLink: %s nicht wiederhergestellt (%s), stoppe ihn", speaker, err)
            try:
                await hass.services.async_call("media_player", "media_stop", {"entity_id": speaker}, blocking=True)
            except Exception:  # noqa: BLE001
                _LOGGER.warning("RemoteLink: %s lässt sich nicht stoppen", speaker)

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

    async def async_close(self) -> None:
        for timer in self._timers.values():
            timer.cancel()
        self._timers.clear()
        self.casts.clear()
        for key, own in list(self.speaker_owner.items()):
            await self._release(key, own["display"])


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
        return self.json({"v": 1, "displays": out, "speakers": rl.speakers()}, headers={"Cache-Control": "no-store"})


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
        out: dict[str, Any] = {"ok": True, "results": results}
        audio = body.get("audio")
        target = next((r["display"] for r in results if r["delivered"]), None)
        if audio is not None:  # the sound goes with the first TV that shows the picture
            out["audio"] = (await rl.async_audio(target, audio) if target
                            else {"delivered": False, "message": "Kein Fernseher hat das Bild angenommen."})
        else:
            for r in results:  # no sound requested: a speaker of an earlier cast of these TVs is given back
                cast = rl.casts.get(r["display"]) if r["delivered"] else None
                if cast and cast.get("skey"):
                    await rl.leave_old(cast, r["display"], None)
        return self.json(out)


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
