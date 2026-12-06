"""Automatic backups: the complete export as ZIP into a folder (e.g. /share/signage-backups), with rotation.

settings: backup_enabled, backup_every (days: 1, 7, 30), backup_time "HH:MM", backup_dir, backup_keep,
          backup_media, backup_originals, backup_notify (on failure to all notification recipients)
runtime["backup"]: {last_ok, last_try, last_error, last_path, last_bytes}
"""

from __future__ import annotations

import logging
import os
import time
from datetime import datetime
from typing import Any

from homeassistant.util import dt as dt_util

from . import engine

_LOGGER = logging.getLogger(__name__)
PREFIX = "signage-auto-"


def _rotate(directory: str, keep: int) -> list[str]:
    files = sorted(f for f in os.listdir(directory) if f.startswith(PREFIX) and f.endswith(".zip"))
    removed = []
    for name in files[:-keep] if keep > 0 else []:
        try:
            os.remove(os.path.join(directory, name))
            removed.append(name)
        except OSError:
            pass
    return removed


def _list(directory: str) -> list[dict[str, Any]]:
    if not os.path.isdir(directory):
        return []
    out = []
    for name in sorted((f for f in os.listdir(directory) if f.startswith(PREFIX) and f.endswith(".zip")), reverse=True):
        st = os.stat(os.path.join(directory, name))
        out.append({"name": name, "bytes": st.st_size, "time": st.st_mtime})
    return out


class Backup:
    """Runs the scheduled export (checked by the scheduler tick)."""

    def __init__(self, sig) -> None:
        self.sig = sig
        self.hass = sig.hass
        self.running = False

    @property
    def settings(self) -> dict[str, Any]:
        return self.sig.data["settings"]

    @property
    def state(self) -> dict[str, Any]:
        return self.sig.data["runtime"].setdefault("backup", {})

    def directory(self) -> str:
        from . import tools

        return tools.resolve_path(self.hass.config.config_dir, self.settings.get("backup_dir") or "/share/signage-backups")

    def due(self, now: datetime) -> bool:
        if not self.settings.get("backup_enabled") or self.running:
            return False
        m = engine.parse_hm(self.settings.get("backup_time") or "03:30") or 0
        at = now.replace(hour=m // 60, minute=m % 60, second=0, microsecond=0)
        if now < at:
            return False
        last_try = self.state.get("last_try")
        if last_try and datetime.fromtimestamp(last_try, now.tzinfo).date() == now.date():
            return False  # at most one attempt per day (a failure is retried tomorrow)
        every = max(1, int(self.settings.get("backup_every") or 7))
        last_ok = self.state.get("last_ok")
        return not last_ok or time.time() - last_ok >= every * 86400 - 12 * 3600

    async def async_run(self) -> dict[str, Any]:
        """Write a backup now (also used by the "Jetzt sichern" button)."""
        from .api import export_json, write_export

        if self.running:
            raise ValueError("Es läuft bereits eine Sicherung")
        self.running = True
        st = self.state
        st["last_try"] = time.time()
        try:
            directory = await self.hass.async_add_executor_job(self.directory)
            path = os.path.join(directory, f"{PREFIX}{dt_util.now().strftime('%Y%m%d-%H%M%S')}.zip")
            media = self.settings.get("backup_media", True)
            res = await self.hass.async_add_executor_job(
                write_export, self.sig, export_json(self.sig), path, media, media and self.settings.get("backup_originals", False))
            removed = await self.hass.async_add_executor_job(_rotate, directory, int(self.settings.get("backup_keep") or 0))
            st.update({"last_ok": time.time(), "last_error": "", "last_path": path, "last_bytes": res.get("bytes", 0)})
            _LOGGER.info("Automatische Sicherung: %s (%.1f MB), %s alte entfernt", path, res.get("bytes", 0) / 1e6, len(removed))
            return {"path": path, "bytes": res.get("bytes", 0), "files": res.get("files", 0), "removed": removed}
        except Exception as err:  # noqa: BLE001
            st["last_error"] = str(err)
            _LOGGER.warning("Automatische Sicherung fehlgeschlagen: %s", err)
            if self.settings.get("backup_notify", True):
                await self._notify_failure(str(err))
            raise
        finally:
            self.running = False
            self.sig.store.save(bump=False)

    async def _notify_failure(self, error: str) -> None:
        targets = [t for t in self.settings.get("notify_targets") or [] if t.get("service")]
        for target in targets:
            try:
                await self.sig.notifier.async_send_to(target, "Signage-Sicherung fehlgeschlagen", error, {"tag": "rs_backup"})
            except Exception:  # noqa: BLE001
                pass
        if not targets:
            await self.hass.services.async_call("persistent_notification", "create", {
                "title": "Restaurant Signage: Sicherung fehlgeschlagen", "message": error, "notification_id": "restaurant_signage_backup"})

    async def async_tick(self, now: datetime) -> None:
        if self.due(now):
            try:
                await self.async_run()
            except Exception:  # noqa: BLE001
                pass

    async def async_list(self) -> list[dict[str, Any]]:
        try:
            directory = await self.hass.async_add_executor_job(self.directory)
        except ValueError:
            return []
        return await self.hass.async_add_executor_job(_list, directory)
