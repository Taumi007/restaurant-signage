"""Back channel to the TVs: one WebSocket per player (``/play/{token}/ws``).

Home Assistant → player
  hello     {signature, message, server, sync}       right after connecting
  sig       {signature}                              content changed – load the playlist again
  msg       {message}                                ticker message changed (or cleared)
  reload    {hard}                                   reload the page (hard: also drop the cached playlist)
  identify  {name, group, seconds}                   show the TV's name in large letters
  cmd       {cmd}                                    next / prev / pause / resume
  watch     {}                                       a phone is watching – post snapshots of the slide shown
  sync      {role, group}                            synchronised group: "leader" drives, "follower" follows
  show      {key, i, n, layout, at, signature}       (followers) show this slide at server time ``at`` (ms)
  pong      {c, s}                                   clock sync: client time sent, server time (ms)
  cast      {cid, url, title} | {url: null}          RemoteLink: PC screen over the signage (also after hello);
                                                     mirrors only get {url: null, note: title}

player → Home Assistant
  ping      {c}                                      clock sync
  status    {screen, slide, playing, ua, version}    every slide change / every 30 s
  cast_end  {cid, reason}                            RemoteLink: the PC screen ended / was refused / timed out
  show      {...}                                    slide announcement: leader -> followers of its group,
                                                     any announcing player -> previews mirroring it
Mirrors (preview in the panel, ``?mirror=1``) connect with ``?observe=1``: they never count as a player, get the
announcements of "their" TV (and of the leader of its synchronised group) and the last one right away. A TV that is
watched like this announces its slides a moment ahead (``observed``), so preview and TV change at the same time.

Players without a working socket keep using the HTTP polls (state, remote long poll); nothing depends on the
socket being there.
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import TYPE_CHECKING, Any

from aiohttp import WSMsgType, web

from homeassistant.core import callback

if TYPE_CHECKING:
    from .core import Signage

_LOGGER = logging.getLogger(__name__)

MAX_MSG = 64 * 1024


def now_ms() -> float:
    return time.time() * 1000


class Client:
    """One connected player page."""

    def __init__(self, ws: web.WebSocketResponse, display_id: str) -> None:
        self.ws = ws
        self.display_id = display_id
        self.connected_at = time.time()
        self.signature: str | None = None
        self.message: Any = None
        self.playing = False  # has slides to show (not black / camera / empty)
        self.role: str | None = None
        self.group: str | None = None
        self.ip: str | None = None
        self.observer = False  # preview mirroring this TV, not a player

    async def send(self, msg: dict[str, Any]) -> bool:
        if self.ws.closed:
            return False
        try:
            await self.ws.send_str(json.dumps(msg, separators=(",", ":")))
            return True
        except (ConnectionError, RuntimeError):  # closing transport
            return False


class PlayerHub:
    """All player sockets, change push, commands and group sync."""

    def __init__(self, sig: Signage) -> None:
        self.sig = sig
        self.clients: list[Client] = []
        self._push_handle: asyncio.TimerHandle | None = None
        self.last_show: dict[str, dict[str, Any]] = {}  # display id -> last slide announcement (for new mirrors)
        self._unsub = sig.store.add_listener(self._changed)

    # ------------------------------------------------------------------ connections
    def connected(self, display_id: str) -> bool:
        return any(c.display_id == display_id and not c.observer and not c.ws.closed for c in self.clients)

    def role_of(self, display_id: str) -> str | None:
        """leader / follower in a synchronised group (None: not synchronised or not connected)."""
        return next((c.role for c in self.clients if c.display_id == display_id and not c.observer and c.role), None)

    def _observers(self, display_ids: set[str]) -> list[Client]:
        return [c for c in self.clients if c.observer and c.display_id in display_ids and not c.ws.closed]

    async def _send_observed(self, display_id: str) -> None:
        """Tell the players of a TV how many previews mirror it (they then announce slides ahead)."""
        n = len(self._observers({display_id}))
        gid = self._sync_group(display_id)
        ids = {display_id}
        if gid:  # mirrors of any group member are served by the leader's announcements
            ids = {d["id"] for d in self.sig.data["displays"] if d.get("group_id") == gid}
            n = len(self._observers(ids))
        for c in self.clients:
            if not c.observer and c.display_id in ids:
                await c.send({"t": "observed", "n": n})

    def _display(self, display_id: str) -> dict[str, Any] | None:
        return next((d for d in self.sig.data["displays"] if d.get("id") == display_id), None)

    def _group_of(self, display_id: str) -> str | None:
        display = self._display(display_id)
        return display.get("group_id") if display else None

    def _sync_group(self, display_id: str) -> str | None:
        """Group id if this TV belongs to a synchronised group."""
        gid = self._group_of(display_id)
        if not gid:
            return None
        group = next((g for g in self.sig.data["groups"] if g.get("id") == gid), None)
        return gid if group and group.get("sync") else None

    async def async_handle(self, request: web.Request, display: dict[str, Any]) -> web.WebSocketResponse:
        ws = web.WebSocketResponse(heartbeat=30, max_msg_size=MAX_MSG)
        await ws.prepare(request)
        client = Client(ws, display["id"])
        client.ip = request.remote
        client.observer = request.query.get("observe") == "1"
        client.signature = self.sig.signature(display)
        client.message = self.sig.current_message(display)
        self.clients.append(client)
        await client.send({
            "t": "hello", "signature": client.signature, "message": client.message, "server": now_ms(),
        })
        if display["id"] in self.sig.remotelink.casts:
            await client.send(self.sig.remotelink.player_msg(display["id"], observer=client.observer))
        if client.observer:
            last = self.last_show.get(display["id"])
            if last:
                await client.send(last)
            await self._send_observed(display["id"])
        else:
            self.sig.touch(display)
            self.sig.store.notify()  # online state changed
        try:
            async for msg in ws:
                if msg.type != WSMsgType.TEXT:
                    if msg.type in (WSMsgType.ERROR, WSMsgType.CLOSE):
                        break
                    continue
                try:
                    data = json.loads(msg.data)
                except ValueError:
                    continue
                if isinstance(data, dict):
                    await self._on_message(client, data)
        finally:
            if client in self.clients:
                self.clients.remove(client)
            if client.observer:
                await self._send_observed(client.display_id)
            else:
                if client.role == "leader":
                    await self._elect(client.group)
                self.sig.store.notify()
        return ws

    async def _on_message(self, client: Client, data: dict[str, Any]) -> None:
        kind = data.get("t")
        if kind == "ping":
            await client.send({"t": "pong", "c": data.get("c"), "s": now_ms()})
            return
        display = self._display(client.display_id)
        if display is None:
            await client.ws.close()
            return
        if client.observer:
            return
        if kind == "status":
            was = client.playing
            client.playing = bool(data.get("playing"))
            info = {
                "screen": str(data.get("screen") or "")[:40],
                "slide": str(data.get("slide") or "")[:80],
                "ua": str(data.get("ua") or "")[:200],
                "ip": client.ip,
                "socket": True,
            }
            self.sig.touch(display, info)
            gid = self._sync_group(client.display_id)
            if gid != client.group or was != client.playing or (gid and client.role is None):
                old = client.group
                client.group = gid
                if old and old != gid:
                    client.role = None
                    await self._elect(old)
                if gid:
                    await self._elect(gid)
                elif client.role:
                    client.role = None
                    await client.send({"t": "sync", "role": None})
                await self._send_observed(client.display_id)
        elif kind == "cast_end":
            self.sig.remotelink.stop(client.display_id, str(data.get("cid") or "") or None)
        elif kind == "show" and client.role != "follower":
            out = {
                "t": "show", "key": data.get("key"), "i": data.get("i"), "n": data.get("n"),
                "layout": data.get("layout"), "at": data.get("at"), "signature": data.get("signature"),
                "duration": data.get("duration"),
            }
            ids = {client.display_id}
            if client.role == "leader" and client.group:
                ids = {d["id"] for d in self.sig.data["displays"] if d.get("group_id") == client.group}
                for other in self.clients:
                    if other is not client and not other.observer and other.group == client.group and other.role == "follower":
                        await other.send(out)
            for did in ids:
                self.last_show[did] = out
            for obs in self._observers(ids):
                await obs.send(out)

    # ------------------------------------------------------------------ sync groups
    async def _elect(self, gid: str | None) -> None:
        """Pick the leader of a synchronised group: the longest connected TV that is playing."""
        if not gid:
            return
        members = [c for c in self.clients if c.group == gid and not c.observer and not c.ws.closed]
        if not members:
            return
        leader = next((c for c in members if c.role == "leader" and c.playing), None)
        if leader is None:
            playing = [c for c in members if c.playing] or members
            leader = min(playing, key=lambda c: c.connected_at)
        for c in members:
            role = "leader" if c is leader else "follower"
            if c.role != role:
                c.role = role
                await c.send({"t": "sync", "role": role, "group": gid})

    async def async_resync(self) -> None:
        """Group settings changed: re-check membership of every player (cheap)."""
        for c in list(self.clients):
            if c.observer:
                continue
            gid = self._sync_group(c.display_id)
            if gid == c.group:
                continue
            old = c.group
            c.group = gid
            c.role = None
            if not gid:
                await c.send({"t": "sync", "role": None})
            await self._elect(old)
            await self._elect(gid)

    # ------------------------------------------------------------------ push changes
    @callback
    def _changed(self) -> None:
        """Store changed: debounce, then tell the players whose playlist or ticker changed."""
        if self._push_handle is None and self.clients:
            self._push_handle = self.sig.hass.loop.call_later(0.4, self._push_now)

    @callback
    def _push_now(self) -> None:
        self._push_handle = None
        self.sig.hass.async_create_background_task(self._async_push(), "restaurant_signage_push")

    async def _async_push(self) -> None:
        await self.async_resync()
        for c in list(self.clients):
            display = self._display(c.display_id)
            if display is None:
                await c.ws.close()
                continue
            signature = self.sig.signature(display)
            if signature != c.signature:
                c.signature = signature
                await c.send({"t": "sig", "signature": signature})
            message = self.sig.current_message(display)
            if message != c.message:
                c.message = message
                await c.send({"t": "msg", "message": message})

    # ------------------------------------------------------------------ commands
    def _targets(self, display_id: str | None = None, group_id: str | None = None) -> list[Client]:
        out = []
        for c in self.clients:
            if c.ws.closed or c.observer:
                continue
            if display_id and c.display_id != display_id:
                continue
            if group_id and self._group_of(c.display_id) != group_id:
                continue
            out.append(c)
        return out

    async def async_send(self, msg: dict[str, Any], display_id: str | None = None, group_id: str | None = None) -> int:
        """Send to the players of one TV / group / all; returns how many got it."""
        n = 0
        for c in self._targets(display_id, group_id):
            if await c.send(msg):
                n += 1
        return n

    def send_soon(self, msg: dict[str, Any], display_id: str | None = None, group_id: str | None = None) -> int:
        """Fire and forget from sync code; returns the number of open sockets addressed."""
        targets = self._targets(display_id, group_id)
        for c in targets:
            self.sig.hass.async_create_background_task(c.send(msg), "restaurant_signage_send")
        return len(targets)

    def remote_target(self, display_id: str) -> str:
        """Next / previous on a synchronised TV goes to the leader of its group."""
        gid = self._sync_group(display_id)
        if gid:
            leader = next((c for c in self.clients if c.group == gid and c.role == "leader" and not c.observer), None)
            if leader:
                return leader.display_id
        return display_id

    async def async_close(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None
        if self._push_handle:
            self._push_handle.cancel()
            self._push_handle = None
        for c in list(self.clients):
            await c.ws.close()
        self.clients.clear()
