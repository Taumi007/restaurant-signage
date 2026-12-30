"""Runtime object: storage, power control, scheduling, player state."""

from __future__ import annotations

import logging
import os
import random
import shutil
import time
from datetime import datetime, timedelta
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.util import dt as dt_util

from . import engine
from .const import MEDIA_DIR, URL_MEDIA, URL_PLAYER
from .storage import SignageStore

_LOGGER = logging.getLogger(__name__)


class Signage:
    """Everything the integration needs at runtime."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.store = SignageStore(hass)
        self.base_dir = hass.config.path(MEDIA_DIR)
        # Bilder, Originale, Schriften, Videos: unter .cache, das Home Assistant nicht ins Backup nimmt.
        # Gesichert werden sie von der eigenen Sicherung (backup.py), fehlende Dateien holt sie zurück.
        self.file_dir = hass.config.path(".cache", MEDIA_DIR)
        self.media_dir = os.path.join(self.file_dir, "media")
        self.original_dir = os.path.join(self.file_dir, "originals")
        self.font_dir = os.path.join(self.media_dir, "fonts")
        self.last_seen: dict[str, float] = {}
        self.player_info: dict[str, dict[str, Any]] = {}
        self.reload_counter = 0
        from .remote import Remote

        self.remote = Remote()
        from .hub import PlayerHub

        self.hub = PlayerHub(self)
        self.remote.on_send = self.hub.send_soon
        from .remotelink import RemoteLink

        self.remotelink = RemoteLink(self)
        self.reload_groups: dict[str, int] = {}
        self.reload_displays: dict[str, int] = {}
        # ticker messages: "*" = all TVs, otherwise per group id (a group message wins over "*")
        self.messages: dict[str, dict[str, Any]] = {}
        self._desired: dict[str, bool | None] = {}
        self._price_day = None
        self._unsub_tick = None
        self.preview_image: bytes | None = None
        self.preview_entity_id = "camera.restaurant_signage_vorschau"
        from .notify import Notifier

        self.notifier = Notifier(hass, self)
        from .backup import Backup

        self.backup = Backup(self)

    # ------------------------------------------------------------------ setup
    async def async_setup(self) -> None:
        """Load data and start scheduler."""
        await self.store.async_load()
        runtime = self.data["runtime"]
        self.messages = dict(runtime.get("messages") or {})
        old = runtime.pop("message", None)  # migrate the single message of older versions
        if old and old.get("text"):
            for key in old.get("groups") or ["*"]:
                self.messages.setdefault(key, {"text": old["text"], "until": old.get("until")})

        def _mkdirs() -> None:
            for sub in ("media", "originals"):  # Umzug aus /config/restaurant_signage (bis 1.30.0b42)
                moved = _move_tree(os.path.join(self.base_dir, sub), os.path.join(self.file_dir, sub))
                if moved:
                    _LOGGER.info("%s Dateien nach %s verschoben", moved, os.path.join(self.file_dir, sub))
            for directory in (self.media_dir, self.original_dir, self.font_dir):
                os.makedirs(directory, exist_ok=True)
            # alter Zwischenspeicher für Exporte (lag bis 1.30.0b42 in .storage und damit im HA-Backup)
            shutil.rmtree(self.hass.config.path(".storage", "restaurant_signage_export"), ignore_errors=True)

        await self.hass.async_add_executor_job(_mkdirs)
        now = dt_util.now()
        self.data["runtime"].setdefault("power_displays", {})
        for group in self.data["groups"]:
            desired = engine.group_desired_power(self.data, group, now)
            power = self.data["runtime"]["power"]
            if group["id"] not in power:
                power[group["id"]] = bool(desired) if desired is not None else True
        for display in self.data["displays"]:
            self._desired[display["id"]] = engine.display_desired_power(self.data, display, now)
        self._unsub_tick = async_track_time_interval(self.hass, self._async_tick, timedelta(seconds=30))
        self.hass.async_create_background_task(self.async_ensure_thumbs(), "restaurant_signage_thumbs")

    async def async_ensure_thumbs(self) -> None:
        """After start / import: fetch missing files from the backup, re-create optimized images, thumbnails."""
        await self.async_check_files()

    async def async_check_files(self, fetch: bool = True) -> None:
        from . import media as media_util

        if fetch:
            try:
                await self.backup.async_fetch_missing()
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Fehlende Dateien aus der Sicherung holen")

        def lacking() -> list[dict[str, Any]]:
            return [dict(m) for m in self.data["media"] if m.get("kind") != "video" and m.get("original")
                    and not (m.get("optimized") and os.path.isfile(os.path.join(self.media_dir, m["optimized"])))
                    and os.path.isfile(os.path.join(self.original_dir, m["original"]))]

        todo = await self.hass.async_add_executor_job(lacking)
        for obj in todo:
            await self.async_media_restored(obj)
        if todo:
            _LOGGER.info("%s optimierte Bilder aus den Originalen neu erzeugt", len(todo))
            self.reload_players()
        names = [m.get("optimized") for m in self.data["media"] if m.get("optimized")]
        created = await self.hass.async_add_executor_job(media_util.ensure_thumbs, self.media_dir, names)
        if created:
            _LOGGER.info("%s Vorschaubilder erzeugt", created)
        await self.async_clean_media()

    def _media_keep(self) -> set[str]:
        """Files in the media folder that are still needed (active media, videos in the trash)."""
        objs = list(self.data["media"]) + [
            (t.get("obj") or {}) for t in self.data.get("trash", []) if t.get("coll") == "media"
            and (t.get("obj") or {}).get("kind") == "video"]
        return {n for o in objs for n in (o.get("optimized"), o.get("poster")) if n}

    async def async_clean_media(self) -> int:
        """Delete optimized images / thumbnails that no media entry uses any more."""
        from . import media as media_util

        removed = await self.hass.async_add_executor_job(media_util.remove_orphans, self.media_dir, self._media_keep())
        if removed:
            _LOGGER.info("%s verwaiste optimierte Mediendateien gelöscht", removed)
        return removed

    async def async_media_deleted(self, objs: list[dict[str, Any]]) -> None:
        """A deleted image keeps only its original (for restoring); the optimized file goes right away."""
        from . import media as media_util

        names = [o.get("optimized") for o in objs if o.get("kind") != "video" and o.get("original")]
        names += [h for o in objs if o.get("kind") != "video" for h in o.get("history", [])]
        if names:
            await self.hass.async_add_executor_job(media_util.remove_files, self.media_dir, names)

    async def async_media_restored(self, obj: dict[str, Any]) -> None:
        """Re-create the optimized image of a restored media entry from its original."""
        from . import media as media_util

        if obj.get("kind") == "video" or not obj.get("original"):
            return
        if obj.get("optimized") and os.path.isfile(os.path.join(self.media_dir, obj["optimized"])):
            return
        if str(obj.get("original")).lower().endswith(".svg"):  # Vektorgrafik: einfach zurückkopieren
            import shutil

            await self.hass.async_add_executor_job(
                shutil.copyfile, os.path.join(self.original_dir, obj["original"]), os.path.join(self.media_dir, obj["original"]))
            entry = self.store.get("media", obj.get("id"))
            if entry is not None:
                entry["optimized"] = obj["original"]
                self.store.save()
            return
        settings = self.data["settings"]
        try:
            res = await self.hass.async_add_executor_job(
                media_util.process_image, os.path.join(self.original_dir, obj["original"]), self.media_dir,
                obj.get("edit") or {}, int(settings.get("image_max_long_edge", 3840)), int(settings.get("image_quality", 82)),
            )
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Bild %s konnte nicht wiederhergestellt werden: %s", obj.get("name"), err)
            return
        entry = self.store.get("media", obj.get("id"))
        if entry is not None:
            entry.update({"optimized": res["file"], "width": res["width"], "height": res["height"], "bytes": res["bytes"]})
            self.store.save()

    async def async_unload(self) -> None:
        """Stop timers and persist data."""
        if self._unsub_tick:
            self._unsub_tick()
        await self.remotelink.async_close()
        await self.hub.async_close()
        await self.store.async_save_now()

    @property
    def data(self) -> dict[str, Any]:
        """Shortcut to the stored data."""
        return self.store.data

    @callback
    def add_listener(self, cb):
        """Subscribe to changes."""
        return self.store.add_listener(cb)

    # ------------------------------------------------------------------ helpers
    def display_by_token(self, token: str) -> dict[str, Any] | None:
        """Find display by its secret token."""
        return next((d for d in self.data["displays"] if d.get("token") == token), None)

    def display_url(self, display: dict[str, Any]) -> str:
        """Public player URL of a display."""
        base = (self.data["settings"].get("base_url") or "").rstrip("/")
        if not base:
            try:
                from homeassistant.helpers.network import get_url

                base = get_url(self.hass, prefer_external=False, allow_cloud=False)
            except Exception:  # noqa: BLE001
                base = ""
        return f"{base}{URL_PLAYER}/{display['token']}"

    def group_power(self, group_id: str | None) -> bool:
        """Current (logical) power state of a group: on if any of its TVs is on."""
        if not group_id:
            return True
        displays = [d for d in self.data["displays"] if d.get("group_id") == group_id]
        if displays:
            return any(self.display_power(d) for d in displays)
        return bool(self.data["runtime"]["power"].get(group_id, True))

    def display_power(self, display: dict[str, Any]) -> bool:
        """Current (logical) power state of one TV (falls back to its group's state)."""
        per = self.data["runtime"].get("power_displays") or {}
        if display.get("id") in per:
            return bool(per[display["id"]])
        gid = display.get("group_id")
        return bool(self.data["runtime"]["power"].get(gid, True)) if gid else True

    def is_online(self, display_id: str) -> bool:
        """Player connected (socket) or polled recently."""
        if self.hub.connected(display_id):
            return True
        interval = float(self.data["settings"].get("poll_interval", 20))
        last = self.last_seen.get(display_id)
        return last is not None and time.time() - last < max(90, interval * 4)

    def playlist(
        self, display: dict[str, Any], at: datetime | None = None, manual: bool = True, seed: str | None = None
    ) -> dict[str, Any]:
        """Resolve playlist for a display right now (or, for the preview, at another time)."""
        if at is None:
            result = engine.build_playlist(
                self.data, display, dt_util.now(), URL_MEDIA, power_on=self.display_power(display)
            )
        else:
            # preview ("time machine"): never blank because of the power state, but report it
            # a seed makes shuffle / insertions repeatable: gallery and preview player show the same order
            rng = random.Random(seed) if seed else None
            result = engine.build_playlist(self.data, display, at, URL_MEDIA, rng=rng, power_on=None, manual=manual)
            result["preview"] = {
                "at": at.isoformat(), "open": engine.is_open(self.data["settings"], at),
                "power": engine.display_desired_power(self.data, display, at),
                "opening": engine.opening_text(self.data["settings"], at.date()),
            }
        result["fonts"] = [
            {"family": f.get("family"), "url": f"{URL_MEDIA}/fonts/{f.get('file')}",
             "weight": f.get("weight", "normal"), "style": f.get("style", "normal")}
            for f in self.data["fonts"]
        ]
        settings = self.data["settings"]
        result["settings"] = {
            "transition_duration": settings.get("transition_duration", 1.2),
            "poll_interval": settings.get("poll_interval", 20),
            "ticker_style": settings.get("ticker_style"),
            "restaurant_name": settings.get("restaurant_name"),
        }
        result["signature"] = self.signature(display)
        return result

    def signature(self, display: dict[str, Any]) -> str:
        """Signature to detect playlist changes."""
        extra = f"{self.display_power(display)}"
        return engine.playlist_signature(self.data, display, dt_util.now(), extra)

    def _purge_messages(self) -> None:
        now = time.time()
        for key in [k for k, m in self.messages.items() if m.get("until") and now > m["until"]]:
            del self.messages[key]

    @property
    def message(self) -> dict[str, Any] | None:
        """Message for all TVs (compatibility)."""
        return self.messages.get("*")

    def current_message(self, display: dict[str, Any]) -> dict[str, Any] | None:
        """Active ticker message for this display (its group's message, else the one for all)."""
        self._purge_messages()
        msg = self.messages.get(display.get("group_id") or "") or self.messages.get("*")
        if not msg:
            return None
        return {"text": msg.get("text", ""), "style": msg.get("style")}

    @callback
    def touch(self, display: dict[str, Any], info: dict[str, Any] | None = None) -> None:
        """Remember that a player has been seen."""
        was_online = self.is_online(display["id"])
        self.last_seen[display["id"]] = time.time()
        if info:
            self.player_info[display["id"]] = info
        if not was_online:
            self.store.notify()

    @callback
    def set_preview(self, data: bytes) -> None:
        """Set the image shown by the preview camera."""
        self.preview_image = data
        self.store.notify()

    # ------------------------------------------------------------------ media
    async def async_add_media(
        self, content: bytes, filename: str, name: str, kind: str = "image", tags: str = "", save: bool = True
    ) -> dict[str, Any]:
        """Store an image as original + optimized WebP and create a media entry."""
        from . import media as media_util
        from .storage import new_id

        ext = os.path.splitext(filename)[1].lower() or ".png"
        if ext == ".svg":
            return await self._async_add_svg(content, filename, name, kind, tags, save)
        original = f"{new_id()}{ext}"
        orig_path = os.path.join(self.original_dir, original)
        await self.hass.async_add_executor_job(media_util.write_file, orig_path, content)
        settings = self.data["settings"]
        try:
            orig_w, orig_h = await self.hass.async_add_executor_job(media_util.image_size, orig_path)
            res = await self.hass.async_add_executor_job(
                media_util.process_image, orig_path, self.media_dir, {},
                int(settings.get("image_max_long_edge", 3840)), int(settings.get("image_quality", 82)),
            )
        except Exception as err:  # noqa: BLE001
            await self.hass.async_add_executor_job(media_util.remove_files, self.original_dir, [original])
            raise ValueError(f"Bild konnte nicht gelesen werden ({filename}): {err}") from err
        return self.store.upsert("media", {
            "name": name, "kind": kind, "filename": filename, "original": original,
            "orig_width": orig_w, "orig_height": orig_h, "orig_bytes": len(content),
            "optimized": res["file"], "width": res["width"], "height": res["height"],
            "bytes": res["bytes"], "edit": {}, "tags": tags,
        }, save=save)

    async def _async_add_svg(
        self, content: bytes, filename: str, name: str, kind: str, tags: str, save: bool
    ) -> dict[str, Any]:
        """Vektorgrafik (Logo): bereinigt speichern, bleibt Vektor (kein WebP, kein Vorschaubild)."""
        from . import media as media_util
        from .storage import new_id

        clean, w, h = await self.hass.async_add_executor_job(media_util.sanitize_svg, content)
        file = f"{new_id()}.svg"

        def write() -> None:
            media_util.write_file(os.path.join(self.original_dir, file), clean)
            media_util.write_file(os.path.join(self.media_dir, file), clean)

        await self.hass.async_add_executor_job(write)
        return self.store.upsert("media", {
            "name": name, "kind": kind, "filename": filename, "original": file,
            "orig_width": w, "orig_height": h, "orig_bytes": len(content),
            "optimized": file, "width": w, "height": h, "bytes": len(clean),
            "edit": {}, "tags": tags, "vector": True,
        }, save=save)

    async def async_add_video(
        self, file: str, filename: str, name: str, size: int, meta: dict[str, Any], poster: bytes | None, tags: str = ""
    ) -> dict[str, Any]:
        """Register a video already written to the media dir (file) with its poster frame from the browser."""
        from . import media as media_util

        def num(k: str) -> float:
            try:
                return max(0.0, float(meta.get(k) or 0))
            except (TypeError, ValueError):
                return 0.0

        poster_bytes = 0
        if poster:
            try:
                poster_bytes = await self.hass.async_add_executor_job(media_util.save_poster, self.media_dir, file, poster)
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("Standbild für %s konnte nicht gespeichert werden: %s", filename, err)
        return self.store.upsert("media", {
            "name": name, "kind": "video", "filename": filename, "original": "",
            "optimized": file, "poster": media_util.poster_name(file) if poster_bytes else "",
            "width": int(num("width")), "height": int(num("height")), "duration": round(num("duration"), 2),
            "bytes": size, "orig_bytes": size, "edit": {}, "tags": tags,
        })

    # ------------------------------------------------------------------ trash
    async def async_purge_trash(self, trash_ids: list[str] | None = None, older_than: float | None = None) -> int:
        """Delete trash entries for good, including their media/font files."""
        from . import media as media_util

        gone = self.store.trash_take(trash_ids, older_than)
        for entry in gone:
            obj = entry.get("obj") or {}
            if entry.get("coll") == "media":
                await self.hass.async_add_executor_job(
                    media_util.remove_files, self.media_dir, [obj.get("optimized"), obj.get("poster"), *obj.get("history", [])])
                await self.hass.async_add_executor_job(media_util.remove_files, self.original_dir, [obj.get("original")])
            elif entry.get("coll") == "fonts":
                await self.hass.async_add_executor_job(media_util.remove_files, self.font_dir, [obj.get("file")])
        return len(gone)

    # ------------------------------------------------------------------ actions
    @callback
    def reload_players(self, group_id: str | None = None, display_id: str | None = None, hard: bool = False) -> int:
        """Reload the player pages (of one TV, one group, or all).

        Connected players get the command over their socket at once; the others see a changed reload mark at their
        next state poll and reload then. Returns the number of players reached directly.
        """
        reached = self.hub.send_soon({"t": "reload", "hard": hard}, display_id, group_id)
        # TVs without an open socket (page hung, old player code): the device's own "reload web page" button
        for display in self.data["displays"]:
            if display_id and display.get("id") != display_id:
                continue
            if group_id and display.get("group_id") != group_id:
                continue
            if self.hub.connected(display["id"]):
                continue
            button = self.reload_button(display)
            if button:
                reached += 1
                self.hass.async_create_task(self._async_press(button, display))
        if display_id:
            self.reload_displays[display_id] = self.reload_displays.get(display_id, 0) + 1
        elif group_id:
            self.reload_groups[group_id] = self.reload_groups.get(group_id, 0) + 1
        else:
            self.reload_counter += 1
        self.store.notify()
        return reached

    def reload_button(self, display: dict[str, Any]) -> str | None:
        """Button entity that reloads the web page on the device (UniFi Connect "Reload Web Page").

        Set per TV, otherwise found automatically: a button on the same device as the power entity whose id or name
        says "reload".
        """
        explicit = (display.get("reload_entity") or "").strip()
        if explicit:
            return explicit if self.hass.states.get(explicit) is not None else None
        power = (display.get("power_entity") or "").strip()
        if not power:
            return None
        from homeassistant.helpers import entity_registry as er

        reg = er.async_get(self.hass)
        entry = reg.async_get(power)
        if entry is None or not entry.device_id:
            return None
        for ent in er.async_entries_for_device(reg, entry.device_id):
            if ent.domain != "button" or ent.disabled_by:
                continue
            text = f"{ent.entity_id} {ent.original_name or ''} {ent.translation_key or ''}".lower()
            if "reload" in text or "neu laden" in text:
                return ent.entity_id
        return None

    async def _async_press(self, entity_id: str, display: dict[str, Any]) -> None:
        try:
            await self.hass.services.async_call("button", "press", {"entity_id": entity_id}, blocking=True)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Neu laden über %s (%s) fehlgeschlagen: %s", entity_id, display.get("name"), err)

    def reload_mark(self, display: dict[str, Any]) -> str:
        """Changes whenever a reload of this player was requested (fallback for players without socket)."""
        return f"{self.reload_counter}|{self.reload_groups.get(display.get('group_id'), 0)}|{self.reload_displays.get(display['id'], 0)}"

    @callback
    def identify(self, display_id: str | None = None, group_id: str | None = None, seconds: float = 15) -> int:
        """Show the TV name in large letters on the addressed TVs."""
        n = 0
        for c in self.hub._targets(display_id, group_id):  # noqa: SLF001
            display = next((d for d in self.data["displays"] if d.get("id") == c.display_id), None)
            if display is None:
                continue
            group = next((g for g in self.data["groups"] if g.get("id") == display.get("group_id")), None)
            self.hass.async_create_background_task(c.send({
                "t": "identify", "name": display.get("name", ""), "group": group.get("name", "") if group else "",
                "seconds": seconds,
            }), "restaurant_signage_identify")
            n += 1
        return n

    @callback
    def player_command(self, cmd: str, display_id: str | None = None, group_id: str | None = None) -> int:
        """next / prev / pause / resume for the addressed TVs (synchronised groups: their leader)."""
        if cmd in ("next", "prev"):
            targets = [display_id] if display_id else [
                d["id"] for d in self.data["displays"] if not group_id or d.get("group_id") == group_id]
            done = set()
            for did in targets:
                did = self.hub.remote_target(did)
                if did not in done:
                    done.add(did)
                    self.remote.command(did, cmd)
            return len(done)
        return self.hub.send_soon({"t": "cmd", "cmd": cmd}, display_id, group_id)

    @callback
    def show_message(self, text: str, duration: float | None = None, groups: list[str] | None = None) -> None:
        """Show or clear a ticker message.

        groups empty: the message for all TVs; clearing without groups removes every message.
        """
        keys = list(groups or []) or ["*"]
        if not text:
            if groups:
                for key in keys:
                    self.messages.pop(key, None)
            else:
                self.messages.clear()
        else:
            for key in keys:
                self.messages[key] = {"text": text, "until": time.time() + float(duration) if duration else None}
        self.data["runtime"]["messages"] = self.messages
        self.store.save(bump=False)

    async def async_set_group_power(self, group_id: str, on: bool, source: str = "manual") -> None:
        """Switch all TVs of a group."""
        self.data["runtime"]["power"][group_id] = on
        _LOGGER.debug("Group %s power %s (%s)", group_id, on, source)
        per = self.data["runtime"].setdefault("power_displays", {})
        for display in self.data["displays"]:
            if display.get("group_id") == group_id:
                per[display["id"]] = on
                await self.async_set_display_power(display, on)
        self.store.save(bump=False)

    async def async_switch_display(self, display: dict[str, Any], on: bool, source: str = "manual") -> None:
        """Switch one TV and remember its state."""
        _LOGGER.debug("Display %s power %s (%s)", display.get("name"), on, source)
        self.data["runtime"].setdefault("power_displays", {})[display["id"]] = on
        await self.async_set_display_power(display, on)
        self.store.save(bump=False)

    async def async_set_all_power(self, on: bool) -> None:
        """Switch all groups."""
        for group in self.data["groups"]:
            await self.async_set_group_power(group["id"], on)

    async def async_set_display_power(self, display: dict[str, Any], on: bool) -> None:
        """Switch a single TV via the configured entities/scripts."""
        variables = {"display": display.get("name"), "url": self.display_url(display), "power": on}
        entity = display.get("power_entity")
        if entity and self.hass.states.get(entity) is None:  # entity missing here (e.g. test system)
            _LOGGER.debug("Power entity %s for %s not found – skipped", entity, display.get("name"))
            entity = ""
        try:
            if entity:
                domain = entity.split(".")[0]
                if domain == "button":
                    if on:
                        await self.hass.services.async_call("button", "press", {"entity_id": entity})
                else:
                    await self.hass.services.async_call(
                        "homeassistant", "turn_on" if on else "turn_off", {"entity_id": entity}
                    )
            script = display.get("on_script" if on else "off_script")
            if script and self.hass.states.get(script) is None:
                script = ""
            if script:
                await self.hass.services.async_call(
                    "script", "turn_on", {"entity_id": script, "variables": variables}
                )
            if on and self.data["settings"].get("send_url_on_power_on") and display.get("url_script"):
                await self.async_send_url(display)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Could not switch %s: %s", display.get("name"), err)

    async def async_send_url(self, display: dict[str, Any]) -> None:
        """Run the 'send URL' script of a display (e.g. to set the Display Cast web source)."""
        script = display.get("url_script")
        if not script:
            return
        if self.hass.states.get(script) is None:  # e.g. test system without the real TVs
            _LOGGER.warning("URL script %s for %s not found – skipped", script, display.get("name"))
            return
        try:
            await self.hass.services.async_call(
                "script", "turn_on",
                {"entity_id": script, "variables": {"url": self.display_url(display), "display": display.get("name")}},
            )
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Could not send URL to %s: %s", display.get("name"), err)

    async def async_apply_schedule(self, group_id: str | None = None) -> None:
        """Force the scheduled power state for all groups (or one) now."""
        now = dt_util.now()
        for display in list(self.data["displays"]):
            if group_id and display.get("group_id") != group_id:
                continue
            desired = engine.display_desired_power(self.data, display, now)
            self._desired[display["id"]] = desired
            if desired is not None:
                await self.async_switch_display(display, desired, "schedule")

    async def _async_tick(self, _now=None) -> None:
        """Periodic scheduler: switch TVs on schedule transitions only.

        Manual changes therefore persist until the next scheduled transition.
        """
        now = dt_util.now()
        # per TV: group schedule + calendar events (an event may switch single TVs)
        for display in list(self.data["displays"]):
            desired = engine.display_desired_power(self.data, display, now)
            previous = self._desired.get(display["id"], "unset")
            self._desired[display["id"]] = desired
            if previous == "unset":
                continue
            if desired is not None and desired != previous:
                await self.async_switch_display(display, desired, "schedule")
        self._purge_messages()
        # planned prices become current at 00:00: mirror them into price / price2 once per day
        if self._price_day != now.date():
            self._price_day = now.date()
            from . import prices
            if any([prices.sync(i, now.date()) for i in self.data["items"]]):
                self.store.save()
            from .const import TRASH_DAYS
            try:
                await self.async_purge_trash(older_than=time.time() - TRASH_DAYS * 86400)
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Papierkorb leeren")
        if self.backup.due(now) or self.backup.missing:
            self.hass.async_create_background_task(self.backup.async_tick(now), "restaurant_signage_backup")
        try:
            await self.notifier.async_tick(now)
        except Exception:  # noqa: BLE001
            _LOGGER.exception("Benachrichtigungen")
        # refresh online sensors / current presentation sensors
        self.store.notify()

    # ------------------------------------------------------------------ status
    def status(self) -> dict[str, Any]:
        """Overview for the admin panel."""
        now = dt_util.now()
        settings_all = self.data["settings"]
        displays = []
        for display in self.data["displays"]:
            pl = engine.build_playlist(self.data, display, now, URL_MEDIA, power_on=self.display_power(display))
            displays.append({
                "id": display["id"],
                "url": self.display_url(display),
                "online": self.is_online(display["id"]),
                "last_seen": self.last_seen.get(display["id"]),
                "presentation": pl["presentation"],
                "slides": len(pl["slides"]),
                "blank": pl["blank"],
                "events": pl["events"],
                "power": self.display_power(display),
                "desired": engine.display_desired_power(self.data, display, now),
                "player": self.player_info.get(display["id"]),
                "socket": self.hub.connected(display["id"]),
                "sync_role": self.hub.role_of(display["id"]),
                "reload_entity": self.reload_button(display),
                "cast": self.remotelink.public(display["id"]),
            })
        groups = []
        for group in self.data["groups"]:
            members = [d for d in self.data["displays"] if d.get("group_id") == group["id"]]
            seen: dict[str, dict[str, Any]] = {}
            for member in members:
                for ev in engine.display_events(self.data, now, member):
                    seen.setdefault(ev.get("id", ""), ev)
            group_events = list(seen.values()) if members else engine.active_events(self.data, now, group["id"])
            groups.append({
                "id": group["id"],
                "power": self.group_power(group["id"]),
                "desired": engine.group_desired_power(self.data, group, now),
                "tags": sorted(engine.active_themes(group_events)
                               | ({engine.SPECIAL_TAG} if engine.upcoming_special_days(settings_all, now.date()) else set())),
                "events": [{"id": e.get("id"), "title": e.get("title"), "mode": e.get("mode")} for e in group_events],
            })
        settings = self.data["settings"]
        return {
            "now": now.isoformat(),
            "opening": engine.opening_schedule(settings, now),
            "open": engine.is_open(settings, now),
            "open_with_runtime": engine.is_open(
                settings, now, int(settings.get("pre_run_min", 0)), int(settings.get("post_run_min", 0))
            ),
            "today": engine.opening_text(settings, now.date()),
            "next_change": (lambda t: t.isoformat() if t else None)(engine.next_opening_change(settings, now)),
            "displays": displays,
            "groups": groups,
            "message": self.message,
            "messages": self.messages,
            "themes": sorted(engine.active_themes(engine.active_events(self.data, now, None))
                             | ({engine.SPECIAL_TAG} if engine.upcoming_special_days(settings_all, now.date()) else set())),
            "active_events": [
                e.get("id") for e in self.data["events"] if engine.event_active(e, now)
            ],
        }


def _move_tree(src: str, dst: str) -> int:
    """Move all files of src into dst (same file system: rename, no copying). Returns the number moved."""
    if not os.path.isdir(src):
        return 0
    if not os.path.exists(dst):
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        count = sum(len(files) for _, _, files in os.walk(src))
        shutil.move(src, dst)
        return count
    count = 0
    for name in os.listdir(src):
        s, d = os.path.join(src, name), os.path.join(dst, name)
        if os.path.isdir(s) and not os.path.islink(s):
            count += _move_tree(s, d)
        elif not os.path.exists(d):
            shutil.move(s, d)
            count += 1
    shutil.rmtree(src, ignore_errors=True)
    return count
