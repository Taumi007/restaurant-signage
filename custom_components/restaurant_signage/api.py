"""HTTP views for the admin panel and the players."""

from __future__ import annotations

import inspect
import io
import json
import logging
import os
import shutil
import zipfile
from http import HTTPStatus
from typing import Any

from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import Unauthorized
from homeassistant.util import dt as dt_util

from . import media as media_util
from . import live
from . import printing
from . import guest
from .const import COLLECTIONS, DOMAIN, QUIET_COLLECTIONS, FONT_EXT, IMAGE_EXT, URL_API, VECTOR_EXT, URL_PLAYER, VERSION, VIDEO_EXT
from .core import Signage
from .storage import new_id

_LOGGER = logging.getLogger(__name__)


def _sig(hass: HomeAssistant) -> Signage:
    return hass.data[DOMAIN]


def _require_admin(request: web.Request) -> None:
    user = request.get("hass_user")
    if user is None or not user.is_admin:
        raise Unauthorized()


def register_views(hass: HomeAssistant) -> None:
    """Register all HTTP views."""
    for view in (
        DataView, CollectionView, CollectionItemView, SettingsView, UploadView, ProcessView,
        ActionView, ExportView, ImportView, StatusView,
        PlayerPageView, PlayerPlaylistView, PlayerStateView, PlayerCameraView, PlayerRemoteView, PlayerNowView,
        PlayerSocketView, PrintView, PrintCmykView, *guest.VIEWS,
    ):
        hass.http.register_view(view())


# ====================================================================== admin
class DataView(HomeAssistantView):
    """Complete dataset."""

    url = f"{URL_API}/data"
    name = f"api:{DOMAIN}:data"

    async def get(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        sig = _sig(hass)
        return self.json({"data": sig.data, "status": sig.status(), "version": VERSION, "live": await live.async_info(hass)})


class CollectionView(HomeAssistantView):
    """Create/update objects (single object or list) or replace a collection."""

    url = URL_API + "/c/{coll}"
    name = f"api:{DOMAIN}:collection"

    async def post(self, request: web.Request, coll: str) -> web.Response:
        _require_admin(request)
        if coll not in COLLECTIONS:
            return self.json_message("unknown collection", HTTPStatus.NOT_FOUND)
        sig = _sig(request.app["hass"])
        body = await request.json()
        if isinstance(body, list):
            result = [sig.store.upsert(coll, obj, save=False) for obj in body]
            sig.store.save(bump=coll not in QUIET_COLLECTIONS)
            return self.json(result)
        return self.json(sig.store.upsert(coll, body))

    async def put(self, request: web.Request, coll: str) -> web.Response:
        """Replace the full collection (used for re-ordering)."""
        _require_admin(request)
        if coll not in COLLECTIONS:
            return self.json_message("unknown collection", HTTPStatus.NOT_FOUND)
        sig = _sig(request.app["hass"])
        body = await request.json()
        if not isinstance(body, list):
            return self.json_message("list expected", HTTPStatus.BAD_REQUEST)
        sig.data[coll] = body
        sig.store.save(bump=coll not in QUIET_COLLECTIONS)
        return self.json(body)


class CollectionItemView(HomeAssistantView):
    """Delete an object."""

    url = URL_API + "/c/{coll}/{obj_id}"
    name = f"api:{DOMAIN}:collection_item"

    async def delete(self, request: web.Request, coll: str, obj_id: str) -> web.Response:
        _require_admin(request)
        if coll not in COLLECTIONS:
            return self.json_message("unknown collection", HTTPStatus.NOT_FOUND)
        sig = _sig(request.app["hass"])
        obj = sig.store.get(coll, obj_id)
        if obj is None:
            return self.json_message("not found", HTTPStatus.NOT_FOUND)
        # originals stay until the trash entry expires (restore re-creates the optimized image)
        sig.store.delete(coll, obj_id)
        if coll == "media":
            await sig.async_media_deleted([obj])
        trash = sig.data.get("trash") or []
        return self.json({"deleted": obj_id, "trash_id": trash[-1]["id"] if trash else None})


class SettingsView(HomeAssistantView):
    """Update settings (merge)."""

    url = f"{URL_API}/settings"
    name = f"api:{DOMAIN}:settings"

    async def put(self, request: web.Request) -> web.Response:
        _require_admin(request)
        sig = _sig(request.app["hass"])
        body = await request.json()
        sig.data["settings"].update(body)
        sig.store.save()
        return self.json(sig.data["settings"])


async def _stream_to_file(hass: HomeAssistant, part, path: str) -> int:
    """Write a multipart part to disk in chunks (no full copy in memory); returns the size."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fh = await hass.async_add_executor_job(open, path, "wb")
    size = 0
    try:
        while chunk := await part.read_chunk(1024 * 1024):
            size += len(chunk)
            await hass.async_add_executor_job(fh.write, chunk)
    finally:
        await hass.async_add_executor_job(fh.close)
    return size


# Home Assistant begrenzt Anfragen auf 16 MB, und neuere aiohttp-Versionen wenden das auch auf
# part.read() an (Folge: HTTP 413). Dateien daher stückweise mit eigener Grenze einlesen.
MAX_PART_BYTES = 300 * 1024 * 1024


async def _read_part(part, limit: int = MAX_PART_BYTES) -> bytes:
    """Read a multipart part chunk-wise (read_chunk has no client_max_size check)."""
    data = bytearray()
    while chunk := await part.read_chunk(1024 * 1024):
        data.extend(chunk)
        if len(data) > limit:
            raise web.HTTPRequestEntityTooLarge(
                limit, len(data), content_type="application/json",
                text=json.dumps({"message": f"Datei zu groß (über {limit // (1024 * 1024)} MB)."}))
    return bytes(data)


class UploadView(HomeAssistantView):
    """Upload images or fonts."""

    url = f"{URL_API}/upload"
    name = f"api:{DOMAIN}:upload"

    async def post(self, request: web.Request) -> web.Response:
        _require_admin(request)
        hass = request.app["hass"]
        sig = _sig(hass)
        reader = await request.multipart()
        fields: dict[str, Any] = {}
        content = b""
        filename = ""
        video = ""      # Videos gehen direkt in Stücken auf die Platte (können groß sein)
        video_size = 0
        poster = None
        while (part := await reader.next()) is not None:
            if part.name == "file":
                filename = os.path.basename(part.filename or "upload")
                if os.path.splitext(filename)[1].lower() in VIDEO_EXT:
                    video = f"{new_id()}{os.path.splitext(filename)[1].lower()}"
                    video_size = await _stream_to_file(hass, part, os.path.join(sig.media_dir, video))
                else:
                    content = await _read_part(part)
            elif part.name == "poster":
                poster = await _read_part(part)
            else:
                fields[part.name] = (await part.read(decode=True)).decode()
        if video:
            if not video_size:
                await hass.async_add_executor_job(media_util.remove_files, sig.media_dir, [video])
                return self.json_message("no file", HTTPStatus.BAD_REQUEST)
            entry = await sig.async_add_video(
                video, filename, fields.get("name") or os.path.splitext(filename)[0], video_size,
                fields, poster, fields.get("tags", ""))
            return self.json(entry)
        if not content:
            return self.json_message("no file", HTTPStatus.BAD_REQUEST)
        ext = os.path.splitext(filename)[1].lower()
        kind = fields.get("kind", "image")

        if ext in FONT_EXT:
            name = f"{new_id()}{ext}"
            await hass.async_add_executor_job(
                media_util.write_file, os.path.join(sig.font_dir, name), content
            )
            family = fields.get("family") or os.path.splitext(filename)[0]
            font = sig.store.upsert("fonts", {
                "family": family, "file": name, "weight": fields.get("weight", "normal"),
                "style": fields.get("style", "normal"), "filename": filename,
            })
            return self.json(font)

        if ext not in IMAGE_EXT and ext not in VECTOR_EXT:
            return self.json_message(f"Dateityp {ext} nicht unterstützt", HTTPStatus.BAD_REQUEST)

        try:
            entry = await sig.async_add_media(
                content, filename, fields.get("name") or os.path.splitext(filename)[0], kind, fields.get("tags", "")
            )
        except ValueError as err:
            return self.json_message(str(err), HTTPStatus.BAD_REQUEST)
        return self.json(entry)


class ProcessView(HomeAssistantView):
    """Re-render the optimized version of an image (crop, rotate, enhance)."""

    url = URL_API + "/media/{media_id}/process"
    name = f"api:{DOMAIN}:media_process"

    async def post(self, request: web.Request, media_id: str) -> web.Response:
        _require_admin(request)
        hass = request.app["hass"]
        sig = _sig(hass)
        entry = sig.store.get("media", media_id)
        if entry is None:
            return self.json_message("not found", HTTPStatus.NOT_FOUND)
        if entry.get("kind") == "video":
            return self.json_message("Videos können nicht bearbeitet werden", HTTPStatus.BAD_REQUEST)
        if str(entry.get("optimized")).lower().endswith(".svg"):
            return self.json_message("Vektorgrafiken (SVG) werden nicht zugeschnitten – bitte im Grafikprogramm anpassen",
                                     HTTPStatus.BAD_REQUEST)
        opts = await request.json()
        settings = sig.data["settings"]
        src = os.path.join(sig.original_dir, entry["original"])
        try:
            res = await hass.async_add_executor_job(
                media_util.process_image, src, sig.media_dir, opts,
                int(settings.get("image_max_long_edge", 3840)), int(settings.get("image_quality", 82)),
            )
        except Exception as err:  # noqa: BLE001
            return self.json_message(str(err), HTTPStatus.BAD_REQUEST)
        old = entry.get("optimized")
        entry.update({
            "optimized": res["file"], "width": res["width"], "height": res["height"],
            "bytes": res["bytes"], "edit": opts,
        })
        await hass.async_add_executor_job(media_util.remove_files, sig.media_dir, [old])
        sig.store.save()
        return self.json(entry)


async def _display_action(sig, body: dict, fn) -> None:
    display = sig.store.get("displays", body.get("display_id"))
    if display:
        await fn(display)


async def _act_select(view, sig, body: dict):
    target = sig.store.get(body.get("target", "groups"), body.get("id"))
    if target is not None:
        target["select_override"] = body.get("value") or "auto"
        sig.store.save()


async def _act_translate(view, sig, body: dict):
    from . import translate

    try:
        # "items": unsaved product(s) from the edit dialog instead of the stored ones
        data = {**sig.data, "items": body["items"]} if isinstance(body.get("items"), list) else sig.data
        res = await translate.async_suggest(
            sig.hass, data, body.get("entity_id") or sig.data["settings"].get("ai_task_entity") or None,
            body.get("ids"), bool(body.get("categories", True)))
    except Exception as err:  # noqa: BLE001
        return view.json_message(f"Übersetzung fehlgeschlagen: {err}", HTTPStatus.BAD_REQUEST)
    return view.json(res)


async def _act_translate_info(view, sig, body: dict):
    from . import translate

    return view.json({"entities": translate.ai_entities(sig.hass),
                      "available": sig.hass.services.has_service("ai_task", "generate_data"),
                      "missing": len(translate.collect(sig.data, body.get("ids"), bool(body.get("categories", True))))})


async def _act_backup_now(view, sig, body: dict):
    try:
        res = await sig.backup.async_run()
    except Exception as err:  # noqa: BLE001
        return view.json_message(f"Sicherung fehlgeschlagen: {err}", HTTPStatus.BAD_REQUEST)
    return view.json({"ok": True, **res})


async def _act_backup_info(view, sig, body: dict):
    return view.json({"state": sig.data["runtime"].get("backup") or {}, **await sig.backup.async_list(),
                      "running": sig.backup.running})


async def _act_backup_standalone(view, sig, body: dict):
    try:
        res = await sig.backup.async_standalone(str(body.get("name") or ""))
    except Exception as err:  # noqa: BLE001
        return view.json_message(f"Vollständige ZIP fehlgeschlagen: {err}", HTTPStatus.BAD_REQUEST)
    return view.json({"ok": True, **res})


async def _act_backup_restore(view, sig, body: dict):
    try:
        await sig.backup.async_restore(str(body.get("name") or ""))
    except Exception as err:  # noqa: BLE001
        return view.json_message(f"Wiederherstellung fehlgeschlagen: {err}", HTTPStatus.BAD_REQUEST)
    return view.json({"ok": True})


async def _act_trash_restore(view, sig, body: dict):
    try:
        entry = sig.store.restore(body.get("id", ""))
    except ValueError as err:
        return view.json_message(str(err), HTTPStatus.BAD_REQUEST)
    if entry["coll"] == "media":
        await sig.async_media_restored(entry["obj"])
    return view.json({"ok": True, "coll": entry["coll"], "obj_id": entry["obj"].get("id")})


async def _act_trash_delete(view, sig, body: dict):
    ids = body.get("ids")
    count = await sig.async_purge_trash(None if body.get("all") else list(ids or []))
    return view.json({"ok": True, "deleted": count})


async def _act_notify_test(view, sig, body: dict):
    rule = body.get("rule") or {}
    fields = sig.notifier.sample_fields(rule)
    try:
        if body.get("targets") is not None:
            rule = {**rule, "_targets": body["targets"]}
        count = await sig.notifier.async_send(rule, fields, "rs_test", test=True)
    except Exception as err:  # noqa: BLE001
        return view.json_message(f"Senden fehlgeschlagen: {err}", HTTPStatus.BAD_REQUEST)
    if not count:
        return view.json_message("Kein Empfänger gewählt bzw. gefunden", HTTPStatus.BAD_REQUEST)
    return view.json({"ok": True, "sent": count})


async def _act_notify_services(view, sig, body: dict):
    services = sorted(f"notify.{n}" for n in (sig.hass.services.async_services().get("notify") or {})
                      if n not in ("send_message", "persistent_notification"))
    entities = sorted(e for e in sig.hass.states.async_entity_ids("notify"))
    return view.json({"services": services, "entities": entities})


async def _act_new_token(view, sig, body: dict):
    async def renew(display):
        from .storage import new_token

        display["token"] = new_token()
        sig.store.save()

    await _display_action(sig, body, renew)


def _printer_candidates(hass: HomeAssistant) -> list[dict[str, str]]:
    """Network printers Home Assistant already knows (IPP / HP integration): address from the entry or device."""
    from urllib.parse import urlsplit

    from homeassistant.helpers import device_registry as dr

    out: list[dict[str, str]] = []
    devreg = dr.async_get(hass)
    for domain in ("ipp", "hp_printer", "hp_ipp", "brother"):
        for entry in hass.config_entries.async_entries(domain):
            host = entry.data.get("host") or entry.data.get("ip_address") or entry.data.get("address") or ""
            if not host:
                for dev in dr.async_entries_for_config_entry(devreg, entry.entry_id):
                    if dev.configuration_url:
                        host = urlsplit(dev.configuration_url).hostname or ""
                        if host:
                            break
            if not host:
                continue
            base = entry.data.get("base_path") or "/ipp/print"
            port = entry.data.get("port") or 631
            scheme = "ipps" if entry.data.get("ssl") else "ipp"
            uri = f"{scheme}://{host}:{port}{base}"
            if not any(c["uri"] == uri for c in out):
                out.append({"uri": uri, "name": entry.title})
    return out


async def _act_printer_info(view, sig, body: dict):
    """Printer status and what it supports (paper types, trays, duplex, colour) for the print editor."""
    from homeassistant.helpers.aiohttp_client import async_get_clientsession

    hass = sig.hass
    candidates = _printer_candidates(hass)
    uri = (body.get("uri") or "").strip() or (candidates[0]["uri"] if candidates else "")
    if not uri:
        return view.json({"uri": "", "candidates": candidates, "error": "Kein Drucker gefunden – Adresse eintragen (z. B. ipp://192.168.1.20/ipp/print)."})
    try:
        attrs = await printing.get_printer(async_get_clientsession(hass, verify_ssl=False), uri)
    except printing.IppError as err:
        return view.json({"uri": uri, "candidates": candidates, "error": str(err)})
    return view.json({"uri": uri, "candidates": candidates, "printer": attrs})


def _reached(view, sig, n: int):
    """Answer of a player command: how many TVs got it at once over their socket (the others at their next poll)."""
    return view.json({"ok": True, "reached": n, "status": sig.status()})


async def _act_remote(view, sig, body: dict):
    if body.get("cmd") not in ("next", "prev") or sig.store.get("displays", body.get("display_id")) is None:
        return view.json_message("unbekannter Fernseher oder Befehl", HTTPStatus.BAD_REQUEST)
    sig.player_command(body["cmd"], body["display_id"])
    return view.json({"ok": True})


async def _act_remote_now(view, sig, body: dict):
    display = sig.store.get("displays", body.get("display_id"))
    if display is None:
        return view.json_message("unbekannter Fernseher", HTTPStatus.BAD_REQUEST)
    return view.json({"now": sig.remote.watch(display["id"]), "online": sig.is_online(display["id"])})


# Quick actions of the panel: name -> handler(view, sig, body). A handler returns its own response,
# or None for the default answer {"ok": true, "status": ...}.
ACTIONS = {
    "group_power": lambda v, sig, b: sig.async_set_group_power(b["group_id"], bool(b.get("on"))),
    "all_power": lambda v, sig, b: sig.async_set_all_power(bool(b.get("on"))),
    "display_power": lambda v, sig, b: _display_action(sig, b, lambda d: sig.async_set_display_power(d, bool(b.get("on")))),
    "send_url": lambda v, sig, b: _display_action(sig, b, sig.async_send_url),
    "reload": lambda v, sig, b: _reached(v, sig, sig.reload_players(b.get("group_id"), b.get("display_id"), bool(b.get("hard")))),
    "identify": lambda v, sig, b: _reached(v, sig, sig.identify(b.get("display_id"), b.get("group_id"))),
    "player_cmd": lambda v, sig, b: _reached(v, sig, sig.player_command(b["cmd"], b.get("display_id"), b.get("group_id"))),
    "apply_schedule": lambda v, sig, b: sig.async_apply_schedule(b.get("group_id")),
    "message": lambda v, sig, b: sig.show_message(b.get("text", ""), b.get("duration"), b.get("groups")),
    "select": _act_select,
    "translate": _act_translate,
    "translate_info": _act_translate_info,
    "backup_now": _act_backup_now,
    "backup_info": _act_backup_info,
    "backup_standalone": _act_backup_standalone,
    "backup_restore": _act_backup_restore,
    "trash_restore": _act_trash_restore,
    "trash_delete": _act_trash_delete,
    "notify_test": _act_notify_test,
    "notify_services": _act_notify_services,
    "new_token": _act_new_token,
    "remote": _act_remote,
    "remote_now": _act_remote_now,
    "printer_info": _act_printer_info,
}


class ActionView(HomeAssistantView):
    """Quick actions from the panel (see ACTIONS)."""

    url = f"{URL_API}/action"
    name = f"api:{DOMAIN}:action"

    async def post(self, request: web.Request) -> web.Response:
        _require_admin(request)
        sig = _sig(request.app["hass"])
        body = await request.json()
        handler = ACTIONS.get(body.get("action")) if isinstance(body.get("action"), str) else None
        if handler is None:
            return self.json_message("unknown action", HTTPStatus.BAD_REQUEST)
        res = handler(self, sig, body)
        if inspect.isawaitable(res):
            res = await res
        if isinstance(res, web.Response):
            return res
        return self.json({"ok": True, "status": sig.status()})


class StatusView(HomeAssistantView):
    """Runtime status."""

    url = f"{URL_API}/status"
    name = f"api:{DOMAIN}:status"

    async def get(self, request: web.Request) -> web.Response:
        hass = request.app["hass"]
        return self.json({**_sig(hass).status(), "live": await live.async_info(hass)})


def write_export(sig: Signage, data_json: str, path: str, include_media: bool = True, include_originals: bool = True) -> dict[str, Any]:
    """Write the export ZIP straight to disk, file by file (constant memory, also for GB of photos).

    data_json is serialized in the event loop beforehand (sig.data must not be read from a worker thread).
    """
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = path + ".part"
    files = 0
    try:
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, allowZip64=True) as zf:
            zf.writestr("data.json", data_json)
            if include_media:
                dirs = [("media", sig.media_dir), ("fonts", sig.font_dir)]
                if include_originals:
                    dirs.insert(1, ("originals", sig.original_dir))
                for sub, directory in dirs:
                    if not os.path.isdir(directory):
                        continue
                    for name in sorted(os.listdir(directory)):
                        src = os.path.join(directory, name)
                        if os.path.isfile(src) and not name.startswith("."):
                            zf.write(src, f"{sub}/{name}", compress_type=zipfile.ZIP_STORED)
                            files += 1
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    return {"path": path, "bytes": os.path.getsize(path), "files": files}


def export_json(sig: Signage) -> str:
    """Snapshot of the dataset for an export (call in the event loop)."""
    return json.dumps(sig.data, ensure_ascii=False, indent=1)


class ExportView(HomeAssistantView):
    """Export configuration (zip with media, or JSON only)."""

    url = f"{URL_API}/export"
    name = f"api:{DOMAIN}:export"

    async def get(self, request: web.Request) -> web.Response:
        _require_admin(request)
        hass = request.app["hass"]
        sig = _sig(hass)
        if request.query.get("format") == "json":
            return web.Response(
                body=json.dumps(sig.data, ensure_ascii=False, indent=1).encode(),
                content_type="application/json",
                headers={"Content-Disposition": 'attachment; filename="signage-config.json"'},
            )
        include_media = request.query.get("media", "1") != "0"
        include_originals = request.query.get("originals", "1") != "0"
        # written to a temporary file and streamed – never the whole ZIP in memory
        tmp_dir = os.path.join(hass.config.config_dir, ".storage", f"{DOMAIN}_export")
        await hass.async_add_executor_job(shutil.rmtree, tmp_dir, True)
        path = os.path.join(tmp_dir, "signage-export.zip")
        await hass.async_add_executor_job(write_export, sig, export_json(sig), path, include_media, include_originals)
        name = "signage-export.zip" if include_media else "signage-config.zip"
        return web.FileResponse(path, headers={
            "Content-Disposition": f'attachment; filename="{name}"', "Content-Type": "application/zip",
        })


def _extract_zip(sig: Signage, zf: zipfile.ZipFile, pools: list[str]) -> dict[str, Any]:
    """Read data.json and stream media/originals/fonts to disk (file by file, low memory).

    Incremental automatic backups (manifest.json) take their files from the shared media folder (pools).
    """
    from .backup import read_manifest, restore_media

    data = json.loads(zf.read("data.json").decode("utf-8"))
    targets = {"media": sig.media_dir, "originals": sig.original_dir, "fonts": sig.font_dir}
    manifest = read_manifest(zf)
    if manifest is not None:
        restore_media(manifest, pools, targets)
        return data
    for directory in targets.values():
        os.makedirs(directory, exist_ok=True)
    for info in zf.infolist():
        parts = info.filename.split("/")
        if len(parts) != 2 or parts[0] not in targets or not parts[1] or info.is_dir():
            continue
        name = os.path.basename(parts[1])
        if name.startswith("."):
            continue
        with zf.open(info) as src, open(os.path.join(targets[parts[0]], name), "wb") as dst:
            shutil.copyfileobj(src, dst, 1024 * 1024)
    return data


def _read_import(sig: Signage, content: bytes) -> dict[str, Any]:
    if content[:2] != b"PK":
        return json.loads(content.decode("utf-8"))
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        return _extract_zip(sig, zf, sig.backup.pools())


def read_import_file(sig: Signage, path: str) -> dict[str, Any]:
    """Import from a file on the HA file system (no upload size limit)."""
    with open(path, "rb") as fh:
        magic = fh.read(2)
    if magic != b"PK":
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    with zipfile.ZipFile(path) as zf:
        return _extract_zip(sig, zf, sig.backup.pools(path))


async def async_import_file(hass: HomeAssistant, sig: Signage, path: str) -> None:
    """Replace the whole configuration with an export file from disk."""
    data = await hass.async_add_executor_job(read_import_file, sig, path)
    if not isinstance(data, dict) or "settings" not in data:
        raise ValueError("Ungültige Datei (kein Signage-Export)")
    sig.store.replace_all(data)
    await sig.store.async_save_now()
    sig.reload_players()
    hass.async_create_background_task(sig.async_ensure_thumbs(), "restaurant_signage_thumbs")


class ImportView(HomeAssistantView):
    """Import a configuration export (replaces everything)."""

    url = f"{URL_API}/import"
    name = f"api:{DOMAIN}:import"

    async def post(self, request: web.Request) -> web.Response:
        _require_admin(request)
        hass = request.app["hass"]
        sig = _sig(hass)
        reader = await request.multipart()
        content = b""
        while (part := await reader.next()) is not None:
            if part.name == "file":
                content = await _read_part(part)
        if not content:
            return self.json_message("no file", HTTPStatus.BAD_REQUEST)
        try:
            data = await hass.async_add_executor_job(_read_import, sig, content)
        except Exception as err:  # noqa: BLE001
            return self.json_message(f"Import fehlgeschlagen: {err}", HTTPStatus.BAD_REQUEST)
        if not isinstance(data, dict) or "settings" not in data:
            return self.json_message("Ungültige Datei", HTTPStatus.BAD_REQUEST)
        sig.store.replace_all(data)
        await sig.store.async_save_now()
        sig.reload_players()
        hass.async_create_background_task(sig.async_ensure_thumbs(), "restaurant_signage_thumbs")
        return self.json({"ok": True})


# ====================================================================== player (public)
PLAYER_HTML = """<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Signage</title>
<style>html,body{margin:0;padding:0;background:#000;overflow:hidden;width:100%;height:100%;cursor:none}</style>
</head><body>
<script>window.SIGNAGE_TOKEN=__TOKEN__;window.SIGNAGE_API=__API__;</script>
<script type="module" src="__STATIC__/player.js?v=__VERSION__"></script>
</body></html>"""


class PlayerPageView(HomeAssistantView):
    """HTML page loaded by the Display Cast (no login)."""

    url = URL_PLAYER + "/{token}"
    name = f"{DOMAIN}:player"
    requires_auth = False

    async def get(self, request: web.Request, token: str) -> web.Response:
        sig = _sig(request.app["hass"])
        if sig.display_by_token(token) is None:
            return web.Response(text="Unbekanntes Display", status=404)
        html = (
            PLAYER_HTML.replace("__TOKEN__", json.dumps(token))
            .replace("__API__", json.dumps(f"{URL_API}/play/{token}"))
            .replace("__STATIC__", live.URL_STATIC_LIVE)
            .replace("__VERSION__", (await live.async_info(request.app["hass"]))["assets"])
        )
        return web.Response(text=html, content_type="text/html", headers={"Cache-Control": "no-store"})


class PlayerPlaylistView(HomeAssistantView):
    """Resolved playlist."""

    url = URL_API + "/play/{token}/playlist"
    name = f"api:{DOMAIN}:play_playlist"
    requires_auth = False

    async def get(self, request: web.Request, token: str) -> web.Response:
        sig = _sig(request.app["hass"])
        display = sig.display_by_token(token)
        if display is None:
            return self.json_message("unknown display", HTTPStatus.NOT_FOUND)
        at = None
        if request.query.get("at"):
            at = dt_util.parse_datetime(request.query["at"])
            if at is None:
                return self.json_message("invalid 'at'", HTTPStatus.BAD_REQUEST)
            if at.tzinfo is None:
                at = at.replace(tzinfo=dt_util.DEFAULT_TIME_ZONE)
            at = dt_util.as_local(at)
        elif request.query.get("preview") != "1":
            sig.touch(display)
        result = sig.playlist(display, at, manual=request.query.get("manual") != "0",
                              seed=request.query.get("seed") if at is not None else None)
        result["message"] = sig.current_message(display) if at is None else None
        return self.json(result, headers={"Cache-Control": "no-store"})


class PlayerStateView(HomeAssistantView):
    """Lightweight poll: has anything changed?"""

    url = URL_API + "/play/{token}/state"
    name = f"api:{DOMAIN}:play_state"
    requires_auth = False

    async def get(self, request: web.Request, token: str) -> web.Response:
        sig = _sig(request.app["hass"])
        display = sig.display_by_token(token)
        if display is None:
            return self.json_message("unknown display", HTTPStatus.NOT_FOUND)
        if request.query.get("preview") != "1":
            info = {
                "screen": request.query.get("screen"),
                "slide": request.query.get("slide"),
                "ua": request.headers.get("User-Agent", "")[:200],
                "ip": request.remote,
            }
            sig.touch(display, info)
        return self.json(
            {
                "signature": sig.signature(display),
                "reload": sig.reload_mark(display),
                "message": sig.current_message(display),
                "live": await live.async_info(request.app["hass"]),
            },
            headers={"Cache-Control": "no-store"},
        )


class PlayerCameraView(HomeAssistantView):
    """MJPEG / snapshot proxy for cameras referenced by the signage."""

    url = URL_API + "/play/{token}/camera/{entity_id}"
    name = f"api:{DOMAIN}:play_camera"
    requires_auth = False

    async def get(self, request: web.Request, token: str, entity_id: str) -> web.StreamResponse:
        hass = request.app["hass"]
        sig = _sig(hass)
        if sig.display_by_token(token) is None:
            return web.Response(status=404)
        allowed = {c.get("entity_id") for c in sig.data["settings"].get("cameras", [])}
        for pres in sig.data["presentations"]:
            for slide in pres.get("slides", []):
                allowed.update(slide.get("camera_entities") or [])
        if entity_id not in allowed or not entity_id.startswith("camera."):
            return web.Response(status=403, text="Kamera nicht freigegeben")
        from homeassistant.components import camera  # lazy, camera pulls heavy deps

        if request.query.get("mode") == "snapshot":
            try:
                image = await camera.async_get_image(hass, entity_id)
            except Exception as err:  # noqa: BLE001
                return web.Response(status=502, text=str(err))
            return web.Response(body=image.content, content_type=image.content_type,
                                headers={"Cache-Control": "no-store"})
        try:
            stream = await camera.async_get_mjpeg_stream(hass, request, entity_id)
        except Exception as err:  # noqa: BLE001
            return web.Response(status=502, text=str(err))
        if stream is None:
            return web.Response(status=502, text="Kein MJPEG-Stream")
        return stream


class PlayerRemoteView(HomeAssistantView):
    """Long poll of the player for remote commands (previous / next slide from the phone)."""

    url = URL_API + "/play/{token}/remote"
    name = f"api:{DOMAIN}:play_remote"
    requires_auth = False

    async def get(self, request: web.Request, token: str) -> web.Response:
        sig = _sig(request.app["hass"])
        display = sig.display_by_token(token)
        if display is None:
            return self.json_message("unknown display", HTTPStatus.NOT_FOUND)
        try:
            since = int(request.query.get("seq", "-1"))
        except ValueError:
            since = -1
        res = await sig.remote.async_wait(display["id"], since)
        return self.json(res, headers={"Cache-Control": "no-store"})


class PlayerNowView(HomeAssistantView):
    """The player reports the slide shown now (small JPEG + info) while a phone is watching."""

    url = URL_API + "/play/{token}/now"
    name = f"api:{DOMAIN}:play_now"
    requires_auth = False

    async def post(self, request: web.Request, token: str) -> web.Response:
        sig = _sig(request.app["hass"])
        display = sig.display_by_token(token)
        if display is None:
            return self.json_message("unknown display", HTTPStatus.NOT_FOUND)
        if request.content_length and request.content_length > 2_000_000:
            return self.json_message("too large", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        try:
            body = await request.json()
        except ValueError:
            return self.json_message("invalid json", HTTPStatus.BAD_REQUEST)
        sig.remote.set_now(display["id"], body if isinstance(body, dict) else {})
        return self.json({"ok": True})


class PlayerSocketView(HomeAssistantView):
    """Back channel to the player (commands, change push, group sync) – see hub.py."""

    url = URL_API + "/play/{token}/ws"
    name = f"api:{DOMAIN}:play_ws"
    requires_auth = False

    async def get(self, request: web.Request, token: str) -> web.StreamResponse:
        sig = _sig(request.app["hass"])
        display = sig.display_by_token(token)
        if display is None:
            return self.json_message("unknown display", HTTPStatus.NOT_FOUND)
        return await sig.hub.async_handle(request, display)


class PrintView(HomeAssistantView):
    """Direct print: the print editor posts the rendered PDF, Home Assistant sends it to the printer (IPP)."""

    url = f"{URL_API}/print"
    name = f"api:{DOMAIN}:print"

    async def post(self, request: web.Request) -> web.Response:
        from homeassistant.helpers.aiohttp_client import async_get_clientsession

        _require_admin(request)
        hass = request.app["hass"]
        reader = await request.multipart()
        opts: dict[str, Any] = {}
        pdf = b""
        while (part := await reader.next()) is not None:
            if part.name == "pdf":
                pdf = await _read_part(part)
            elif part.name == "options":
                try:
                    opts = json.loads((await part.read(decode=True)).decode())
                except ValueError:
                    return self.json_message("Ungültige Druckoptionen", HTTPStatus.BAD_REQUEST)
        if not pdf.startswith(b"%PDF"):
            return self.json_message("Keine PDF erhalten", HTTPStatus.BAD_REQUEST)
        uri = (opts.get("uri") or "").strip()
        if not uri:
            cands = _printer_candidates(hass)
            uri = cands[0]["uri"] if cands else ""
        if not uri:
            return self.json_message("Kein Drucker eingestellt", HTTPStatus.BAD_REQUEST)
        session = async_get_clientsession(hass, verify_ssl=False)
        try:
            attrs = await printing.get_printer(session, uri)
            if attrs.get("printer-is-accepting-jobs") is False:
                return self.json_message("Der Drucker nimmt gerade keine Aufträge an", HTTPStatus.CONFLICT)
            res = await printing.print_pdf(session, uri, pdf, str(opts.get("job_name") or "Druckkarte"), opts, attrs)
        except printing.IppError as err:
            return self.json_message(str(err), HTTPStatus.BAD_GATEWAY)
        _LOGGER.info("Direktdruck „%s“ an %s: Auftrag %s, %s Kopie(n), %d kB", opts.get("job_name"), uri,
                     res.get("job_id"), opts.get("copies") or 1, len(pdf) // 1024)
        return self.json({"ok": True, **res, "uri": uri})


class PrintCmykView(HomeAssistantView):
    """PDF für die Druckerei: das im Browser gespeicherte RGB-PDF nach CMYK umwandeln (Vektoren bleiben)."""

    url = f"{URL_API}/print/cmyk"
    name = f"api:{DOMAIN}:print_cmyk"

    async def post(self, request: web.Request) -> web.Response:
        from urllib.parse import quote

        _require_admin(request)
        hass = request.app["hass"]
        sig = _sig(hass)
        reader = await request.multipart()
        pdf, fields = b"", {}
        while (part := await reader.next()) is not None:
            if part.name == "pdf":
                pdf = await _read_part(part)
            else:
                fields[part.name] = (await part.read(decode=True)).decode()
        if not pdf.startswith(b"%PDF"):
            return self.json_message("Das ist keine PDF-Datei.", HTTPStatus.BAD_REQUEST)

        def num(k: str) -> float | None:
            try:
                return float(fields.get(k) or 0) or None
            except ValueError:
                return None

        title = (fields.get("title") or "Druckdatei").strip()[:120]
        try:
            from . import pdf_cmyk

            out, report = await hass.async_add_executor_job(
                pdf_cmyk.convert, pdf, sig.data["settings"], num("w_mm"), num("h_mm"), title)
        except ImportError:
            return self.json_message("Für die Umwandlung fehlt das Paket „pypdf“ – Home Assistant neu starten.",
                                     HTTPStatus.SERVICE_UNAVAILABLE)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("CMYK-Umwandlung fehlgeschlagen: %s", err, exc_info=True)
            return self.json_message(f"Umwandlung fehlgeschlagen: {err}", HTTPStatus.UNPROCESSABLE_ENTITY)
        _LOGGER.info("CMYK-PDF „%s“: %d Seite(n), %d kB -> %d kB", title, report["pages"], len(pdf) // 1024, len(out) // 1024)
        name = f"{title} CMYK.pdf"
        return web.Response(body=out, content_type="application/pdf", headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}",
            "X-Signage-Report": json.dumps(report),
            "Cache-Control": "no-store",
        })
