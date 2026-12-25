"""WebSocket commands – remote management API (used by the panel helpers and MCP tools).

All commands are admin-only. Send them e.g. via ha-mcp:
    ha_set_integration(entry_id=..., ws_command="restaurant_signage/files", ws_data={"path": "www/Fotos"})
"""

from __future__ import annotations

import base64
import io
import os
import re
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback

from . import tools
from .const import COLLECTIONS, DOMAIN, QUIET_COLLECTIONS

PYPDF_REQUIREMENT = "pypdf==5.4.0"


def _sig(hass: HomeAssistant):
    return hass.data[DOMAIN]


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register all commands (once per HA run)."""
    for handler in (
        ws_help, ws_data, ws_upsert, ws_delete, ws_settings, ws_files, ws_import, ws_assign,
        ws_preview, ws_pdf, ws_action, ws_subscribe, ws_print_thumb, ws_print_thumbs, ws_doc_versions,
    ):
        websocket_api.async_register_command(hass, handler)


def _err(connection, msg, code: str, err: Exception | str) -> None:
    connection.send_error(msg["id"], code, str(err))


# ---------------------------------------------------------------------------- help
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/help"})
@websocket_api.require_admin
@callback
def ws_help(hass, connection, msg) -> None:
    """Describe the available commands."""
    connection.send_result(msg["id"], {
        "commands": {
            "data": "{collections?: [..], compact?: bool} → Daten (displays, groups, items, categories, layouts, presentations, events, media, fonts, settings)",
            "upsert": "{collection, items: [obj]} → anlegen/ändern (Objekte mit 'id' werden zusammengeführt)",
            "delete": "{collection, ids: [..]}",
            "settings": "{settings: {...}} → Einstellungen zusammenführen",
            "files": "{path, recursive?} → Dateien in www/, media/, share/ (auch '/local/...')",
            "import": "{paths: [..], kind?: image|poster|logo|background, names?: {path: name}, assign?: {path: item_id}}",
            "assign": "{assign: {item_id: media_id}} → Fotos Produkten zuordnen",
            "preview": "{paths?|media_ids?|item_ids?, cols?, tile?} → Kontaktbogen auf camera.restaurant_signage_vorschau",
            "pdf": "{path, pages?: '1-3', images?: bool, min_size?, import_images?: bool, kind?} → Text (+ eingebettete Bilder)",
            "subscribe": "{} → Ereignis {version} bei jeder Datenänderung (Druck-Editor: Live-Aktualisierung)",
            "action": "{action: reload|apply_schedule|message|group_power|all_power, ...}",
            "print_thumb": "{doc_id, image: data-URL} → Vorschaubild eines Druckdokuments speichern",
            "print_thumbs": "{} → {doc_id: version} der vorhandenen Vorschaubilder (media/printthumbs/<id>.webp)",
        },
        "collections": list(COLLECTIONS),
    })


# ---------------------------------------------------------------------------- subscribe
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/subscribe"})
@websocket_api.require_admin
@callback
def ws_subscribe(hass, connection, msg) -> None:
    """Push {version} whenever the data changes (debounced by the client)."""
    sig = _sig(hass)
    last = {"v": sig.data.get("version")}

    @callback
    def _changed() -> None:
        ver = sig.data.get("version")
        if ver == last["v"]:
            return  # runtime-only saves / print documents: nothing for the client to reload
        last["v"] = ver
        connection.send_message(websocket_api.event_message(msg["id"], {"version": ver}))

    connection.subscriptions[msg["id"]] = sig.add_listener(_changed)
    connection.send_result(msg["id"], {"version": last["v"]})


# ---------------------------------------------------------------------------- data
def _compact(coll: str, obj: dict[str, Any]) -> dict[str, Any]:
    if coll == "layouts":
        return {k: v for k, v in obj.items() if k != "layers"} | {"layer_count": len(obj.get("layers", []))}
    if coll == "media":
        keep = ("id", "name", "kind", "filename", "width", "height", "bytes", "orig_bytes")
        return {k: obj.get(k) for k in keep}
    return obj


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/data",
    vol.Optional("collections"): [vol.In([*COLLECTIONS, "settings"])],
    vol.Optional("compact", default=True): bool,
})
@websocket_api.require_admin
@callback
def ws_data(hass, connection, msg) -> None:
    """Return (parts of) the dataset."""
    sig = _sig(hass)
    wanted = msg.get("collections") or [*COLLECTIONS, "settings"]
    out: dict[str, Any] = {"version": sig.data.get("version")}
    for coll in wanted:
        if coll == "settings":
            out["settings"] = sig.data["settings"]
        else:
            items = sig.data[coll]
            out[coll] = [_compact(coll, o) for o in items] if msg["compact"] else items
    connection.send_result(msg["id"], out)


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/upsert",
    vol.Required("collection"): vol.In(COLLECTIONS),
    vol.Required("items"): [dict],
})
@websocket_api.require_admin
@callback
def ws_upsert(hass, connection, msg) -> None:
    """Create or update objects."""
    sig = _sig(hass)
    if msg["collection"] == "print_docs":
        _snapshot_docs(hass, sig, msg["items"])
    result = [sig.store.upsert(msg["collection"], obj, save=False) for obj in msg["items"]]
    sig.store.save(bump=msg["collection"] not in QUIET_COLLECTIONS)
    connection.send_result(msg["id"], [{"id": o["id"], "name": o.get("name") or o.get("title")} for o in result])


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/delete",
    vol.Required("collection"): vol.In(COLLECTIONS),
    vol.Required("ids"): [str],
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_delete(hass, connection, msg) -> None:
    """Delete objects; they go to the trash (restorable for 30 days; images keep only their original until then)."""
    sig = _sig(hass)
    objs = [sig.store.get(msg["collection"], obj_id) for obj_id in msg["ids"]]
    deleted = [obj_id for obj_id in msg["ids"] if sig.store.delete(msg["collection"], obj_id, save=False)]
    sig.store.save()
    if msg["collection"] == "media":
        await sig.async_media_deleted([o for o in objs if o])
    connection.send_result(msg["id"], {"deleted": deleted})


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/settings",
    vol.Required("settings"): dict,
})
@websocket_api.require_admin
@callback
def ws_settings(hass, connection, msg) -> None:
    """Merge settings."""
    sig = _sig(hass)
    sig.data["settings"].update(msg["settings"])
    sig.store.save()
    connection.send_result(msg["id"], sig.data["settings"])


# ---------------------------------------------------------------------------- files
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/files",
    vol.Required("path"): str,
    vol.Optional("recursive", default=False): bool,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_files(hass, connection, msg) -> None:
    """List files of a folder below www/, media/ or share/."""
    try:
        files = await hass.async_add_executor_job(
            tools.list_files, hass.config.config_dir, msg["path"], msg["recursive"]
        )
    except (ValueError, OSError) as err:
        _err(connection, msg, "invalid_path", err)
        return
    connection.send_result(msg["id"], {"count": len(files), "files": files})


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/import",
    vol.Required("paths"): [str],
    vol.Optional("kind", default="image"): vol.In(["image", "poster", "logo", "background"]),
    vol.Optional("names", default={}): {str: str},
    vol.Optional("assign", default={}): {str: str},
    vol.Optional("skip_existing", default=True): bool,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_import(hass, connection, msg) -> None:
    """Import image files from the HA file system into the media library."""
    sig = _sig(hass)
    created, errors, skipped = [], [], []
    existing = {m.get("source_path"): m for m in sig.data["media"] if m.get("source_path")}
    for path in msg["paths"]:
        try:
            full = await hass.async_add_executor_job(tools.resolve_path, hass.config.config_dir, path)
            rel = os.path.relpath(full, hass.config.config_dir) if full.startswith(hass.config.config_dir) else full
            if msg["skip_existing"] and rel in existing:
                media = existing[rel]
                skipped.append({"path": path, "media_id": media["id"]})
            else:
                content = await hass.async_add_executor_job(tools.read_bytes, full)
                filename = os.path.basename(full)
                name = msg["names"].get(path) or os.path.splitext(filename)[0]
                media = await sig.async_add_media(content, filename, name, msg["kind"], save=False)
                media["source_path"] = rel
                created.append({"path": path, "media_id": media["id"], "name": media["name"],
                                "width": media["width"], "height": media["height"], "bytes": media["bytes"]})
            item_id = msg["assign"].get(path)
            if item_id:
                item = sig.store.get("items", item_id)
                if item is None:
                    errors.append({"path": path, "error": f"Produkt {item_id} nicht gefunden"})
                else:
                    item["image_id"] = media["id"]
        except (ValueError, OSError) as err:
            errors.append({"path": path, "error": str(err)})
    sig.store.save()
    connection.send_result(msg["id"], {"created": created, "skipped": skipped, "errors": errors})


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/assign",
    vol.Required("assign"): {str: vol.Any(str, None)},
})
@websocket_api.require_admin
@callback
def ws_assign(hass, connection, msg) -> None:
    """Assign media to items: {item_id: media_id or null}."""
    sig = _sig(hass)
    done, errors = [], []
    for item_id, media_id in msg["assign"].items():
        item = sig.store.get("items", item_id)
        if item is None:
            errors.append(f"Produkt {item_id} fehlt")
            continue
        if media_id and sig.store.get("media", media_id) is None:
            errors.append(f"Medium {media_id} fehlt")
            continue
        item["image_id"] = media_id or ""
        done.append(item_id)
    sig.store.save()
    connection.send_result(msg["id"], {"assigned": done, "errors": errors})


# ---------------------------------------------------------------------------- preview
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/preview",
    vol.Optional("paths", default=[]): [str],
    vol.Optional("media_ids", default=[]): [str],
    vol.Optional("item_ids", default=[]): [str],
    vol.Optional("cols", default=4): vol.All(int, vol.Range(min=1, max=8)),
    vol.Optional("tile", default=300): vol.All(int, vol.Range(min=80, max=1600)),
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_preview(hass, connection, msg) -> None:
    """Render a labelled contact sheet onto the preview camera entity."""
    sig = _sig(hass)
    sources: list[tuple[str, str]] = []
    try:
        for path in msg["paths"]:
            full = await hass.async_add_executor_job(tools.resolve_path, hass.config.config_dir, path)
            sources.append((full, os.path.basename(full)))
        for media_id in msg["media_ids"]:
            media = sig.store.get("media", media_id)
            if media:
                sources.append((os.path.join(sig.media_dir, media.get("optimized") or ""), media.get("name", media_id)))
        for item_id in msg["item_ids"]:
            item = sig.store.get("items", item_id)
            media = sig.store.get("media", (item or {}).get("image_id"))
            if item and media:
                sources.append((os.path.join(sig.media_dir, media.get("optimized") or ""), item.get("name", item_id)))
    except ValueError as err:
        _err(connection, msg, "invalid_path", err)
        return
    if not sources:
        _err(connection, msg, "empty", "Keine Bilder angegeben")
        return
    if len(sources) == 1:
        data = await hass.async_add_executor_job(tools.single_preview, sources[0][0], msg["tile"] * 4)
    else:
        data = await hass.async_add_executor_job(tools.contact_sheet, sources, msg["cols"], msg["tile"])
    sig.set_preview(data)
    connection.send_result(msg["id"], {
        "camera": sig.preview_entity_id,
        "tiles": [{"index": i + 1, "label": label} for i, (_p, label) in enumerate(sources)],
        "bytes": len(data),
    })


# ---------------------------------------------------------------------------- pdf
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/pdf",
    vol.Required("path"): str,
    vol.Optional("pages"): str,
    vol.Optional("images", default=False): bool,
    vol.Optional("min_size", default=300): int,
    vol.Optional("import_images", default=False): bool,
    vol.Optional("kind", default="image"): vol.In(["image", "poster", "logo", "background"]),
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_pdf(hass, connection, msg) -> None:
    """Extract text (and embedded images) from a PDF menu."""
    from homeassistant.requirements import async_process_requirements

    sig = _sig(hass)
    try:
        full = await hass.async_add_executor_job(tools.resolve_path, hass.config.config_dir, msg["path"])
        await async_process_requirements(hass, DOMAIN, [PYPDF_REQUIREMENT])
        res = await hass.async_add_executor_job(
            tools.pdf_extract, full, msg.get("pages"), msg["images"] or msg["import_images"], msg["min_size"]
        )
    except Exception as err:  # noqa: BLE001
        _err(connection, msg, "pdf_failed", err)
        return
    images_out = []
    base = os.path.splitext(os.path.basename(full))[0]
    for img in res.pop("images"):
        entry = {"page": img["page"], "index": img["index"], "width": img["width"], "height": img["height"]}
        if msg["import_images"]:
            media = await sig.async_add_media(
                img["png"], f"{base}_S{img['page']}_{img['index']}.png",
                f"{base} S.{img['page']} Bild {img['index'] + 1}", msg["kind"], save=False,
            )
            media["source_path"] = f"{msg['path']}#p{img['page']}i{img['index']}"
            entry["media_id"] = media["id"]
        images_out.append(entry)
    if msg["import_images"]:
        sig.store.save()
    res["images"] = images_out
    connection.send_result(msg["id"], res)


# ---------------------------------------------------------------------------- actions
@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/action",
    vol.Required("action"): vol.In(["reload", "apply_schedule", "message", "group_power", "all_power", "identify", "player_cmd", "players"]),
    vol.Optional("group_id"): str,
    vol.Optional("display_id"): str,
    vol.Optional("hard"): bool,
    vol.Optional("cmd"): vol.In(["next", "prev", "pause", "resume"]),
    vol.Optional("on"): bool,
    vol.Optional("text"): str,
    vol.Optional("duration"): vol.Coerce(float),
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_action(hass, connection, msg) -> None:
    """Quick actions."""
    sig = _sig(hass)
    action = msg["action"]
    if action == "reload":
        sig.reload_players(msg.get("group_id"), msg.get("display_id"), bool(msg.get("hard")))
    elif action == "identify":
        sig.identify(msg.get("display_id"), msg.get("group_id"))
    elif action == "player_cmd":
        sig.player_command(msg.get("cmd", "next"), msg.get("display_id"), msg.get("group_id"))
    elif action == "players":
        # open player sockets (diagnostics)
        connection.send_result(msg["id"], {"players": [
            {"display_id": c.display_id, "ip": c.ip, "role": c.role, "group": c.group, "playing": c.playing,
             "connected_at": c.connected_at} for c in sig.hub.clients]})
        return
    elif action == "apply_schedule":
        await sig.async_apply_schedule(msg.get("group_id"))
    elif action == "message":
        sig.show_message(msg.get("text", ""), msg.get("duration"), [msg["group_id"]] if msg.get("group_id") else None)
    elif action == "group_power":
        await sig.async_set_group_power(msg["group_id"], bool(msg.get("on")))
    elif action == "all_power":
        await sig.async_set_all_power(bool(msg.get("on")))
    connection.send_result(msg["id"], sig.status())


# ---------------------------------------------------------------------------- print editor thumbnails
PRINT_THUMB_DIR = "printthumbs"  # below the media folder -> /restaurant_signage_media/printthumbs/<doc id>.webp
_DOC_ID = re.compile(r"^pd_[A-Za-z0-9_-]{1,40}$")
PRINT_THUMB_MAX = 480  # px, long edge


def _print_thumb_dir(hass) -> str:
    return os.path.join(_sig(hass).media_dir, PRINT_THUMB_DIR)


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/print_thumb",
    vol.Required("doc_id"): str,
    vol.Required("image"): str,  # data:-URL or base64 (JPEG/PNG/WebP), first page of the document
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_print_thumb(hass, connection, msg) -> None:
    """Store the preview image of a print document (shown in the print editor overview)."""
    doc_id = msg["doc_id"]
    if not _DOC_ID.match(doc_id):
        _err(connection, msg, "invalid", "Ungültige Dokument-ID")
        return
    raw = msg["image"].split(",", 1)[-1]
    if len(raw) > 4_000_000:
        _err(connection, msg, "too_large", "Vorschaubild zu groß")
        return
    try:
        data = base64.b64decode(raw, validate=True)
    except ValueError as err:
        _err(connection, msg, "invalid", err)
        return
    directory = _print_thumb_dir(hass)

    def save() -> float:
        from PIL import Image

        with Image.open(io.BytesIO(data)) as img:
            img = img.convert("RGB")
            img.thumbnail((PRINT_THUMB_MAX, PRINT_THUMB_MAX))
            os.makedirs(directory, exist_ok=True)
            path = os.path.join(directory, f"{doc_id}.webp")
            img.save(path + ".tmp", "WEBP", quality=78, method=4)
            os.replace(path + ".tmp", path)
            return os.path.getmtime(path)

    try:
        mtime = await hass.async_add_executor_job(save)
    except Exception as err:  # noqa: BLE001 – kaputtes Bild: Fehler an den Editor
        _err(connection, msg, "invalid", err)
        return
    connection.send_result(msg["id"], {"doc_id": doc_id, "v": int(mtime)})


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/print_thumbs"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_print_thumbs(hass, connection, msg) -> None:
    """Which documents have a preview image: {doc id: version (mtime)}."""
    directory = _print_thumb_dir(hass)

    def scan() -> dict[str, int]:
        out: dict[str, int] = {}
        try:
            for name in os.listdir(directory):
                if name.endswith(".webp") and _DOC_ID.match(name[:-5]):
                    out[name[:-5]] = int(os.path.getmtime(os.path.join(directory, name)))
        except FileNotFoundError:
            pass
        return out

    connection.send_result(msg["id"], await hass.async_add_executor_job(scan))


# ---------------------------------------------------------------------------- print doc versions
def _snapshot_docs(hass, sig, objs: list[dict[str, Any]]) -> None:
    """Vor dem Speichern: alten Stand geänderter Druckdokumente als automatische Version sichern (gedrosselt)."""
    import copy

    from . import versions

    for obj in objs:
        old = sig.store.get("print_docs", obj.get("id"))
        if not old or old.get("kind") == "settings" or old.get("id") == "pd__settings":
            continue
        if all(old.get(k) == v for k, v in obj.items()):
            continue
        hass.async_add_executor_job(versions.auto_snapshot, sig.base_dir, old["id"], copy.deepcopy(old))


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/doc_versions",
    vol.Required("doc_id"): str,
    vol.Optional("action", default="list"): vol.In(["list", "get", "save", "restore", "delete", "update"]),
    vol.Optional("ts"): int,
    vol.Optional("label"): str,
    vol.Optional("keep"): bool,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_doc_versions(hass, connection, msg) -> None:
    """Versionen eines Druckdokuments: auflisten, ansehen, von Hand speichern, wiederherstellen, löschen.

    restore: der aktuelle Stand wird vorher als Version „restore“ gesichert; Antwort = wiederhergestelltes Dokument.
    """
    import copy

    from . import versions

    sig = _sig(hass)
    doc_id, action, base = msg["doc_id"], msg["action"], sig.base_dir
    job = hass.async_add_executor_job
    try:
        if action == "list":
            res: Any = {"versions": await job(versions.list_versions, base, doc_id)}
        elif action == "get":
            res = await job(versions.get_version, base, doc_id, msg["ts"])
        elif action == "save":
            cur = sig.store.get("print_docs", doc_id)
            if not cur:
                raise ValueError("Dokument nicht gefunden")
            res = await job(versions.save_version, base, doc_id, copy.deepcopy(cur), "manual", msg.get("label") or "")
        elif action == "update":
            res = await job(versions.update_version, base, doc_id, msg["ts"], msg.get("label"),
                            "manual" if msg.get("keep") else None)
        elif action == "delete":
            res = {"deleted": await job(versions.delete_version, base, doc_id, msg["ts"])}
        else:  # restore
            data = await job(versions.get_version, base, doc_id, msg["ts"])
            cur = sig.store.get("print_docs", doc_id)
            if cur:
                when = data.get("label") or str(data.get("ts"))
                await job(versions.save_version, base, doc_id, copy.deepcopy(cur), "restore",
                          f"Vor Wiederherstellung ({when})" if data.get("label") else "Vor Wiederherstellung")
            doc = dict(data.get("doc") or {})
            doc["id"] = doc_id
            if cur is not None:  # ganz ersetzen (Felder, die es in der Version noch nicht gab, fallen weg)
                cur.clear()
                cur.update(doc)
            else:  # gelöschtes Dokument zurückholen
                sig.store.upsert("print_docs", doc, save=False)
            sig.store.save(bump=False)
            res = sig.store.get("print_docs", doc_id)
    except (KeyError, ValueError) as err:
        _err(connection, msg, "doc_versions_failed", err)
        return
    connection.send_result(msg["id"], res)
