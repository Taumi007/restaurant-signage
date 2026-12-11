"""Direct printing over IPP (Internet Printing Protocol, RFC 8010/8011) – no CUPS needed.

The print editor renders the pages to a PDF in the browser; Home Assistant sends it to the network printer
(e.g. HP LaserJet with AirPrint) with copies, paper type/tray, colour and duplex as job attributes.
"""
from __future__ import annotations

import itertools
import struct
from typing import Any
from urllib.parse import urlsplit

import aiohttp

OP_PRINT_JOB = 0x0002
OP_GET_PRINTER_ATTRIBUTES = 0x000B

T_OPERATION, T_JOB, T_END, T_PRINTER = 0x01, 0x02, 0x03, 0x04
V_INTEGER, V_BOOLEAN, V_ENUM = 0x21, 0x22, 0x23
V_RESOLUTION, V_RANGE = 0x32, 0x33
V_BEG_COLLECTION, V_END_COLLECTION, V_MEMBER_NAME = 0x34, 0x37, 0x4A
V_TEXT_LANG, V_NAME_LANG = 0x35, 0x36
V_NAME, V_KEYWORD, V_URI, V_CHARSET, V_LANGUAGE, V_MIME = 0x42, 0x44, 0x45, 0x47, 0x48, 0x49
V_DATETIME, V_OCTET = 0x31, 0x30
V_NO_VALUE, V_UNKNOWN = 0x13, 0x12

_req_ids = itertools.count(1)

# what the editor needs to know about the printer
WANTED = [
    "printer-name", "printer-make-and-model", "printer-state", "printer-state-reasons", "printer-state-message",
    "printer-is-accepting-jobs", "document-format-supported", "media-supported", "media-type-supported",
    "media-source-supported", "media-col-ready", "media-ready", "sides-supported", "print-color-mode-supported",
    "copies-supported", "print-scaling-supported", "marker-names", "marker-levels", "marker-colors",
]


class IppError(Exception):
    """Printer not reachable or request refused."""


def printer_http_url(uri: str) -> tuple[str, str]:
    """ipp://host/ipp/print -> (http URL to post to, printer-uri attribute)."""
    uri = (uri or "").strip()
    if "://" not in uri:
        uri = f"ipp://{uri}/ipp/print"
    parts = urlsplit(uri)
    scheme = parts.scheme.lower()
    if scheme not in ("ipp", "ipps", "http", "https"):
        raise IppError(f"Unbekanntes Schema „{scheme}“ – erwartet ipp://…")
    secure = scheme in ("ipps", "https")
    port = parts.port or (631 if scheme in ("ipp", "ipps") else (443 if secure else 80))
    path = parts.path or "/ipp/print"
    host = parts.hostname or ""
    if not host:
        raise IppError("Druckeradresse fehlt")
    hostport = f"[{host}]" if ":" in host else host
    http = f"{'https' if secure else 'http'}://{hostport}:{port}{path}"
    printer_uri = f"{'ipps' if secure else 'ipp'}://{hostport}:{port}{path}"
    return http, printer_uri


# ------------------------------------------------------------------ encoding

def _attr(tag: int, name: str, value: bytes) -> bytes:
    n = name.encode()
    return struct.pack(">BH", tag, len(n)) + n + struct.pack(">H", len(value)) + value


def _value(tag: int, value: Any) -> bytes:
    if tag in (V_INTEGER, V_ENUM):
        return struct.pack(">i", int(value))
    if tag == V_BOOLEAN:
        return b"\x01" if value else b"\x00"
    return str(value).encode()


def _encode(name: str, value: Any, tag: int | None = None) -> bytes:
    """One attribute; lists become additional values, dicts collections."""
    values = value if isinstance(value, list) else [value]
    out = b""
    for i, v in enumerate(values):
        nm = name if i == 0 else ""
        if isinstance(v, dict):
            out += _attr(V_BEG_COLLECTION, nm, b"")
            for key, member in v.items():
                out += _attr(V_MEMBER_NAME, "", key.encode())
                out += _encode("", member)
            out += _attr(V_END_COLLECTION, "", b"")
            continue
        t = tag or (V_INTEGER if isinstance(v, int) and not isinstance(v, bool) else
                    V_BOOLEAN if isinstance(v, bool) else V_KEYWORD)
        out += _attr(t, nm, _value(t, v))
    return out


def encode_request(op: int, operation: list[tuple[str, int, Any]], job: dict[str, Any] | None = None,
                   data: bytes = b"") -> bytes:
    body = struct.pack(">BBHI", 2, 0, op, next(_req_ids))
    body += bytes([T_OPERATION])
    for name, tag, val in operation:
        body += _encode(name, val, tag)
    if job:
        body += bytes([T_JOB])
        for name, val in job.items():
            body += _encode(name, val)
    body += bytes([T_END])
    return body + data


# ------------------------------------------------------------------ decoding

def _decode_value(tag: int, raw: bytes) -> Any:
    if tag in (V_INTEGER, V_ENUM) and len(raw) == 4:
        return struct.unpack(">i", raw)[0]
    if tag == V_BOOLEAN:
        return raw != b"\x00"
    if tag == V_RANGE and len(raw) == 8:
        return list(struct.unpack(">ii", raw))
    if tag == V_RESOLUTION and len(raw) == 9:
        x, y, _u = struct.unpack(">iib", raw)
        return f"{x}x{y}"
    if tag in (V_TEXT_LANG, V_NAME_LANG) and len(raw) >= 4:
        ln = struct.unpack(">H", raw[:2])[0]
        tl = struct.unpack(">H", raw[2 + ln:4 + ln])[0]
        return raw[4 + ln:4 + ln + tl].decode("utf-8", "replace")
    if tag in (V_NO_VALUE, V_UNKNOWN, V_DATETIME, V_OCTET):
        return None if tag in (V_NO_VALUE, V_UNKNOWN) else raw.hex()
    return raw.decode("utf-8", "replace")


class _Reader:
    def __init__(self, buf: bytes, pos: int = 0) -> None:
        self.buf, self.pos = buf, pos

    def item(self) -> tuple[int, str, bytes] | None:
        """Next (value tag, name, value); None at a delimiter tag (pos stays on it)."""
        if self.pos >= len(self.buf):
            return None
        tag = self.buf[self.pos]
        if tag < 0x10:
            return None
        self.pos += 1
        ln = struct.unpack(">H", self.buf[self.pos:self.pos + 2])[0]
        name = self.buf[self.pos + 2:self.pos + 2 + ln].decode("utf-8", "replace")
        self.pos += 2 + ln
        vl = struct.unpack(">H", self.buf[self.pos:self.pos + 2])[0]
        val = self.buf[self.pos + 2:self.pos + 2 + vl]
        self.pos += 2 + vl
        return tag, name, val

    def collection(self) -> dict[str, Any]:
        out: dict[str, Any] = {}
        key = ""
        while True:
            it = self.item()
            if it is None:
                return out
            tag, _name, val = it
            if tag == V_END_COLLECTION:
                return out
            if tag == V_MEMBER_NAME:
                key = val.decode()
                continue
            v = self.collection() if tag == V_BEG_COLLECTION else _decode_value(tag, val)
            if key in out:
                out[key] = (out[key] if isinstance(out[key], list) else [out[key]]) + [v]
            else:
                out[key] = v


def decode_response(buf: bytes) -> dict[str, Any]:
    if len(buf) < 8:
        raise IppError("Leere Antwort vom Drucker")
    _maj, _min, status, _rid = struct.unpack(">BBHI", buf[:8])
    rd = _Reader(buf, 8)
    groups: dict[int, list[dict[str, Any]]] = {}
    current: dict[str, Any] | None = None
    last = ""
    while rd.pos < len(buf):
        tag = buf[rd.pos]
        if tag == T_END:
            break
        if tag < 0x10:  # new group
            rd.pos += 1
            current = {}
            groups.setdefault(tag, []).append(current)
            continue
        it = rd.item()
        if it is None or current is None:
            break
        vtag, name, val = it
        v = rd.collection() if vtag == V_BEG_COLLECTION else _decode_value(vtag, val)
        if name:
            last = name
            current[name] = v
        else:  # additional value of the previous attribute
            prev = current.get(last)
            current[last] = (prev if isinstance(prev, list) else [prev]) + [v]
    def merged(tag: int) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for g in groups.get(tag, []):
            out.update(g)
        return out
    return {"status": status, "operation": merged(T_OPERATION), "printer": merged(T_PRINTER), "job": merged(T_JOB)}


# ------------------------------------------------------------------ requests

async def _post(session: aiohttp.ClientSession, uri: str, body: bytes, timeout: float) -> dict[str, Any]:
    http, _ = printer_http_url(uri)
    try:
        async with session.post(http, data=body, headers={"Content-Type": "application/ipp"},
                                timeout=aiohttp.ClientTimeout(total=timeout), ssl=False) as resp:
            if resp.status != 200:
                raise IppError(f"Drucker antwortet mit HTTP {resp.status}")
            res = decode_response(await resp.read())
    except (aiohttp.ClientError, TimeoutError) as err:
        raise IppError(f"Drucker nicht erreichbar ({err.__class__.__name__})") from err
    if res["status"] >= 0x0400:
        msg = res["operation"].get("status-message") or f"IPP-Status 0x{res['status']:04x}"
        raise IppError(f"Drucker lehnt ab: {msg}")
    return res


def _op_attrs(printer_uri: str, extra: list[tuple[str, int, Any]] | None = None) -> list[tuple[str, int, Any]]:
    return [
        ("attributes-charset", V_CHARSET, "utf-8"),
        ("attributes-natural-language", V_LANGUAGE, "de"),
        ("printer-uri", V_URI, printer_uri),
        ("requesting-user-name", V_NAME, "Restaurant Signage"),
        *(extra or []),
    ]


async def get_printer(session: aiohttp.ClientSession, uri: str) -> dict[str, Any]:
    _, printer_uri = printer_http_url(uri)
    body = encode_request(OP_GET_PRINTER_ATTRIBUTES, _op_attrs(printer_uri, [("requested-attributes", V_KEYWORD, WANTED)]))
    res = await _post(session, uri, body, 10)
    attrs = res["printer"]
    for k, v in list(attrs.items()):  # always lists for the multi-valued ones
        if k.endswith("-supported") or k in ("printer-state-reasons", "media-col-ready", "media-ready",
                                              "marker-names", "marker-levels", "marker-colors"):
            attrs[k] = v if isinstance(v, list) else [v]
    return attrs


def job_attributes(opts: dict[str, Any], supported: dict[str, Any] | None = None) -> dict[str, Any]:
    """Editor options -> IPP job template attributes (only what the printer supports, when known)."""
    sup = supported or {}
    ok = lambda key, val: not sup.get(key) or val in sup[key]  # noqa: E731
    job: dict[str, Any] = {}
    copies = max(1, min(999, int(opts.get("copies") or 1)))
    if copies > 1:
        job["copies"] = copies
    if opts.get("sides") and ok("sides-supported", opts["sides"]):
        job["sides"] = opts["sides"]
    if opts.get("color") and ok("print-color-mode-supported", opts["color"]):
        job["print-color-mode"] = opts["color"]
    if sup.get("print-scaling-supported") and "none" in sup["print-scaling-supported"]:
        job["print-scaling"] = "none"  # 100 %, the PDF already has the paper size
    col: dict[str, Any] = {}
    w, h = opts.get("width_mm"), opts.get("height_mm")
    if w and h:
        col["media-size"] = {"x-dimension": int(round(float(w) * 100)), "y-dimension": int(round(float(h) * 100))}
    if opts.get("media_type") and ok("media-type-supported", opts["media_type"]):
        col["media-type"] = opts["media_type"]
    if opts.get("media_source") and ok("media-source-supported", opts["media_source"]):
        col["media-source"] = opts["media_source"]
    if col:
        job["media-col"] = col
    return job


async def print_pdf(session: aiohttp.ClientSession, uri: str, pdf: bytes, job_name: str,
                    opts: dict[str, Any], supported: dict[str, Any] | None = None) -> dict[str, Any]:
    _, printer_uri = printer_http_url(uri)
    body = encode_request(
        OP_PRINT_JOB,
        _op_attrs(printer_uri, [("job-name", V_NAME, job_name[:200]), ("document-format", V_MIME, "application/pdf")]),
        job_attributes(opts, supported), pdf,
    )
    res = await _post(session, uri, body, 120)
    return {"job_id": res["job"].get("job-id"), "state": res["job"].get("job-state"),
            "status": res["status"], "message": res["operation"].get("status-message", "")}
