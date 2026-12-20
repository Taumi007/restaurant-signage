"""PDF für die Druckerei: RGB -> CMYK.

Der Browser kann nur RGB-PDFs erzeugen („Als PDF speichern“ im Druckdialog). Text, Linien und SVG-Logos sind
darin Vektoren. Hier werden alle Farben des PDFs nach DeviceCMYK umgerechnet, ohne etwas zu rastern:

- Flächen-/Linienfarben (rg/RG, g/G, sc/scn mit RGB-Farbraum) -> k/K
- Verläufe (Shading mit Funktion Typ 2/3, Abtastfunktion 8 Bit) -> CMYK-Stützwerte
- Bilder (RGB, ICC-RGB, Indexed) -> CMYK, verlustfrei (Flate); Transparenzmasken bleiben
- Transparenzgruppen -> Mischfarbraum DeviceCMYK; Luminanzmasken (z. B. Schatten) bleiben unverändert

Farben: eigene CMYK-Werte aus der Farbpalette (Einstellungen) haben Vorrang; Schwarz/Grau wird reines K
(kein „Buntschwarz“, das beim Druck passgenau liegen müsste); sonst einfache Umrechnung mit voller
Unbuntaufbau (GCR) – höchstens 300 % Gesamtfarbauftrag.

Mit Druckprofil (ICC, z. B. Coated FOGRA27 aus den Logo-Dateien der Designerin): Bilder werden farbmetrisch
umgerechnet (wahrnehmungsorientiert), übrige Vektorfarben relativ farbmetrisch mit Tiefenkompensierung.
Palettenfarben und Schwarz/Grau bleiben wie oben. Das Profil wird als Ausgabebedingung (OutputIntent) eingebettet.
"""
from __future__ import annotations

import io
import math
import re
import zlib
from dataclasses import dataclass, field
from typing import Any

MM_PT = 72 / 25.4
NEUTRAL_TOL = 0.04   # max-min eines RGB-Werts, bis zu dem er als Grau gilt (≈ 10/255)
BLACK_SNAP = 0.15    # dunkle Grautöne (z. B. Text #231f20) werden 100 % K
DEFAULT_CMYK = {"#000000": (0, 0, 0, 100), "#231f20": (0, 0, 0, 100), "#1d1d1b": (0, 0, 0, 100)}


def parse_cmyk(value: Any) -> tuple[float, float, float, float] | None:
    """'100 0 50 69' / '100,0,50,69' / [100,0,50,69] (Prozent) -> Tupel oder None."""
    if isinstance(value, (list, tuple)):
        parts = list(value)
    else:
        txt = str(value or "").replace(",", " ").replace(";", " ").replace("/", " ").replace("%", " ")
        parts = txt.split()
    if len(parts) != 4:
        return None
    try:
        vals = tuple(max(0.0, min(100.0, float(p))) for p in parts)
    except (TypeError, ValueError):
        return None
    return vals  # type: ignore[return-value]


def color_table(settings: dict[str, Any]) -> dict[str, tuple[float, float, float, float]]:
    """Hex -> CMYK (Prozent) aus der Farbpalette der Einstellungen, plus Schwarz-Vorgaben."""
    table = dict(DEFAULT_CMYK)
    for entry in settings.get("palette") or []:
        hexv = str(entry.get("color") or "").strip().lower()
        cmyk = parse_cmyk(entry.get("cmyk"))
        if len(hexv) == 7 and hexv.startswith("#") and cmyk:
            table[hexv] = cmyk
    return table


def _hex(r: float, g: float, b: float) -> str:
    return "#%02x%02x%02x" % tuple(max(0, min(255, round(v * 255))) for v in (r, g, b))


def rgb_to_cmyk(r: float, g: float, b: float, table: dict[str, tuple] | None = None,
                prof: IccProfile | None = None) -> tuple[float, float, float, float]:
    """RGB 0..1 -> CMYK 0..1 (Vektorfarben: Tabelle, Grau als reines K, sonst Profil oder GCR)."""
    r, g, b = (max(0.0, min(1.0, float(v))) for v in (r, g, b))
    if table:
        hit = table.get(_hex(r, g, b))
        if hit:
            return tuple(round(v / 100, 4) for v in hit)  # type: ignore[return-value]
    mx, mn = max(r, g, b), min(r, g, b)
    if mx - mn <= NEUTRAL_TOL:
        k = 1 - (r + g + b) / 3
        if k >= 1 - BLACK_SNAP:
            k = 1.0
        return (0.0, 0.0, 0.0, round(k, 4))
    if prof is not None:
        return prof.vector(r, g, b)
    k = 1 - mx
    d = 1 - k
    return (round((1 - r - k) / d, 4), round((1 - g - k) / d, 4), round((1 - b - k) / d, 4), round(k, 4))


# ---------------------------------------------------------------- Druckprofil (ICC)
def icc_info(data: bytes) -> dict[str, Any] | None:
    """Name und Eckdaten eines ICC-Profils; None wenn es kein CMYK-Ausgabeprofil ist."""
    if len(data) < 132 or data[36:40] != b"acsp":
        return None
    if data[16:20] != b"CMYK" or data[12:16] not in (b"prtr", b"spac"):
        return None
    name = ""
    count = int.from_bytes(data[128:132], "big")
    for i in range(min(count, 100)):
        sig = data[132 + i * 12:136 + i * 12]
        off = int.from_bytes(data[136 + i * 12:140 + i * 12], "big")
        ln = int.from_bytes(data[140 + i * 12:144 + i * 12], "big")
        if sig != b"desc":
            continue
        tag = data[off:off + ln]
        if tag[:4] == b"desc":  # ICC v2
            n = int.from_bytes(tag[8:12], "big")
            name = tag[12:12 + n].split(b"\0")[0].decode("latin-1", "replace")
        elif tag[:4] == b"mluc" and len(tag) >= 28:  # ICC v4
            ln0, off0 = int.from_bytes(tag[20:24], "big"), int.from_bytes(tag[24:28], "big")
            name = tag[off0:off0 + ln0].decode("utf-16-be", "replace")
        break
    name = name.strip() or "CMYK-Profil"
    m = re.search(r"(FOGRA\s?\d+|PSO[ \w]*?v\d|GRACoL\w*|SWOP\w*|ISO Coated v\d)", name, re.IGNORECASE)
    return {"name": name, "short": (m.group(1) if m else "Profil").strip(), "size": len(data)}


def extract_icc(data: bytes) -> bytes | None:
    """CMYK-Profil aus einer .icc/.icm-Datei oder eingebettet in einer PDF/AI-Datei (Ausgabebedingung oder Farbraum)."""
    if icc_info(data):
        return data
    if not data.startswith(b"%PDF"):
        return None
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    for oi in reader.trailer["/Root"].get("/OutputIntents") or []:
        prof = oi.get_object().get("/DestOutputProfile")
        if prof is not None and icc_info(raw := prof.get_object().get_data()):
            return raw
    seen: set[int] = set()
    stack: list[Any] = [reader.trailer["/Root"]]
    while stack:  # Objektbaum durchsuchen: erster ICCBased-Farbraum mit 4 Kanälen
        obj = stack.pop()
        ref = getattr(obj, "indirect_reference", None) or (obj if hasattr(obj, "idnum") else None)
        if ref is not None:
            if ref.idnum in seen:
                continue
            seen.add(ref.idnum)
        try:
            obj = obj.get_object()
        except Exception:  # noqa: BLE001
            obj = None  # defekter Verweis: überspringen
        if isinstance(obj, list):
            if len(obj) == 2 and str(obj[0]) == "/ICCBased":
                st = obj[1].get_object()
                if int(st.get("/N", 0)) == 4 and icc_info(raw := st.get_data()):
                    return raw
            stack.extend(obj)
        elif hasattr(obj, "items"):
            for k, v in obj.items():
                if k not in ("/Parent", "/Contents", "/Thumb"):
                    stack.append(v)
        if len(seen) > 20000:
            break
    return None


class IccProfile:
    """sRGB -> CMYK über ein Druckprofil (Pillow/LittleCMS)."""

    def __init__(self, data: bytes) -> None:
        from PIL import ImageCms

        info = icc_info(data)
        if not info:
            raise ValueError("Kein CMYK-Druckprofil")
        self.data, self.name, self.short = data, info["name"], info["short"]
        dst, src = ImageCms.ImageCmsProfile(io.BytesIO(data)), ImageCms.createProfile("sRGB")
        bpc = ImageCms.Flags.BLACKPOINTCOMPENSATION
        self._img = ImageCms.buildTransform(src, dst, "RGB", "CMYK", renderingIntent=ImageCms.Intent.PERCEPTUAL, flags=bpc)
        self._vec = ImageCms.buildTransform(src, dst, "RGB", "CMYK",
                                            renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC, flags=bpc)
        self._cache: dict[tuple[int, int, int], tuple[float, float, float, float]] = {}

    def vector(self, r: float, g: float, b: float) -> tuple[float, float, float, float]:
        from PIL import Image, ImageCms

        key = (round(r * 255), round(g * 255), round(b * 255))
        if key not in self._cache:
            px = ImageCms.applyTransform(Image.new("RGB", (1, 1), key), self._vec).getpixel((0, 0))
            self._cache[key] = tuple(round(v / 255, 4) for v in px)  # type: ignore[assignment]
        return self._cache[key]

    def image(self, raw: bytes, w: int, h: int) -> bytes:
        from PIL import Image, ImageCms

        return ImageCms.applyTransform(Image.frombytes("RGB", (w, h), raw), self._img).tobytes()


def _image_rgb_to_cmyk(raw: bytes, w: int = 0, h: int = 0, prof: IccProfile | None = None) -> bytes:
    """Pixel (RGB, 8 Bit) -> CMYK: mit Druckprofil farbmetrisch, sonst GCR (vektorisiert)."""
    if prof is not None:
        return prof.image(raw, w, h)
    import numpy as np

    a = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3).astype(np.float32) / 255.0
    k = 1.0 - a.max(axis=1)
    d = np.where(k < 1.0, 1.0 - k, 1.0)
    cmy = (1.0 - a - k[:, None]) / d[:, None]
    cmy[k >= 1.0] = 0.0
    out = np.concatenate([cmy, k[:, None]], axis=1)
    return (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8).tobytes()


# ---------------------------------------------------------------- PostScript-Rechenfunktionen (Typ 4)
# Chrome schreibt Verläufe mit Transparenz (z. B. Foto -> Hintergrundfarbe) als Typ-4-Funktion: die Farbe
# wird vormultipliziert und wieder durch Alpha geteilt. Hier ausgewertet und als CMYK-Stützwerte abgetastet.
_PS_ARITH = {
    "add": lambda a, b: a + b, "sub": lambda a, b: a - b, "mul": lambda a, b: a * b,
    "div": lambda a, b: a / b if b else 0.0, "idiv": lambda a, b: int(a / b) if b else 0,
    "mod": lambda a, b: int(math.fmod(a, b)) if b else 0, "exp": lambda a, b: a ** b if a or b > 0 else 0.0,
    "atan": lambda a, b: math.degrees(math.atan2(a, b)) % 360,
    "eq": lambda a, b: a == b, "ne": lambda a, b: a != b, "gt": lambda a, b: a > b, "ge": lambda a, b: a >= b,
    "lt": lambda a, b: a < b, "le": lambda a, b: a <= b, "bitshift": lambda a, b: a << b if b >= 0 else a >> -b,
}
_PS_UNARY = {
    "abs": abs, "neg": lambda a: -a, "ceiling": math.ceil, "floor": math.floor, "round": lambda a: math.floor(a + 0.5),
    "truncate": math.trunc, "cvi": int, "cvr": float, "sqrt": lambda a: math.sqrt(max(a, 0.0)),
    "sin": lambda a: math.sin(math.radians(a)), "cos": lambda a: math.cos(math.radians(a)),
    "ln": lambda a: math.log(a) if a > 0 else -1e30, "log": lambda a: math.log10(a) if a > 0 else -1e30,
}


def _ps_parse(code: str) -> list[Any]:
    """'{ ... }' -> verschachtelte Liste aus Zahlen, Operatoren (str) und Blöcken (list)."""
    toks = code.replace("{", " { ").replace("}", " } ").split()
    pos = 0

    def block() -> list[Any]:
        nonlocal pos
        out: list[Any] = []
        while pos < len(toks):
            t = toks[pos]
            pos += 1
            if t == "{":
                out.append(block())
            elif t == "}":
                return out
            elif t in ("true", "false"):
                out.append(t == "true")
            else:
                try:
                    out.append(float(t) if any(c in t for c in ".eE") else int(t))
                except ValueError:
                    out.append(t)
        return out

    prog = block()
    return prog[0] if len(prog) == 1 and isinstance(prog[0], list) else prog


def _ps_run(prog: list[Any], st: list[Any]) -> None:
    for t in prog:
        if isinstance(t, (list, bool, int, float)):
            st.append(t)
        elif t in _PS_ARITH:
            b, a = st.pop(), st.pop()
            st.append(_PS_ARITH[t](a, b))
        elif t in _PS_UNARY:
            st.append(_PS_UNARY[t](st.pop()))
        elif t in ("and", "or", "xor"):
            b, a = st.pop(), st.pop()
            if isinstance(a, bool):
                st.append({"and": a and b, "or": a or b, "xor": a != b}[t])
            else:
                st.append({"and": a & b, "or": a | b, "xor": a ^ b}[t])
        elif t == "not":
            a = st.pop()
            st.append(not a if isinstance(a, bool) else ~a)
        elif t == "if":
            body, cond = st.pop(), st.pop()
            if cond:
                _ps_run(body, st)
        elif t == "ifelse":
            b2, b1, cond = st.pop(), st.pop(), st.pop()
            _ps_run(b1 if cond else b2, st)
        elif t == "pop":
            st.pop()
        elif t == "dup":
            st.append(st[-1])
        elif t == "exch":
            st[-1], st[-2] = st[-2], st[-1]
        elif t == "copy":
            n = int(st.pop())
            if n:
                st.extend(st[-n:])
        elif t == "index":
            st.append(st[-1 - int(st.pop())])
        elif t == "roll":
            j, n = int(st.pop()), int(st.pop())
            if n:
                seg = st[-n:]
                j %= n
                st[-n:] = seg[-j:] + seg[:-j] if j else seg
        else:
            raise ValueError(f"PostScript-Operator {t!r} unbekannt")


def ps_eval(prog: list[Any], inputs: list[float], n_out: int) -> list[float]:
    st: list[Any] = list(inputs)
    _ps_run(prog, st)
    return [float(v) for v in st[-n_out:]]


@dataclass
class Report:
    pages: int = 0
    size_mm: list[float] = field(default_factory=list)
    source_mm: list[float] = field(default_factory=list)
    colors: int = 0
    images: int = 0
    shadings: int = 0
    groups: int = 0
    warnings: list[str] = field(default_factory=list)
    rgb_left: int = 0
    profile: str = ""

    def warn(self, msg: str) -> None:
        if msg not in self.warnings:
            self.warnings.append(msg)

    def as_dict(self) -> dict[str, Any]:
        return {
            "pages": self.pages, "size_mm": self.size_mm, "source_mm": self.source_mm, "colors": self.colors,
            "images": self.images, "shadings": self.shadings, "groups": self.groups, "warnings": self.warnings,
            "rgb_left": self.rgb_left, "profile": self.profile,
        }


class _Converter:
    def __init__(self, writer: Any, table: dict[str, tuple], report: Report, prof: IccProfile | None = None) -> None:
        from pypdf.generic import NameObject

        self.w = writer
        self.table = table
        self.prof = prof
        self.rep = report
        self.done: set[int] = set()
        self.masks: set[int] = set()
        self.CMYK = NameObject("/DeviceCMYK")

    # ------------------------------------------------------------ helpers
    @staticmethod
    def _key(obj: Any) -> int:
        ref = getattr(obj, "indirect_reference", None)
        return hash((ref.idnum, ref.generation)) if ref is not None else id(obj)

    def _first(self, obj: Any) -> bool:
        """True beim ersten Besuch eines Objekts (geteilte Bilder/Formulare nur einmal umrechnen)."""
        k = self._key(obj)
        if k in self.done:
            return False
        self.done.add(k)
        return True

    def cmyk(self, vals: list[Any]) -> list[Any]:
        from pypdf.generic import FloatObject

        self.rep.colors += 1
        return [FloatObject(v) for v in rgb_to_cmyk(*[float(x) for x in vals], self.table, self.prof)]

    @staticmethod
    def kind(cs: Any) -> str:
        """'rgb', 'gray', 'cmyk', 'pattern', 'indexed', 'other' für einen Farbraum."""
        cs = cs.get_object() if hasattr(cs, "get_object") else cs
        if isinstance(cs, str):
            return {"/DeviceRGB": "rgb", "/RGB": "rgb", "/CalRGB": "rgb", "/DeviceGray": "gray", "/G": "gray",
                    "/CalGray": "gray", "/DeviceCMYK": "cmyk", "/CMYK": "cmyk", "/Pattern": "pattern"}.get(cs, "other")
        if isinstance(cs, list) and cs:
            head = str(cs[0])
            if head == "/ICCBased":
                n = int(cs[1].get_object().get("/N", 3))
                return {1: "gray", 3: "rgb", 4: "cmyk"}.get(n, "other")
            if head in ("/CalRGB", "/Lab"):
                return "rgb" if head == "/CalRGB" else "other"
            if head == "/CalGray":
                return "gray"
            if head in ("/Indexed", "/I"):
                return "indexed"
            if head == "/Pattern":
                return "pattern"
        return "other"

    def _space(self, name: Any, res: Any) -> Any:
        name = str(name)
        if name in ("/DeviceRGB", "/DeviceGray", "/DeviceCMYK", "/Pattern"):
            return name
        spaces = (res.get("/ColorSpace") or {}) if res is not None else {}
        spaces = spaces.get_object() if hasattr(spaces, "get_object") else spaces
        return spaces.get(name, name) if hasattr(spaces, "get") else name

    # ------------------------------------------------------------ content streams
    def content(self, ops_owner: Any, res: Any, mask: bool = False, page: Any = None) -> None:
        """Inhalt einer Seite / eines Formulars umschreiben (mask=True: Luminanzmaske, nur durchlaufen)."""
        from pypdf.generic import ContentStream, NameObject

        res = res.get_object() if res is not None and hasattr(res, "get_object") else res
        if res is not None:
            self.resources(res, mask)
        if page is not None:
            raw = page.get_contents()
            if raw is None:
                return
        else:
            raw = ops_owner
        cs = ContentStream(raw, self.w)
        fill, stroke, stack, changed = "gray", "gray", [], False
        new_ops = []
        for operands, op in cs.operations:
            if op == b"q":
                stack.append((fill, stroke))
            elif op == b"Q" and stack:
                fill, stroke = stack.pop()
            elif mask:
                pass
            elif op in (b"rg", b"RG") and len(operands) == 3:
                operands, op, changed = self.cmyk(operands), (b"k" if op == b"rg" else b"K"), True
                if op == b"k":
                    fill = "cmyk"
                else:
                    stroke = "cmyk"
            elif op in (b"g", b"G") and len(operands) == 1:
                from pypdf.generic import FloatObject

                gray = float(operands[0])
                k = 1.0 if gray <= BLACK_SNAP else round(1 - gray, 4)
                operands = [FloatObject(0), FloatObject(0), FloatObject(0), FloatObject(k)]
                op, changed = (b"k" if op == b"g" else b"K"), True
                self.rep.colors += 1
            elif op in (b"cs", b"CS") and len(operands) == 1:
                kind = self.kind(self._space(operands[0], res))
                if kind == "rgb":
                    operands, changed = [NameObject("/DeviceCMYK")], True
                    kind = "rgb>cmyk"
                if op == b"cs":
                    fill = kind
                else:
                    stroke = kind
            elif op in (b"sc", b"scn", b"SC", b"SCN"):
                cur = fill if op in (b"sc", b"scn") else stroke
                if cur == "rgb>cmyk" and len(operands) == 3:
                    operands, changed = self.cmyk(operands), True
                elif cur == "rgb":
                    self.rep.warn("Eine Farbe in einem unbekannten RGB-Farbraum blieb RGB.")
            elif op == b"Do" and res is not None:
                self.xobject(operands[0], res, mask)
            elif op == b"sh" and res is not None:
                sh = (res.get("/Shading") or {}).get(operands[0]) if res.get("/Shading") else None
                if sh is not None:
                    self.shading(sh.get_object())
            elif op == b"INLINE IMAGE":
                self.rep.warn("Ein eingebettetes Inline-Bild wurde nicht umgewandelt.")
            new_ops.append((operands, op))
        if changed:
            cs.operations = new_ops
            if page is not None:
                page.replace_contents(cs)
            else:
                ops_owner.set_data(cs.get_data())

    def resources(self, res: Any, mask: bool) -> None:
        for gs in (res.get("/ExtGState") or {}).values() if res.get("/ExtGState") else []:
            gs = gs.get_object()
            sm = gs.get("/SMask")
            if hasattr(sm, "get") and sm.get("/G") is not None:
                self.masks.add(self._key(sm["/G"].get_object()))
        if mask:
            return
        for pat in (res.get("/Pattern") or {}).values() if res.get("/Pattern") else []:
            pat = pat.get_object()
            if not self._first(pat):
                continue
            if int(pat.get("/PatternType", 0)) == 2:
                self.shading(pat["/Shading"].get_object())
            elif int(pat.get("/PatternType", 0)) == 1:
                self.content(pat, pat.get("/Resources"))
        for sh in (res.get("/Shading") or {}).values() if res.get("/Shading") else []:
            self.shading(sh.get_object())

    def xobject(self, name: Any, res: Any, mask: bool) -> None:
        from pypdf.generic import NameObject

        xo = (res.get("/XObject") or {}).get(name) if res.get("/XObject") else None
        if xo is None:
            return
        xo = xo.get_object()
        is_mask = mask or self._key(xo) in self.masks
        if not self._first(xo):
            return
        sub = xo.get("/Subtype")
        if sub == "/Form":
            grp = xo.get("/Group")
            if not is_mask and hasattr(grp, "get") and grp.get("/CS") is not None and self.kind(grp["/CS"]) == "rgb":
                grp.get_object()[NameObject("/CS")] = self.CMYK
                self.rep.groups += 1
            self.content(xo, xo.get("/Resources"), mask=is_mask)
        elif sub == "/Image" and not is_mask:
            self.image(xo)

    # ------------------------------------------------------------ shadings / functions
    def shading(self, sh: Any) -> None:
        from pypdf.generic import ArrayObject, NameObject

        if not self._first(sh) or self.kind(sh.get("/ColorSpace", "/DeviceGray")) != "rgb":
            return
        fn = sh.get("/Function")
        if fn is None:
            self.rep.warn("Ein Verlauf ohne Funktion (Gitter) blieb RGB.")
            return
        fns = fn if isinstance(fn, list) else [fn]
        if not isinstance(fn, list) and int(fn.get_object().get("/FunctionType", -1)) == 4:
            sampled = self.sample_ps(fn.get_object())
            if sampled is None:
                return
            sh[NameObject("/Function")] = sampled
            fns = []
        if isinstance(fn, list):
            self.rep.warn("Ein Verlauf mit getrennten Farbfunktionen blieb RGB.")
            return
        if not all(self.function(f.get_object()) for f in fns):
            return
        sh[NameObject("/ColorSpace")] = self.CMYK
        bg = sh.get("/Background")
        if bg is not None and len(bg) == 3:
            sh[NameObject("/Background")] = ArrayObject(self.cmyk(bg))
        self.rep.shadings += 1

    PS_SAMPLES_1D = 1024
    PS_SAMPLES_2D = 160

    def sample_ps(self, fn: Any) -> Any:
        """Typ-4-Funktion (RGB) -> Abtastfunktion Typ 0 mit CMYK-Werten; None, wenn nicht auswertbar."""
        from pypdf.generic import ArrayObject, DecodedStreamObject, NameObject, NumberObject

        dom = [float(v) for v in fn.get("/Domain", [])]
        rng = fn.get("/Range", [])
        n_in = len(dom) // 2
        if n_in not in (1, 2) or len(rng) != 6:
            self.rep.warn("Ein Verlauf mit einer besonderen Farbfunktion blieb RGB.")
            return None
        try:
            prog = _ps_parse(fn.get_data().decode("latin-1"))

            def at(*xs: float) -> tuple:
                return rgb_to_cmyk(*ps_eval(prog, list(xs), 3), self.table, self.prof)

            def axis(i: int, n: int) -> list[float]:
                a, b = dom[2 * i], dom[2 * i + 1]
                return [a + (b - a) * k / (n - 1) for k in range(n)]

            if n_in == 1:
                xs = axis(0, self.PS_SAMPLES_1D)
                vals, size = [at(x) for x in xs], [len(xs)]
            else:
                # hängt die Farbe nur von einer Eingabe ab (lineare Verläufe), genügt dort eine feine Achse
                probe0 = axis(0, 9)
                probe1 = axis(1, 9)
                dep0 = any(at(x, probe1[0]) != at(probe0[0], probe1[0]) for x in probe0)
                dep1 = any(at(probe0[4], y) != at(probe0[4], probe1[0]) for y in probe1) or any(
                    at(probe0[k], probe1[0]) != at(probe0[k], probe1[-1]) for k in range(9))
                n0 = self.PS_SAMPLES_1D if dep0 and not dep1 else (self.PS_SAMPLES_2D if dep0 else 2)
                n1 = self.PS_SAMPLES_1D if dep1 and not dep0 else (self.PS_SAMPLES_2D if dep1 else 2)
                xs, ys = axis(0, n0), axis(1, n1)
                vals, size = [at(x, y) for y in ys for x in xs], [n0, n1]
        except Exception:  # noqa: BLE001 – unbekannte Konstrukte: lieber RGB lassen als falsch umrechnen
            self.rep.warn("Ein Verlauf mit einer besonderen Farbfunktion blieb RGB.")
            return None
        out = DecodedStreamObject()
        out.set_data(bytes(max(0, min(255, round(v * 255))) for c in vals for v in c))
        out[NameObject("/FunctionType")] = NumberObject(0)
        out[NameObject("/Domain")] = ArrayObject(list(fn["/Domain"]))
        out[NameObject("/Range")] = ArrayObject([NumberObject(v) for v in (0, 1, 0, 1, 0, 1, 0, 1)])
        out[NameObject("/Size")] = ArrayObject([NumberObject(n) for n in size])
        out[NameObject("/BitsPerSample")] = NumberObject(8)
        out = out.flate_encode()
        self.rep.colors += 1
        return self.w._add_object(out)  # noqa: SLF001

    def function(self, fn: Any) -> bool:
        from pypdf.generic import ArrayObject, NameObject, NumberObject

        if not self._first(fn):
            return True
        ftype = int(fn.get("/FunctionType", -1))
        if ftype == 2:
            c0 = fn.get("/C0", [0, 0, 0])
            c1 = fn.get("/C1", [1, 1, 1])
            if len(c0) != 3 or len(c1) != 3:
                return False
            fn[NameObject("/C0")] = ArrayObject(self.cmyk(c0))
            fn[NameObject("/C1")] = ArrayObject(self.cmyk(c1))
            if "/Range" in fn:
                fn[NameObject("/Range")] = ArrayObject([NumberObject(v) for v in (0, 1, 0, 1, 0, 1, 0, 1)])
            return True
        if ftype == 3:
            return all(self.function(f.get_object()) for f in fn.get("/Functions", []))
        if ftype == 0 and int(fn.get("/BitsPerSample", 0)) == 8 and len(fn.get("/Range", [])) == 6:
            data = fn.get_data()
            if len(data) % 3:
                return False
            out = bytearray()
            for i in range(0, len(data), 3):
                c = rgb_to_cmyk(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, self.table, self.prof)
                out += bytes(round(v * 255) for v in c)
            self._set_stream(fn, bytes(out))
            fn[NameObject("/Range")] = ArrayObject([NumberObject(v) for v in (0, 1, 0, 1, 0, 1, 0, 1)])
            return True
        self.rep.warn("Ein Verlauf mit einer besonderen Farbfunktion blieb RGB.")
        return False

    # ------------------------------------------------------------ images
    @staticmethod
    def _set_stream(obj: Any, raw: bytes) -> None:
        from pypdf.generic import NameObject

        obj._data = zlib.compress(raw, 6)  # noqa: SLF001 – pypdf hat keine öffentliche API für „schon kodiert“
        obj[NameObject("/Filter")] = NameObject("/FlateDecode")
        for k in ("/DecodeParms", "/DL"):
            if k in obj:
                del obj[k]

    def image(self, im: Any) -> None:
        from pypdf.generic import ArrayObject, ByteStringObject, NameObject, NumberObject

        cs = im.get("/ColorSpace")
        kind = self.kind(cs) if cs is not None else "other"
        if im.get("/ImageMask") or kind in ("gray", "cmyk"):
            return
        w, h = int(im["/Width"]), int(im["/Height"])
        if kind == "indexed":
            base, hival, lookup = cs[1], int(cs[2]), cs[3].get_object()
            if self.kind(base) != "rgb":
                return
            data = lookup.get_data() if hasattr(lookup, "get_data") else bytes(lookup)
            cmyk = bytearray()
            for i in range(hival + 1):
                r, g, b = data[i * 3:i * 3 + 3]
                cmyk += bytes(round(v * 255) for v in rgb_to_cmyk(r / 255, g / 255, b / 255, prof=self.prof))
            im[NameObject("/ColorSpace")] = ArrayObject([NameObject("/Indexed"), self.CMYK, NumberObject(hival),
                                                         ByteStringObject(bytes(cmyk))])
            self.rep.images += 1
            return
        if kind != "rgb":
            self.rep.warn("Ein Bild in einem unbekannten Farbraum blieb unverändert.")
            return
        filters = im.get("/Filter")
        filters = [str(f) for f in filters] if isinstance(filters, list) else [str(filters)] if filters else []
        if any(f in ("/DCTDecode", "/DCT", "/JPXDecode") for f in filters):
            from PIL import Image

            raw_enc = im._data if not filters[:-1] else im.get_data()  # noqa: SLF001
            pil = Image.open(io.BytesIO(raw_enc)).convert("RGB")
            if pil.size != (w, h):
                pil = pil.resize((w, h))
            rgb = pil.tobytes()
        else:
            if int(im.get("/BitsPerComponent", 8)) != 8:
                self.rep.warn("Ein Bild mit ungewöhnlicher Farbtiefe blieb RGB.")
                return
            rgb = im.get_data()
        if len(rgb) < w * h * 3:
            self.rep.warn("Ein Bild konnte nicht gelesen werden und blieb RGB.")
            return
        self._set_stream(im, _image_rgb_to_cmyk(rgb[: w * h * 3], w, h, self.prof))
        im[NameObject("/ColorSpace")] = self.CMYK
        im[NameObject("/BitsPerComponent")] = NumberObject(8)
        if "/Decode" in im:
            del im["/Decode"]
        self.rep.images += 1


def _count_rgb(writer: Any) -> int:
    """Nachkontrolle: verbleibende RGB-Operatoren/-Farbräume auf den Seiten (ohne Masken)."""
    from pypdf.generic import ContentStream

    n = 0
    for page in writer.pages:
        raw = page.get_contents()
        if raw is None:
            continue
        for _, op in ContentStream(raw, writer).operations:
            if op in (b"rg", b"RG"):
                n += 1
    return n


def _add_output_intent(writer: Any, prof: IccProfile) -> None:
    """Druckprofil als Ausgabebedingung einbetten (die Druckerei sieht, wofür die Datei separiert ist)."""
    from pypdf.generic import (
        ArrayObject,
        DecodedStreamObject,
        DictionaryObject,
        NameObject,
        NumberObject,
        TextStringObject,
    )

    icc = DecodedStreamObject()
    icc.set_data(prof.data)
    icc[NameObject("/N")] = NumberObject(4)
    icc = icc.flate_encode()
    intent = DictionaryObject({
        NameObject("/Type"): NameObject("/OutputIntent"),
        NameObject("/S"): NameObject("/GTS_PDFX"),
        NameObject("/OutputConditionIdentifier"): TextStringObject(prof.name),
        NameObject("/Info"): TextStringObject(prof.name),
        NameObject("/DestOutputProfile"): writer._add_object(icc),
    })
    writer._root_object[NameObject("/OutputIntents")] = ArrayObject([writer._add_object(intent)])


def convert(data: bytes, settings: dict[str, Any], w_mm: float | None = None, h_mm: float | None = None,
            title: str = "", profile: bytes | None = None) -> tuple[bytes, dict[str, Any]]:
    """RGB-PDF (aus dem Browser) -> CMYK-PDF. Gibt (pdf, bericht) zurück; profile = ICC-Druckprofil (optional)."""
    from pypdf import PdfReader, PdfWriter, Transformation
    from pypdf.generic import NameObject, RectangleObject

    reader = PdfReader(io.BytesIO(data))
    writer = PdfWriter(clone_from=reader)
    rep = Report(pages=len(writer.pages))
    prof = IccProfile(profile) if profile else None
    conv = _Converter(writer, color_table(settings), rep, prof)
    for page in writer.pages:
        box = page.mediabox
        sw, shh = float(box.width) / MM_PT, float(box.height) / MM_PT
        if not rep.source_mm:
            rep.source_mm = [round(sw, 1), round(shh, 1)]
        grp = page.get("/Group")
        if hasattr(grp, "get") and grp.get("/CS") is not None and conv.kind(grp["/CS"]) == "rgb":
            grp.get_object()[NameObject("/CS")] = conv.CMYK
            rep.groups += 1
        conv.content(None, page.get("/Resources"), page=page)
        for annot in page.get("/Annots") or []:
            ap = annot.get_object().get("/AP")
            if hasattr(ap, "get"):
                for k in ("/N", "/R", "/D"):
                    s = ap.get(k)
                    if s is not None and hasattr(s.get_object(), "get_data"):
                        conv.content(s.get_object(), s.get_object().get("/Resources"))
        # exakte Dokumentgröße (Chrome rundet auf ganze Pixel): Inhalt minimal skalieren, Boxen setzen
        if w_mm and h_mm:
            tw, th = w_mm * MM_PT, h_mm * MM_PT
            if abs(tw - float(box.width)) > 0.01 or abs(th - float(box.height)) > 0.01:
                if abs(tw / float(box.width) - 1) < 0.02 and abs(th / float(box.height) - 1) < 0.02:
                    page.add_transformation(Transformation().translate(-float(box.left), -float(box.bottom))
                                            .scale(tw / float(box.width), th / float(box.height)))
                    rect = RectangleObject([0, 0, tw, th])
                    for k in ("/MediaBox", "/CropBox", "/TrimBox", "/BleedBox", "/ArtBox"):
                        page[NameObject(k)] = rect
                else:
                    rep.warn("Die Seitengröße im PDF passt nicht zum Dokument – wurde im Druckdialog ein anderes "
                             "Papierformat oder Ränder gewählt?")
        page[NameObject("/TrimBox")] = page.mediabox
        if not rep.size_mm:
            rep.size_mm = [round(float(page.mediabox.width) / MM_PT, 1), round(float(page.mediabox.height) / MM_PT, 1)]
    # Type3-Schriften: Glyphen können Farben enthalten
    for page in writer.pages:
        for font in ((page.get("/Resources") or {}).get("/Font") or {}).values():
            font = font.get_object()
            if font.get("/Subtype") == "/Type3" and conv._first(font):  # noqa: SLF001
                for proc in (font.get("/CharProcs") or {}).values():
                    conv.content(proc.get_object(), font.get("/Resources"))
    for page in writer.pages:
        page.compress_content_streams()
    rep.rgb_left = _count_rgb(writer)
    if rep.rgb_left:
        rep.warn(f"{rep.rgb_left} Farbangaben blieben RGB.")
    if prof is not None:
        _add_output_intent(writer, prof)
        rep.profile = prof.name
    writer.add_metadata({"/Title": title or "Druckdatei", "/Producer": "Restaurant Signage (CMYK)",
                         "/Creator": "Restaurant Signage – Druckkarten-Editor"})
    writer.compress_identical_objects()  # Standard: Doppelte zusammenfassen, Verwaistes entfernen (pypdf 5–7)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue(), rep.as_dict()
