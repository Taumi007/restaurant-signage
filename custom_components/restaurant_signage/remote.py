"""Remote control of single TVs from the phone: previous / next slide and a live view of the current slide.

The player keeps one long-poll request open (``/play/{token}/remote``); commands from the phone wake it up
immediately. While a phone is watching, the player posts a small JPEG of the slide shown (``/play/{token}/now``).
"""
from __future__ import annotations

import asyncio
import time
from typing import Any

WATCH_SECONDS = 15  # a phone that stopped asking is no longer watching after this
WAIT_SECONDS = 25   # long-poll timeout (the player asks again right away)
MAX_IMAGE = 1_500_000  # data URL size limit of a snapshot


class Remote:
    """Per display: command queue, watch flag, last snapshot."""

    def __init__(self) -> None:
        self._state: dict[str, dict[str, Any]] = {}
        # set by the hub: deliver over the player socket when open (returns the number of sockets reached)
        self.on_send = None
        # synchronised groups: next / prev of any member goes to the group leader
        self.route = None

    def _st(self, display_id: str) -> dict[str, Any]:
        st = self._state.get(display_id)
        if st is None:
            st = {"seq": 0, "cmds": [], "event": asyncio.Event(), "watch": 0.0, "now": None}
            self._state[display_id] = st
        return st

    def _wake(self, st: dict[str, Any]) -> None:
        st["event"].set()
        st["event"] = asyncio.Event()

    def command(self, display_id: str, cmd: str) -> None:
        """Queue "next" / "prev" for one display (over the socket when the player has one open)."""
        st = self._st(display_id)
        st["seq"] += 1
        if not (self.on_send and self.on_send({"t": "cmd", "cmd": cmd}, display_id)):
            st["cmds"] = [*st["cmds"], (st["seq"], cmd)][-20:]
        st["watch"] = max(st["watch"], time.time() + WATCH_SECONDS)
        self._send_watch(display_id, st)
        self._wake(st)

    def _send_watch(self, display_id: str, st: dict[str, Any]) -> None:
        """Tell a socket-connected player that a phone watches (at most every 5 s)."""
        if self.on_send and time.time() - st.get("watch_sent", 0) > 5:
            st["watch_sent"] = time.time()
            self.on_send({"t": "watch"}, display_id)

    def watch(self, display_id: str) -> dict[str, Any] | None:
        """A phone looks at this display: keep snapshots coming, return the last one."""
        st = self._st(display_id)
        started = time.time() >= st["watch"]
        st["watch"] = time.time() + WATCH_SECONDS
        if started:
            st["watch_sent"] = 0
            self._wake(st)
        self._send_watch(display_id, st)  # player sends a snapshot of the slide shown now
        return st["now"]

    def watching(self, display_id: str) -> bool:
        return time.time() < self._st(display_id)["watch"]

    async def async_wait(self, display_id: str, since: int) -> dict[str, Any]:
        """Long poll of the player: new commands after ``since`` (or the timeout)."""
        st = self._st(display_id)
        was_watching = self.watching(display_id)
        if since >= 0 and since >= st["seq"]:
            event = st["event"]
            try:
                await asyncio.wait_for(event.wait(), WAIT_SECONDS)
            except TimeoutError:
                pass
        cmds = [c for s, c in st["cmds"] if since >= 0 and s > since]
        return {"seq": st["seq"], "cmds": cmds, "watch": self.watching(display_id) or was_watching}

    def set_now(self, display_id: str, data: dict[str, Any]) -> None:
        image = data.get("image")
        if not isinstance(image, str) or not image.startswith("data:image/") or len(image) > MAX_IMAGE:
            image = None
        info = data.get("info") if isinstance(data.get("info"), dict) else {}
        self._st(display_id)["now"] = {"image": image, "info": info, "at": time.time()}
