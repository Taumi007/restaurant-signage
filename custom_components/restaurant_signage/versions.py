"""Versionen der Druckdokumente und die veröffentlichte PDF der Gäste-Speisekarte.

Versionen liegen als JSON-Dateien unter ``<config>/restaurant_signage/versions/<doc_id>/`` (klein, im HA-Backup):

    <ts>.json   {"ts": <ms>, "kind": "auto"|"manual"|"published"|"restore", "label": "...", "doc": {...}}
    index.json  [{"ts", "kind", "label", "name", "bytes"}, ...] (neueste zuerst, ohne das Dokument)

- ``auto``: Stand vor einer Änderung, höchstens alle AUTO_EVERY Sekunden je Dokument (das Editor-Speichern
  läuft sonst alle paar Sekunden). Von den automatischen bleiben die neuesten KEEP_AUTO.
- ``manual``: von Hand mit Namen gespeichert, ``published``: als Gäste-Speisekarte veröffentlicht,
  ``restore``: Stand unmittelbar vor einer Wiederherstellung. Diese bleiben, bis sie gelöscht werden.

Veröffentlichte PDFs liegen unter ``<config>/restaurant_signage/published/speisekarte-<lang>-<gültig ab>.pdf``,
die Angaben in ``runtime.guest_pdf[<lang>]`` als Liste ``[{valid_from, file, doc_id, doc_name, date, bytes, version}]``.
Gezeigt wird je Sprache der Eintrag mit dem spätesten ``valid_from`` <= heute; so kann die Karte zur nächsten
Preisänderung schon vorher veröffentlicht werden und erscheint an dem Tag von selbst. Ältere Einträge fallen weg.

Die Funktionen nutzen nur die Standardbibliothek (ohne Home Assistant testbar).
"""

from __future__ import annotations

import json
import os
import re
import shutil
import time
from typing import Any

AUTO_EVERY = 30 * 60
KEEP_AUTO = 40
KINDS = ("auto", "manual", "published", "restore")
LANGS = ("de", "en")
_DOC_ID = re.compile(r"^pd_[A-Za-z0-9_-]{1,40}$")
INDEX = "index.json"


def doc_dir(base: str, doc_id: str) -> str:
    if not _DOC_ID.match(doc_id or "") or doc_id == "pd__settings":
        raise ValueError(f"Ungültiges Dokument: {doc_id}")
    return os.path.join(base, "versions", doc_id)


def _read_index(directory: str) -> list[dict[str, Any]]:
    try:
        with open(os.path.join(directory, INDEX), encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, list) else []
    except (OSError, ValueError):
        return []


def _write_json(path: str, data: Any) -> int:
    tmp = path + ".part"
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(raw)
    os.replace(tmp, path)
    return len(raw.encode("utf-8"))


def list_versions(base: str, doc_id: str) -> list[dict[str, Any]]:
    return _read_index(doc_dir(base, doc_id))


def save_version(base: str, doc_id: str, doc: dict[str, Any], kind: str, label: str = "",
                 ts: int | None = None) -> dict[str, Any]:
    """Store one version (doc as given) and return its entry."""
    if kind not in KINDS:
        raise ValueError(f"Unbekannte Versionsart: {kind}")
    directory = doc_dir(base, doc_id)
    os.makedirs(directory, exist_ok=True)
    index = _read_index(directory)
    ts = int(ts if ts is not None else time.time() * 1000)
    while any(e.get("ts") == ts for e in index):
        ts += 1
    size = _write_json(os.path.join(directory, f"{ts}.json"),
                       {"ts": ts, "kind": kind, "label": str(label or "")[:120], "doc": doc})
    entry = {"ts": ts, "kind": kind, "label": str(label or "")[:120], "name": str(doc.get("name") or ""), "bytes": size}
    index.insert(0, entry)
    index.sort(key=lambda e: e.get("ts", 0), reverse=True)
    autos = [e for e in index if e.get("kind") == "auto"]
    for old in autos[KEEP_AUTO:]:
        index.remove(old)
        _remove(os.path.join(directory, f"{old['ts']}.json"))
    _write_json(os.path.join(directory, INDEX), index)
    return entry


def auto_snapshot(base: str, doc_id: str, doc: dict[str, Any], now: float | None = None) -> dict[str, Any] | None:
    """Stand vor einer Änderung sichern, wenn die letzte Version älter als AUTO_EVERY ist."""
    now = time.time() if now is None else now
    index = list_versions(base, doc_id)
    if index and now * 1000 - max(e.get("ts", 0) for e in index) < AUTO_EVERY * 1000:
        return None
    return save_version(base, doc_id, doc, "auto", ts=int(now * 1000))


def get_version(base: str, doc_id: str, ts: int) -> dict[str, Any]:
    path = os.path.join(doc_dir(base, doc_id), f"{int(ts)}.json")
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError) as err:
        raise ValueError("Version nicht gefunden") from err


def update_version(base: str, doc_id: str, ts: int, label: str | None = None, kind: str | None = None) -> dict[str, Any]:
    """Name ändern oder eine automatische Version behalten (kind manual)."""
    directory = doc_dir(base, doc_id)
    index = _read_index(directory)
    entry = next((e for e in index if e.get("ts") == int(ts)), None)
    if entry is None:
        raise ValueError("Version nicht gefunden")
    data = get_version(base, doc_id, ts)
    if label is not None:
        entry["label"] = data["label"] = str(label)[:120]
    if kind is not None:
        if kind not in KINDS:
            raise ValueError(f"Unbekannte Versionsart: {kind}")
        entry["kind"] = data["kind"] = kind
    _write_json(os.path.join(directory, f"{int(ts)}.json"), data)
    _write_json(os.path.join(directory, INDEX), index)
    return entry


def delete_version(base: str, doc_id: str, ts: int) -> bool:
    directory = doc_dir(base, doc_id)
    index = _read_index(directory)
    keep = [e for e in index if e.get("ts") != int(ts)]
    if len(keep) == len(index):
        return False
    _remove(os.path.join(directory, f"{int(ts)}.json"))
    _write_json(os.path.join(directory, INDEX), keep)
    return True


def delete_all(base: str, doc_id: str) -> None:
    """Alle Versionen eines endgültig gelöschten Dokuments entfernen."""
    shutil.rmtree(doc_dir(base, doc_id), ignore_errors=True)


def _remove(path: str) -> None:
    try:
        os.remove(path)
    except OSError:
        pass


# ---------------------------------------------------------------- veröffentlichte PDF
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_FILE = re.compile(r"^speisekarte-(de|en)(-\d{4}-\d{2}-\d{2})?\.pdf$")


def published_path(base: str, file: str) -> str:
    if not _FILE.match(file or ""):
        raise ValueError(f"Ungültiger Dateiname: {file}")
    return os.path.join(base, "published", file)


def pub_entries(guest_pdf: dict[str, Any] | None, lang: str) -> list[dict[str, Any]]:
    """Einträge einer Sprache, sortiert nach valid_from (älteres Format {doc_id, …} wird übernommen)."""
    raw = (guest_pdf or {}).get(lang)
    if isinstance(raw, dict):  # bis 1.30.0b44: ein Eintrag, Datei speisekarte-<lang>.pdf, sofort gültig
        raw = [{**raw, "valid_from": str(raw.get("date") or "")[:10], "file": f"speisekarte-{lang}.pdf"}]
    out = [e for e in raw or [] if isinstance(e, dict) and _DATE.match(str(e.get("valid_from") or ""))
           and _FILE.match(str(e.get("file") or ""))]
    return sorted(out, key=lambda e: e["valid_from"])


def active_entry(entries: list[dict[str, Any]], today: str) -> dict[str, Any] | None:
    """Der heute gültige Eintrag (spätestes valid_from <= heute)."""
    now = [e for e in entries if e["valid_from"] <= today]
    return now[-1] if now else None


def prune(base: str, entries: list[dict[str, Any]], today: str) -> list[dict[str, Any]]:
    """Einträge, die nie mehr gezeigt werden (älter als der aktive), samt Datei entfernen."""
    act = active_entry(entries, today)
    keep = [e for e in entries if not act or e["valid_from"] >= act["valid_from"]]
    for e in entries:
        if e not in keep and not any(k["file"] == e["file"] for k in keep):
            _remove(published_path(base, e["file"]))
    return keep


def store_published(base: str, lang: str, valid_from: str, src: str) -> tuple[str, int]:
    """Hochgeladene PDF (Zwischendatei) als Speisekarte ab valid_from übernehmen. Gibt (Datei, Größe) zurück."""
    if lang not in LANGS or not _DATE.match(valid_from or ""):
        raise ValueError("Ungültige Sprache oder ungültiges Datum")
    with open(src, "rb") as fh:
        if fh.read(5) != b"%PDF-":
            raise ValueError("Keine PDF-Datei")
    file = f"speisekarte-{lang}-{valid_from}.pdf"
    dst = published_path(base, file)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(src, dst + ".part")
    os.replace(dst + ".part", dst)
    return file, os.path.getsize(dst)


def remove_published(base: str, file: str) -> None:
    _remove(published_path(base, file))
