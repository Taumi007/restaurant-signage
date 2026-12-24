"""Automatic backups into a folder (e.g. /share/signage-backups), with rotation.

Incremental (default): images, fonts and originals are stored once in a shared pool next to the backups,
``<backup_dir>/media/<sha256><ext>`` (content hash: unchanged photos are never stored twice). Each backup ZIP
(``signage-auto-*.zip``) holds ``data.json`` plus ``manifest.json`` listing which pool file belongs where:

    {"format": "restaurant_signage.incremental", "version": 1, "created": <ts>,
     "files": [{"path": "media/x.webp", "blob": "<sha256>.webp", "bytes": 1234}, ...],
     "added_files": 3, "added_bytes": 456789}

Every remaining backup is self-sufficient together with the pool (no chain of predecessors). Rotation removes old
ZIPs and afterwards pool files no remaining backup refers to. ``make_standalone`` turns one backup into a complete
ZIP in the classic export format (e.g. for moving to another system). Complete backups (without manifest) stay
readable and importable.

settings: backup_enabled, backup_every (days: 1, 7, 30), backup_time "HH:MM", backup_dir, backup_keep,
          backup_media, backup_originals, backup_incremental, backup_notify (on failure to all notification recipients),
          backup_optimized (False: optimized images that can be re-created from their original are left out),
          backup_on_change (back up CHANGE_DELAY seconds after the last change, failures retried every RETRY seconds)
runtime["backup"]: {last_ok, last_try, last_error, last_path, last_bytes, last_added_files, last_added_bytes,
                    last_version, target, notified}

The media files live in /config/.cache/restaurant_signage (Home Assistant leaves .cache out of its backups).
Missing originals, fonts and videos are fetched back from the newest backup in the backup folder
(``restore_missing``); optimized images are then re-created from the originals.
A backup folder that was written to once carries a marker file (TARGET_MARKER): if it is missing later
(network share not mounted), nothing is written there, so the backup never ends up on the local disk.

The module-level functions only use the standard library (testable without Home Assistant).
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import shutil
import time
import zipfile
from datetime import datetime
from typing import Any, Iterable

_LOGGER = logging.getLogger(__name__)
PREFIX = "signage-auto-"
FULL_PREFIX = "signage-komplett-"
POOL = "media"
INDEX = ".index.json"
MANIFEST = "manifest.json"
FORMAT = "restaurant_signage.incremental"
CHUNK = 1024 * 1024
TARGET_MARKER = ".restaurant_signage_backup"
CHANGE_DELAY = 300  # seconds after the last change
RETRY = 1800  # seconds between attempts after a failure (backup on change / fetching missing files)


# ---------------------------------------------------------------- helpers
def pool_dir(directory: str) -> str:
    return os.path.join(directory, POOL)


def _sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while chunk := fh.read(CHUNK):
            h.update(chunk)
    return h.hexdigest()


def _ext(name: str) -> str:
    ext = os.path.splitext(name)[1].lower()
    return ext if ext[1:].isalnum() and len(ext) <= 10 else ""


def _blob_ok(name: str) -> bool:
    """Pool file name as written by us: 64 hex chars + optional extension (also guards against path tricks)."""
    stem, ext = os.path.splitext(name)
    return len(stem) == 64 and all(c in "0123456789abcdef" for c in stem) and ext == _ext(name) and "/" not in name


def _iter_sources(sources: Iterable[tuple]) -> Iterable[tuple[str, str, str]]:
    """(sub, name, full path) for every regular, non-hidden file directly in the source folders.

    A source is (sub, folder) or (sub, folder, names): with names only these files of the folder.
    """
    for sub, src_dir, *only in sources:
        if not os.path.isdir(src_dir):
            continue
        wanted = set(only[0]) if only and only[0] is not None else None
        for name in sorted(os.listdir(src_dir)):
            full = os.path.join(src_dir, name)
            if (wanted is None or name in wanted) and os.path.isfile(full) and not name.startswith("."):
                yield sub, name, full


def read_manifest(zf: zipfile.ZipFile) -> dict[str, Any] | None:
    """manifest.json of an incremental backup, None for a complete export."""
    try:
        raw = zf.read(MANIFEST)
    except KeyError:
        return None
    manifest = json.loads(raw.decode("utf-8"))
    if not isinstance(manifest, dict) or manifest.get("format") != FORMAT:
        return None
    return manifest


def _load_index(pool: str) -> dict[str, list]:
    try:
        with open(os.path.join(pool, INDEX), encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _save_index(pool: str, index: dict[str, list]) -> None:
    path = os.path.join(pool, INDEX)
    with open(path + ".part", "w", encoding="utf-8") as fh:
        json.dump(index, fh)
    os.replace(path + ".part", path)


# ---------------------------------------------------------------- write
def target_ok(directory: str, known: bool) -> bool:
    """May we write into the backup folder? A folder used before must still carry the marker file."""
    if os.path.isfile(os.path.join(directory, TARGET_MARKER)):
        return True
    return not known


def mark_target(directory: str) -> None:
    path = os.path.join(directory, TARGET_MARKER)
    if not os.path.isfile(path):
        with open(path, "w", encoding="utf-8") as fh:
            fh.write("Sicherungsordner von Restaurant Signage – nicht löschen\n")


def write_incremental(data_json: str, sources: list[tuple], directory: str, path: str) -> dict[str, Any]:
    """Store new/changed files in the pool, then write the small backup ZIP (data.json + manifest.json).

    sources: [("media", media_dir), ("originals", original_dir), ("fonts", font_dir)] – the sub folder names are
    the same as in a complete export, so the import puts every file back where it came from.
    Hashes are cached in <pool>/.index.json by size + mtime, so unchanged photos are not read again.
    """
    pool = pool_dir(directory)
    os.makedirs(pool, exist_ok=True)
    old_index = _load_index(pool)
    index: dict[str, list] = {}
    files: list[dict[str, Any]] = []
    added_files = added_bytes = 0
    for sub, name, full in _iter_sources(sources):
        st = os.stat(full)
        cached = old_index.get(full)
        if cached and cached[0] == st.st_size and cached[1] == st.st_mtime_ns:
            digest = cached[2]
        else:
            digest = _sha256(full)
        index[full] = [st.st_size, st.st_mtime_ns, digest]
        blob = digest + _ext(name)
        target = os.path.join(pool, blob)
        if not os.path.isfile(target) or os.path.getsize(target) != st.st_size:
            tmp = target + ".part"
            try:
                shutil.copyfile(full, tmp)
                if _sha256(tmp) != digest:  # changed while copying – hash again, store under the right name
                    digest = _sha256(tmp)
                    index[full] = [os.path.getsize(tmp), st.st_mtime_ns, digest]
                    blob = digest + _ext(name)
                    target = os.path.join(pool, blob)
                os.replace(tmp, target)
            finally:
                if os.path.exists(tmp):
                    os.remove(tmp)
            added_files += 1
            added_bytes += os.path.getsize(target)
        files.append({"path": f"{sub}/{name}", "blob": blob, "bytes": os.path.getsize(target)})
    _save_index(pool, index)
    manifest = {"format": FORMAT, "version": 1, "created": time.time(), "files": files,
                "added_files": added_files, "added_bytes": added_bytes}
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = path + ".part"
    try:
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("data.json", data_json)
            zf.writestr(MANIFEST, json.dumps(manifest, ensure_ascii=False))
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    return {"path": path, "bytes": os.path.getsize(path), "files": len(files),
            "added_files": added_files, "added_bytes": added_bytes,
            "media_bytes": sum(f["bytes"] for f in files)}


# ---------------------------------------------------------------- rotation / clean-up
def _zips(directory: str) -> list[str]:
    return sorted(f for f in os.listdir(directory) if f.endswith(".zip") and not f.startswith("."))


def rotate(directory: str, keep: int) -> list[str]:
    """Delete all but the newest `keep` automatic backups, then pool files nobody refers to any more."""
    files = sorted(f for f in _zips(directory) if f.startswith(PREFIX))
    removed = []
    for name in files[:-keep] if keep > 0 else []:
        try:
            os.remove(os.path.join(directory, name))
            removed.append(name)
        except OSError:
            pass
    collect_garbage(directory)
    return removed


def collect_garbage(directory: str) -> dict[str, int]:
    """Remove pool files that no backup ZIP in the folder refers to.

    Looks at every ZIP in the folder (also renamed copies). If one cannot be read, nothing is deleted.
    """
    pool = pool_dir(directory)
    if not os.path.isdir(pool):
        return {"files": 0, "bytes": 0}
    used: set[str] = set()
    for name in _zips(directory):
        try:
            with zipfile.ZipFile(os.path.join(directory, name)) as zf:
                manifest = read_manifest(zf)
        except (OSError, ValueError, zipfile.BadZipFile) as err:
            _LOGGER.warning("Sicherung %s nicht lesbar (%s) – Medienordner wird nicht aufgeräumt", name, err)
            return {"files": 0, "bytes": 0}
        if manifest:
            used.update(f.get("blob") for f in manifest.get("files") or [])
    count = size = 0
    for name in os.listdir(pool):
        full = os.path.join(pool, name)
        if name in used or not os.path.isfile(full) or not (_blob_ok(name) or name.endswith(".part")):
            continue
        try:
            size += os.path.getsize(full)
            os.remove(full)
            count += 1
        except OSError:
            pass
    if count:
        _LOGGER.info("Sicherungs-Medienordner: %s nicht mehr benötigte Dateien entfernt (%.1f MB)", count, size / 1e6)
    return {"files": count, "bytes": size}


# ---------------------------------------------------------------- read / restore
def restore_missing(directory: str, targets: dict[str, str], wanted: list[tuple[str, str]]) -> dict[str, Any]:
    """Copy missing local files back from the backups in `directory` (newest backup first, hash checked).

    wanted: [(sub, name)] that should exist in targets[sub]. Returns {"restored": n, "missing": [path, ...]}.
    Only incremental backups are used; files that are there already are never touched.
    """
    todo = {f"{sub}/{name}" for sub, name in wanted
            if sub in targets and name and "/" not in name and not name.startswith(".")
            and not os.path.isfile(os.path.join(targets[sub], name))}
    restored = 0
    if not todo or not os.path.isdir(directory):
        return {"restored": 0, "missing": sorted(todo)}
    pool = pool_dir(directory)
    for zname in sorted((f for f in _zips(directory) if f.startswith(PREFIX)), reverse=True):
        if not todo:
            break
        try:
            with zipfile.ZipFile(os.path.join(directory, zname)) as zf:
                manifest = read_manifest(zf)
        except (OSError, ValueError, zipfile.BadZipFile):
            continue
        for entry in (manifest or {}).get("files") or []:
            rel, blob = str(entry.get("path") or ""), str(entry.get("blob") or "")
            if rel not in todo or not _blob_ok(blob) or not os.path.isfile(os.path.join(pool, blob)):
                continue
            sub, name = rel.split("/", 1)
            dst = os.path.join(targets[sub], name)
            os.makedirs(targets[sub], exist_ok=True)
            h = hashlib.sha256()
            with open(os.path.join(pool, blob), "rb") as fi, open(dst + ".part", "wb") as fo:
                while chunk := fi.read(CHUNK):
                    h.update(chunk)
                    fo.write(chunk)
            if h.hexdigest() != blob[:64]:
                os.remove(dst + ".part")
                _LOGGER.warning("Sicherungsdatei beschädigt: %s", blob)
                continue
            os.replace(dst + ".part", dst)
            todo.discard(rel)
            restored += 1
    return {"restored": restored, "missing": sorted(todo)}


def restore_media(manifest: dict[str, Any], pools: list[str], targets: dict[str, str]) -> int:
    """Copy the files of an incremental backup from the pool to the target folders (checks the hash).

    All files are looked up first: if one is missing, nothing is copied (ValueError).
    """
    plan = []
    missing = []
    for entry in manifest.get("files") or []:
        parts = str(entry.get("path") or "").split("/")
        blob = str(entry.get("blob") or "")
        if len(parts) != 2 or parts[0] not in targets or not parts[1] or parts[1].startswith(".") or not _blob_ok(blob):
            continue
        src = next((os.path.join(p, blob) for p in pools if p and os.path.isfile(os.path.join(p, blob))), None)
        if src is None:
            missing.append(entry["path"])
        else:
            plan.append((src, os.path.join(targets[parts[0]], os.path.basename(parts[1])), blob))
    if missing:
        raise ValueError(f"{len(missing)} Mediendatei(en) fehlen im Sicherungs-Medienordner "
                         f"({', '.join(pools)}), z. B. {missing[0]}")
    for directory in targets.values():
        os.makedirs(directory, exist_ok=True)
    for src, dst, blob in plan:
        h = hashlib.sha256()
        with open(src, "rb") as fi, open(dst + ".part", "wb") as fo:
            while chunk := fi.read(CHUNK):
                h.update(chunk)
                fo.write(chunk)
        if h.hexdigest() != blob[:64]:
            os.remove(dst + ".part")
            raise ValueError(f"Mediendatei beschädigt: {blob}")
        os.replace(dst + ".part", dst)
    return len(plan)


def make_standalone(src_zip: str, pools: list[str], out_path: str) -> dict[str, Any]:
    """Write a complete, self-contained export ZIP (classic format) from an incremental backup."""
    os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
    tmp = out_path + ".part"
    files = 0
    try:
        with zipfile.ZipFile(src_zip) as src, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, allowZip64=True) as zf:
            zf.writestr("data.json", src.read("data.json"))
            manifest = read_manifest(src)
            for entry in (manifest or {}).get("files") or []:
                blob = str(entry.get("blob") or "")
                if not _blob_ok(blob):
                    continue
                full = next((os.path.join(p, blob) for p in pools if os.path.isfile(os.path.join(p, blob))), None)
                if full is None:
                    raise ValueError(f"Mediendatei fehlt im Sicherungs-Medienordner: {entry.get('path')} ({blob})")
                zf.write(full, entry["path"], compress_type=zipfile.ZIP_STORED)
                files += 1
            if manifest is None:  # already complete: copy everything
                for info in src.infolist():
                    if info.filename != "data.json" and not info.is_dir():
                        with src.open(info) as fi, zf.open(info.filename, "w", force_zip64=True) as fo:
                            shutil.copyfileobj(fi, fo, CHUNK)
                        files += 1
        os.replace(tmp, out_path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    return {"path": out_path, "bytes": os.path.getsize(out_path), "files": files}


def list_backups(directory: str) -> dict[str, Any]:
    """Backups in the folder (newest first) with size, plus the size of the shared media folder."""
    out: list[dict[str, Any]] = []
    pool = {"files": 0, "bytes": 0}
    if not os.path.isdir(directory):
        return {"files": out, "pool": pool}
    for name in sorted((f for f in _zips(directory) if f.startswith((PREFIX, FULL_PREFIX))), reverse=True):
        full = os.path.join(directory, name)
        st = os.stat(full)
        item: dict[str, Any] = {"name": name, "bytes": st.st_size, "time": st.st_mtime, "auto": name.startswith(PREFIX)}
        try:
            with zipfile.ZipFile(full) as zf:
                manifest = read_manifest(zf)
        except (OSError, ValueError, zipfile.BadZipFile):
            item["broken"] = True
            manifest = None
        item["incremental"] = manifest is not None
        if manifest:
            item.update(media_files=len(manifest.get("files") or []),
                        media_bytes=sum(int(f.get("bytes") or 0) for f in manifest.get("files") or []),
                        added_files=manifest.get("added_files", 0), added_bytes=manifest.get("added_bytes", 0))
        out.append(item)
    if os.path.isdir(pool_dir(directory)):
        for entry in os.scandir(pool_dir(directory)):
            if entry.is_file() and _blob_ok(entry.name):
                pool["files"] += 1
                pool["bytes"] += entry.stat().st_size
    return {"files": out, "pool": pool}


def backup_path(directory: str, name: str) -> str:
    """Full path of a backup in the folder by its file name (no sub folders, no path tricks)."""
    if not name or os.path.basename(name) != name or not name.endswith(".zip") or name.startswith("."):
        raise ValueError("Ungültiger Dateiname")
    path = os.path.join(directory, name)
    if not os.path.isfile(path):
        raise ValueError(f"Sicherung nicht gefunden: {name}")
    return path


# ---------------------------------------------------------------- Home Assistant side
class Backup:
    """Runs the scheduled export (checked by the scheduler tick)."""

    def __init__(self, sig) -> None:
        self.sig = sig
        self.hass = sig.hass
        self.running = False
        self.changed_at = 0.0  # time of the last change of the data (backup on change)
        self.seen_version: int | None = None
        self.missing: list[str] = []  # local files still missing after the last fetch from the backups
        self.fetch_try = 0.0
        sig.store.add_listener(self._on_store)

    def _on_store(self) -> None:
        version = self.sig.data.get("version")
        if self.seen_version is not None and version != self.seen_version:
            self.changed_at = time.time()
        self.seen_version = version

    @property
    def settings(self) -> dict[str, Any]:
        return self.sig.data["settings"]

    @property
    def state(self) -> dict[str, Any]:
        return self.sig.data["runtime"].setdefault("backup", {})

    def directory(self) -> str:
        from . import tools

        return tools.resolve_path(self.hass.config.config_dir, self.settings.get("backup_dir") or "/share/signage-backups")

    def pools(self, zip_path: str | None = None) -> list[str]:
        """Where to look for pool files: next to the ZIP, then the configured backup folder."""
        out = [pool_dir(os.path.dirname(zip_path))] if zip_path else []
        try:
            out.append(pool_dir(self.directory()))
        except ValueError:
            pass
        return list(dict.fromkeys(out))

    def _unique_media(self) -> list[str]:
        """Media files that cannot be re-created from an original (videos with poster, images without original)."""
        out: list[str] = []
        for obj in self.sig.data.get("media", []):
            if obj.get("kind") == "video" or not obj.get("original"):
                out += [n for n in (obj.get("optimized"), obj.get("poster")) if n]
        return out

    def sources(self, originals: bool) -> list[tuple]:
        optimized = self.settings.get("backup_optimized", True)
        out: list[tuple] = [("media", self.sig.media_dir, None if optimized else self._unique_media()),
                            ("fonts", self.sig.font_dir)]
        if originals:
            out.insert(1, ("originals", self.sig.original_dir))
        return out

    def wanted_files(self) -> list[tuple[str, str]]:
        """Local files the data refers to and that cannot be re-created (fetched back from the backups if missing)."""
        out = [("originals", o["original"]) for o in self.sig.data.get("media", []) if o.get("original")]
        out += [("media", n) for n in self._unique_media()]
        out += [("fonts", f["file"]) for f in self.sig.data.get("fonts", []) if f.get("file")]
        return out

    async def async_fetch_missing(self) -> int:
        """Fetch missing originals / fonts / videos back from the backup folder. Returns the number restored."""
        self.fetch_try = time.time()
        targets = {"media": self.sig.media_dir, "originals": self.sig.original_dir, "fonts": self.sig.font_dir}
        wanted = self.wanted_files()

        def run() -> dict[str, Any]:
            todo = [(s, n) for s, n in wanted if not os.path.isfile(os.path.join(targets[s], n))]
            if not todo:
                return {"restored": 0, "missing": []}
            try:
                directory = self.directory()
            except ValueError:
                return {"restored": 0, "missing": [f"{s}/{n}" for s, n in todo]}
            if not os.path.isfile(os.path.join(directory, TARGET_MARKER)) and self.state.get("target") == directory:
                return {"restored": 0, "missing": [f"{s}/{n}" for s, n in todo]}  # share not mounted
            return restore_missing(directory, targets, todo)

        res = await self.hass.async_add_executor_job(run)
        self.missing = res["missing"]
        if res["restored"]:
            _LOGGER.info("%s fehlende Dateien aus der Sicherung zurückgeholt", res["restored"])
        if self.missing:
            _LOGGER.warning("%s Dateien fehlen und sind (noch) nicht in der Sicherung erreichbar, z. B. %s",
                            len(self.missing), self.missing[0])
        return res["restored"]

    def due(self, now: datetime) -> bool:
        from . import engine

        if not self.settings.get("backup_enabled") or self.running:
            return False
        if self.settings.get("backup_on_change"):
            version = self.sig.data.get("version")
            if version != self.state.get("last_version") and time.time() - self.changed_at >= CHANGE_DELAY:
                last_try, last_ok = self.state.get("last_try") or 0, self.state.get("last_ok") or 0
                if last_ok >= last_try or time.time() - last_try >= RETRY:
                    return True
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
        from homeassistant.util import dt as dt_util

        from .api import export_json, write_export

        if self.running:
            raise ValueError("Es läuft bereits eine Sicherung")
        self.running = True
        st = self.state
        st["last_try"] = time.time()
        version = self.sig.data.get("version")
        try:
            directory = await self.hass.async_add_executor_job(self.directory)
            known = self.state.get("target") == directory
            if not await self.hass.async_add_executor_job(target_ok, directory, known):
                raise ValueError(f"Sicherungsordner {directory} nicht erreichbar (Netzlaufwerk nicht verbunden?)")
            await self.hass.async_add_executor_job(lambda: (os.makedirs(directory, exist_ok=True), mark_target(directory)))
            self.state["target"] = directory
            path = os.path.join(directory, f"{PREFIX}{dt_util.now().strftime('%Y%m%d-%H%M%S')}.zip")
            media = self.settings.get("backup_media", True)
            originals = bool(media and self.settings.get("backup_originals", False))
            data_json = export_json(self.sig)
            if media and self.settings.get("backup_incremental", True):
                res = await self.hass.async_add_executor_job(
                    write_incremental, data_json, self.sources(originals), directory, path)
            else:
                res = await self.hass.async_add_executor_job(write_export, self.sig, data_json, path, media, originals)
            removed = await self.hass.async_add_executor_job(rotate, directory, int(self.settings.get("backup_keep") or 0))
            st.update({"last_ok": time.time(), "last_error": "", "last_version": version, "notified": False,
                       "last_path": path, "last_bytes": res.get("bytes", 0),
                       "last_added_files": res.get("added_files"), "last_added_bytes": res.get("added_bytes")})
            _LOGGER.info("Automatische Sicherung: %s (%.1f MB, %s neue Mediendateien), %s alte entfernt",
                         path, res.get("bytes", 0) / 1e6, res.get("added_files", "-"), len(removed))
            return {**res, "removed": removed}
        except Exception as err:  # noqa: BLE001
            st["last_error"] = str(err)
            _LOGGER.warning("Automatische Sicherung fehlgeschlagen: %s", err)
            if self.settings.get("backup_notify", True) and not st.get("notified"):
                st["notified"] = True  # once per failure streak (backup on change retries often)
                await self._notify_failure(str(err))
            raise
        finally:
            self.running = False
            self.sig.store.save(bump=False)

    async def async_standalone(self, name: str) -> dict[str, Any]:
        """Complete, self-contained ZIP of one backup (next to it, signage-komplett-….zip)."""
        def run() -> dict[str, Any]:
            directory = self.directory()
            src = backup_path(directory, name)
            stem = name[len(PREFIX):] if name.startswith(PREFIX) else name
            return make_standalone(src, self.pools(src), os.path.join(directory, FULL_PREFIX + stem))

        return await self.hass.async_add_executor_job(run)

    async def async_restore(self, name: str) -> None:
        from .api import async_import_file

        path = await self.hass.async_add_executor_job(lambda: backup_path(self.directory(), name))
        await async_import_file(self.hass, self.sig, path)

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
        if self.missing and time.time() - self.fetch_try >= RETRY:
            if await self.async_fetch_missing():
                await self.sig.async_check_files(fetch=False)
        if self.due(now):
            try:
                await self.async_run()
            except Exception:  # noqa: BLE001
                pass

    async def async_list(self) -> dict[str, Any]:
        try:
            directory = await self.hass.async_add_executor_job(self.directory)
        except ValueError:
            return {"files": [], "pool": {"files": 0, "bytes": 0}, "dir": ""}
        return {**await self.hass.async_add_executor_job(list_backups, directory), "dir": directory}
