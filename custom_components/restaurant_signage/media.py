"""Image handling (runs in executor threads)."""

from __future__ import annotations

import io
import os
import re
import uuid
from typing import Any

from PIL import Image, ImageEnhance, ImageOps

from .const import VIDEO_EXT


def _open(path: str) -> Image.Image:
    img = Image.open(path)
    img = ImageOps.exif_transpose(img)
    return img


def image_size(path: str) -> tuple[int, int]:
    """Return size of an image after EXIF rotation."""
    with Image.open(path) as img:
        img = ImageOps.exif_transpose(img)
        return img.size


def _to_rgb(img: Image.Image) -> Image.Image:
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        return img.convert("RGBA")
    if img.mode != "RGB":
        return img.convert("RGB")
    return img


def process_image(
    src: str,
    dest_dir: str,
    opts: dict[str, Any] | None = None,
    max_long_edge: int = 3840,
    quality: int = 82,
) -> dict[str, Any]:
    """Crop / rotate / enhance / resize an image and save as WebP.

    opts:
      rotate: 0/90/180/270 (clockwise), flip_h, flip_v
      crop: {x, y, w, h} in pixel coordinates of the rotated original
      width / height: target output size (optional, keeps crop aspect if only one)
      brightness / contrast / saturation / sharpness: factors (1.0 = unchanged)
      quality, max_long_edge, format ("webp" | "jpeg" | "png")
    """
    opts = opts or {}
    img = _to_rgb(_open(src))
    rotate = int(opts.get("rotate") or 0) % 360
    if rotate:
        img = img.rotate(-rotate, expand=True)
    if opts.get("flip_h"):
        img = ImageOps.mirror(img)
    if opts.get("flip_v"):
        img = ImageOps.flip(img)

    crop = opts.get("crop")
    if crop:
        x = max(0, int(round(float(crop.get("x", 0)))))
        y = max(0, int(round(float(crop.get("y", 0)))))
        w = int(round(float(crop.get("w", img.width))))
        h = int(round(float(crop.get("h", img.height))))
        x2, y2 = min(img.width, x + w), min(img.height, y + h)
        if x2 - x > 4 and y2 - y > 4:
            img = img.crop((x, y, x2, y2))

    for key, enhancer in (
        ("brightness", ImageEnhance.Brightness),
        ("contrast", ImageEnhance.Contrast),
        ("saturation", ImageEnhance.Color),
        ("sharpness", ImageEnhance.Sharpness),
    ):
        factor = opts.get(key)
        if factor is not None and abs(float(factor) - 1.0) > 0.01:
            if img.mode == "RGBA":
                alpha = img.getchannel("A")
                img = enhancer(img.convert("RGB")).enhance(float(factor)).convert("RGBA")
                img.putalpha(alpha)
            else:
                img = enhancer(img).enhance(float(factor))

    target_w, target_h = opts.get("width"), opts.get("height")
    if target_w and target_h:
        img = ImageOps.fit(img, (int(target_w), int(target_h)), Image.Resampling.LANCZOS)
    else:
        limit = int(opts.get("max_long_edge") or max_long_edge)
        if max(img.size) > limit:
            img.thumbnail((limit, limit), Image.Resampling.LANCZOS)

    fmt = (opts.get("format") or "webp").lower()
    quality = int(opts.get("quality") or quality)
    ext = {"webp": "webp", "jpeg": "jpg", "jpg": "jpg", "png": "png"}.get(fmt, "webp")
    name = f"{uuid.uuid4().hex[:12]}.{ext}"
    path = os.path.join(dest_dir, name)
    buf = io.BytesIO()
    if ext == "webp":
        img.save(buf, "WEBP", quality=quality, method=5)
    elif ext == "jpg":
        img.convert("RGB").save(buf, "JPEG", quality=quality, optimize=True, progressive=True)
    else:
        img.save(buf, "PNG", optimize=True)
    with open(path, "wb") as fh:
        fh.write(buf.getvalue())
    _save_thumb(img, dest_dir, name)
    return {"file": name, "width": img.width, "height": img.height, "bytes": buf.tell()}


THUMB_DIR = "thumbs"
THUMB_EDGE = 480


def thumb_name(optimized: str) -> str:
    """File name of the thumbnail belonging to an optimized image (inside THUMB_DIR)."""
    return os.path.splitext(optimized)[0] + ".webp"


def _save_thumb(img: Image.Image, media_dir: str, optimized: str) -> None:
    thumb = img.copy()
    thumb.thumbnail((THUMB_EDGE, THUMB_EDGE), Image.Resampling.LANCZOS)
    os.makedirs(os.path.join(media_dir, THUMB_DIR), exist_ok=True)
    thumb.save(os.path.join(media_dir, THUMB_DIR, thumb_name(optimized)), "WEBP", quality=72, method=4)


def ensure_thumbs(media_dir: str, optimized_files: list[str]) -> int:
    """Create missing thumbnails (used after updates and imports). Returns the number created."""
    created = 0
    for name in optimized_files:
        if not name or "/" in name or "\\" in name:
            continue
        src = os.path.join(media_dir, name)
        if os.path.splitext(name)[1].lower() in VIDEO_EXT:  # Video: Vorschau aus dem Standbild
            src = os.path.join(media_dir, poster_name(name))
        if os.path.splitext(name)[1].lower() == ".svg":  # Vektorgrafik: dient selbst als Vorschau
            continue
        if not os.path.isfile(src) or os.path.isfile(os.path.join(media_dir, THUMB_DIR, thumb_name(name))):
            continue
        try:
            with Image.open(src) as img:
                _save_thumb(_to_rgb(ImageOps.exif_transpose(img)), media_dir, name)
            created += 1
        except Exception:  # noqa: BLE001
            continue
    return created


def poster_name(video: str) -> str:
    """File name of the still image (poster) belonging to a video (inside the media dir)."""
    return os.path.splitext(video)[0] + "_poster.webp"


def save_poster(media_dir: str, video: str, content: bytes) -> int:
    """Store the poster frame of a video (sent by the browser) as WebP plus thumbnail; returns its size."""
    with Image.open(io.BytesIO(content)) as img:
        img = _to_rgb(img)
        if max(img.size) > 1920:
            img.thumbnail((1920, 1920), Image.Resampling.LANCZOS)
        img.save(os.path.join(media_dir, poster_name(video)), "WEBP", quality=80, method=4)
        _save_thumb(img, media_dir, video)
    return os.path.getsize(os.path.join(media_dir, poster_name(video)))


def write_file(path: str, content: bytes) -> None:
    """Write bytes to disk."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(content)


def remove_files(directory: str, names: list[str]) -> None:
    """Delete files, ignoring missing ones."""
    for name in names:
        if not name or "/" in name or "\\" in name:
            continue
        for path in (os.path.join(directory, name), os.path.join(directory, THUMB_DIR, thumb_name(name))):
            try:
                os.remove(path)
            except FileNotFoundError:
                pass


def remove_orphans(media_dir: str, keep: set[str]) -> int:
    """Delete optimized files / posters / thumbnails no media entry refers to any more. Returns the count."""
    removed = 0
    keep_thumbs = {thumb_name(n) for n in keep if n}
    for directory, wanted in ((media_dir, keep), (os.path.join(media_dir, THUMB_DIR), keep_thumbs)):
        try:
            names = os.listdir(directory)
        except FileNotFoundError:
            continue
        for name in names:
            path = os.path.join(directory, name)
            if name in wanted or name.startswith(".") or not os.path.isfile(path):
                continue  # sub folders (fonts, thumbs) and referenced files stay
            try:
                os.remove(path)
                removed += 1
            except OSError:
                continue
    return removed


# ---------------------------------------------------------------- SVG (Vektor-Logos)
SVG_NS = "http://www.w3.org/2000/svg"
XLINK_NS = "http://www.w3.org/1999/xlink"
# Elemente, die Code ausführen, fremde Inhalte nachladen oder sich bewegen – fliegen raus
_SVG_DROP = {"script", "foreignobject", "iframe", "object", "embed", "audio", "video", "animate", "set",
             "animatetransform", "animatemotion", "handler", "listener", "metadata"}
_URL_RE = re.compile(r"url\(\s*(['\"]?)(?!#)[^)]*\)", re.I)


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower() if isinstance(tag, str) else ""


def _svg_len(value: str | None) -> float:
    m = re.match(r"\s*([0-9.]+)\s*(px|pt|mm|cm|in)?\s*$", value or "")
    if not m:
        return 0.0
    f = {"pt": 4 / 3, "mm": 96 / 25.4, "cm": 96 / 2.54, "in": 96.0}.get(m.group(2) or "", 1.0)
    return float(m.group(1)) * f


def sanitize_svg(content: bytes) -> tuple[bytes, int, int]:
    """SVG prüfen und entschärfen: ohne Skripte, Ereignisse, externe Verweise und DOCTYPE/Entities.

    Gibt (bereinigte Datei, Breite, Höhe in px) zurück; ValueError bei ungültigen Dateien.
    """
    import xml.etree.ElementTree as ET

    text = content.decode("utf-8-sig", errors="strict") if content[:3] != b"\xff\xfe" else content.decode("utf-16")
    if "<!ENTITY" in text.upper():
        raise ValueError("SVG mit Entity-Definitionen wird nicht angenommen – bitte als einfache SVG (SVG 1.1) speichern")
    text = re.sub(r"<!DOCTYPE[^>]*>", "", text, flags=re.I)
    text = re.sub(r"<\?xml[^>]*\?>", "", text, count=1).strip()
    try:
        root = ET.fromstring(text)
    except ET.ParseError as err:
        raise ValueError(f"Keine gültige SVG-Datei ({err})") from err
    if _local(root.tag) != "svg":
        raise ValueError("Keine SVG-Datei")

    def clean(el) -> None:
        for child in list(el):
            if _local(child.tag) in _SVG_DROP or not isinstance(child.tag, str):
                el.remove(child)
                continue
            clean(child)
        for key in list(el.attrib):
            name, val = _local(key), el.attrib[key]
            low = re.sub(r"\s+", "", val).lower()
            if name.startswith("on") or "javascript:" in low or "vbscript:" in low:
                del el.attrib[key]
            elif name == "href" and not (val.startswith("#") or low.startswith("data:image/png")
                                         or low.startswith("data:image/jpeg") or low.startswith("data:image/webp")):
                del el.attrib[key]
            elif name == "style" or _URL_RE.search(val):
                el.attrib[key] = _URL_RE.sub("none", val)
        if _local(el.tag) == "style" and el.text:
            el.text = _URL_RE.sub("none", re.sub(r"@import[^;]*;?", "", el.text, flags=re.I))

    clean(root)
    w, h = _svg_len(root.get("width")), _svg_len(root.get("height"))
    vb = [float(v) for v in re.split(r"[\s,]+", (root.get("viewBox") or "").strip()) if v] if root.get("viewBox") else []
    if len(vb) == 4 and vb[2] > 0 and vb[3] > 0:
        if not w and not h:
            w, h = vb[2], vb[3]
        elif not h:
            h = w * vb[3] / vb[2]
        elif not w:
            w = h * vb[2] / vb[3]
    elif w and h:
        root.set("viewBox", f"0 0 {w:g} {h:g}")  # damit sich das Logo frei skalieren lässt
    if not w or not h:
        raise ValueError("SVG ohne Größe (width/height oder viewBox fehlt)")
    root.set("width", f"{w:g}")
    root.set("height", f"{h:g}")
    ET.register_namespace("", SVG_NS)
    ET.register_namespace("xlink", XLINK_NS)
    out = ET.tostring(root, encoding="utf-8", xml_declaration=True)
    return out, round(w), round(h)
