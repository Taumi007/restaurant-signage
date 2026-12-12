"""Frontend files served "live": updates of the panel/player JavaScript work without restarting HA.

The files are revalidated by the browser on every load (ETag, Cache-Control: no-cache). A short
hash of the frontend files ("assets") lets open panels and players notice an update; if Python
files changed as well, the update only takes effect after a restart ("restart_needed").
"""
from __future__ import annotations

import hashlib
import json
import mimetypes
import os
import time
from http import HTTPStatus
from typing import Any

from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

from .const import DOMAIN, URL_STATIC

URL_STATIC_LIVE = f"{URL_STATIC}/live"
PKG_DIR = os.path.dirname(__file__)
FRONTEND_DIR = os.path.join(PKG_DIR, "frontend")
_TYPES = {".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png"}
_KEY = f"{DOMAIN}_live"


def _digest(entries: list[tuple[str, int, int]]) -> str:
    return hashlib.sha1(repr(sorted(entries)).encode()).hexdigest()[:10]


def _scan() -> dict[str, str]:
    """Hash of the frontend files, hash of the Python files, version in manifest.json (all on disk)."""
    fe, py = [], []
    for name in os.listdir(FRONTEND_DIR):
        st = os.stat(os.path.join(FRONTEND_DIR, name))
        fe.append((name, st.st_mtime_ns, st.st_size))
    for name in os.listdir(PKG_DIR):
        if name.endswith(".py") or name == "services.yaml":
            st = os.stat(os.path.join(PKG_DIR, name))
            py.append((name, st.st_mtime_ns, st.st_size))
    try:
        with open(os.path.join(PKG_DIR, "manifest.json"), encoding="utf-8") as fh:
            version = json.load(fh).get("version", "")
    except (OSError, ValueError):
        version = ""
    return {"fe": _digest(fe), "py": _digest(py), "version": version}


async def async_setup(hass: HomeAssistant) -> None:
    """Remember the state of the Python files this HA run was started with."""
    scan = await hass.async_add_executor_job(_scan)
    hass.data[_KEY] = {"start_py": scan["py"], "scan": scan, "at": time.monotonic()}


async def async_info(hass: HomeAssistant) -> dict[str, Any]:
    """{assets, restart_needed, disk_version} – rescanned at most every 5 s."""
    st = hass.data.get(_KEY)
    if st is None:
        await async_setup(hass)
        st = hass.data[_KEY]
    if time.monotonic() - st["at"] > 5:
        st["scan"] = await hass.async_add_executor_job(_scan)
        st["at"] = time.monotonic()
    scan = st["scan"]
    restart = scan["py"] != st["start_py"]
    # the token changes with new frontend files AND after a restart with new Python code
    return {"assets": f"{scan['fe']}-{st['start_py']}", "restart_needed": restart, "disk_version": scan["version"]}


def _read(path: str) -> tuple[bytes, str] | None:
    if not os.path.isfile(path):
        return None
    st = os.stat(path)
    with open(path, "rb") as fh:
        return fh.read(), f'"{st.st_mtime_ns:x}-{st.st_size:x}"'


class LiveStaticView(HomeAssistantView):
    """Frontend files without long-term caching (revalidated via ETag)."""

    url = URL_STATIC_LIVE + "/{path:.+}"
    name = f"{DOMAIN}:static_live"
    requires_auth = False

    async def get(self, request: web.Request, path: str) -> web.StreamResponse:
        name = os.path.normpath(path)
        ext = os.path.splitext(name)[1].lower()
        # subfolders (e.g. vendor/) are fine, hidden parts and anything outside frontend/ are not
        parts = name.split(os.sep)
        full = os.path.realpath(os.path.join(FRONTEND_DIR, name))
        if (name.startswith("/") or any(p.startswith(".") for p in parts) or ext not in _TYPES
                or not full.startswith(os.path.realpath(FRONTEND_DIR) + os.sep)):
            return web.Response(status=HTTPStatus.NOT_FOUND)
        res = await request.app["hass"].async_add_executor_job(_read, full)
        if res is None:
            return web.Response(status=HTTPStatus.NOT_FOUND)
        body, etag = res
        headers = {"ETag": etag, "Cache-Control": "no-cache"}
        if request.headers.get("If-None-Match") == etag:
            return web.Response(status=HTTPStatus.NOT_MODIFIED, headers=headers)
        return web.Response(body=body, content_type=_TYPES.get(ext) or mimetypes.guess_type(name)[0], headers=headers)
