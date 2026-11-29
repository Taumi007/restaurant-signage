"""File helpers for remote management (run in executor threads)."""

from __future__ import annotations

import io
import os
from typing import Any

from PIL import Image, ImageDraw, ImageFont, ImageOps

from .const import IMAGE_EXT

# Folders below /config (or absolute HAOS shares) that may be read for imports.
ALLOWED_ROOTS = ("www", "media", "share", "/media", "/share")


def resolve_path(config_dir: str, path: str) -> str:
    """Resolve a user supplied path safely.

    Accepts 'www/x', '/local/x' (-> www/x), '/config/www/x', '/media/x', '/share/x'.
    """
    raw = (path or "").strip().replace("\\", "/")
    if raw.startswith("/local/www/"):
        raw = "www/" + raw[len("/local/www/"):]
    elif raw.startswith("/local/"):
        raw = "www/" + raw[len("/local/"):]
    elif raw.startswith("/config/"):
        raw = raw[len("/config/"):]
    if raw.startswith("/"):
        full = os.path.realpath(raw)
        allowed = [os.path.realpath(r) for r in ALLOWED_ROOTS if r.startswith("/")]
    else:
        full = os.path.realpath(os.path.join(config_dir, raw))
        allowed = [os.path.realpath(os.path.join(config_dir, r)) for r in ALLOWED_ROOTS if not r.startswith("/")]
    for root in allowed:
        if full == root or full.startswith(root + os.sep):
            return full
    raise ValueError(f"Pfad nicht erlaubt: {path} (erlaubt: www/, media/, share/)")


def list_files(config_dir: str, path: str, recursive: bool = False) -> list[dict[str, Any]]:
    """List files with size and (for images) dimensions."""
    base = resolve_path(config_dir, path)
    if not os.path.isdir(base):
        raise ValueError(f"Ordner nicht gefunden: {path}")
    result = []
    walker = os.walk(base) if recursive else [(base, [], os.listdir(base))]
    for root, _dirs, files in walker:
        if not recursive:
            dirs = [d for d in files if os.path.isdir(os.path.join(root, d))]
            for d in sorted(dirs):
                result.append({"name": d + "/", "type": "dir"})
            files = [f for f in files if os.path.isfile(os.path.join(root, f))]
        for name in sorted(files):
            if name.startswith("."):
                continue
            full = os.path.join(root, name)
            rel = os.path.relpath(full, config_dir) if full.startswith(config_dir) else full
            ext = os.path.splitext(name)[1].lower()
            item: dict[str, Any] = {"name": name, "path": rel, "bytes": os.path.getsize(full), "type": ext.lstrip(".")}
            if ext in IMAGE_EXT:
                try:
                    with Image.open(full) as img:
                        img = ImageOps.exif_transpose(img)
                        item["width"], item["height"] = img.size
                except Exception:  # noqa: BLE001
                    item["error"] = "unlesbar"
            result.append(item)
    return result


def read_bytes(full_path: str) -> bytes:
    """Read a file."""
    with open(full_path, "rb") as fh:
        return fh.read()


def _font(size: int):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # very old Pillow
        return ImageFont.load_default()


def contact_sheet(sources: list[tuple[str, str]], cols: int = 4, tile: int = 300, quality: int = 75) -> bytes:
    """Build a labelled grid of thumbnails. sources: [(path, label)]."""
    cols = max(1, min(cols, 8))
    rows = (len(sources) + cols - 1) // cols or 1
    label_h = max(18, tile // 9)
    sheet = Image.new("RGB", (cols * tile, rows * (tile + label_h)), (32, 32, 32))
    draw = ImageDraw.Draw(sheet)
    font = _font(int(label_h * 0.75))
    for idx, (path, label) in enumerate(sources):
        x = (idx % cols) * tile
        y = (idx // cols) * (tile + label_h)
        try:
            with Image.open(path) as img:
                img = ImageOps.exif_transpose(img).convert("RGB")
                img.thumbnail((tile - 6, tile - 6))
                sheet.paste(img, (x + (tile - img.width) // 2, y + (tile - img.height) // 2))
        except Exception:  # noqa: BLE001
            draw.text((x + 10, y + tile // 2), "nicht lesbar", fill=(255, 80, 80), font=font)
        draw.rectangle([x, y + tile, x + tile, y + tile + label_h], fill=(0, 0, 0))
        text = f"{idx + 1}: {label}"
        while len(text) > 4 and draw.textlength(text, font=font) > tile - 8:
            text = text[:-2]
        draw.text((x + 4, y + tile + 2), text, fill=(255, 255, 0), font=font)
        draw.rectangle([x, y, x + tile - 1, y + tile + label_h - 1], outline=(80, 80, 80))
    buf = io.BytesIO()
    sheet.save(buf, "JPEG", quality=quality)
    return buf.getvalue()


def single_preview(path: str, max_size: int = 1600, quality: int = 80) -> bytes:
    """Downscaled JPEG of one image."""
    with Image.open(path) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.thumbnail((max_size, max_size))
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=quality)
        return buf.getvalue()


def _parse_pages(spec: str | None, count: int) -> list[int]:
    if not spec:
        return list(range(count))
    pages: list[int] = []
    for part in str(spec).split(","):
        part = part.strip()
        if "-" in part:
            a, b = part.split("-", 1)
            pages.extend(range(int(a) - 1, min(int(b), count)))
        elif part:
            pages.append(int(part) - 1)
    return [p for p in pages if 0 <= p < count]


def pdf_extract(path: str, pages: str | None, with_images: bool, min_size: int) -> dict[str, Any]:
    """Extract text (and optionally embedded images) from a PDF. Needs pypdf."""
    from pypdf import PdfReader  # noqa: PLC0415

    reader = PdfReader(path)
    out: dict[str, Any] = {"page_count": len(reader.pages), "pages": [], "images": []}
    for index in _parse_pages(pages, len(reader.pages)):
        page = reader.pages[index]
        try:
            text = page.extract_text(extraction_mode="layout") or ""
        except TypeError:
            text = page.extract_text() or ""
        except Exception as err:  # noqa: BLE001
            text = f"[Text nicht lesbar: {err}]"
        # collapse long runs of spaces from layout mode
        lines = [" ".join(line.split("  ")).rstrip() for line in text.splitlines()]
        out["pages"].append({"page": index + 1, "text": "\n".join(l for l in lines if l.strip())})
        if with_images:
            try:
                for n, img in enumerate(page.images):
                    pil = img.image
                    if pil is None or min(pil.size) < min_size:
                        continue
                    buf = io.BytesIO()
                    pil.convert("RGB").save(buf, "PNG")
                    out["images"].append({
                        "page": index + 1, "index": n, "width": pil.width, "height": pil.height,
                        "png": buf.getvalue(),
                    })
            except Exception as err:  # noqa: BLE001
                out.setdefault("warnings", []).append(f"Seite {index + 1}: Bilder nicht lesbar ({err})")
    return out
