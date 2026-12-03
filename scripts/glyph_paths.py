"""Build indexed, compressed SVG outlines for the character previews."""

import hashlib
import json
import struct
import subprocess
from collections import defaultdict
from pathlib import Path
from tempfile import NamedTemporaryFile

from fontTools.misc.roundTools import otRound
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

PAGE_SIZE = 256
PAGE_COUNT = 0x110000 // PAGE_SIZE


def verified_bytes(path: Path, sha256: str) -> bytes:
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != sha256:
        raise ValueError(f"Unexpected SHA-256 for {path.name}")
    return data


def code_range(value: str) -> range:
    first, _, last = value.partition("..")
    return range(int(first, 16), int(last or first, 16) + 1)


def font_paths(font: TTFont, codes: set[int], *, fit: bool = False) -> dict[int, str]:
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    em_scale = 176 / font["head"].unitsPerEm
    metrics = font["OS/2"]
    midline = (metrics.sTypoAscender + metrics.sTypoDescender) / 2
    paths = {}
    for code in codes & cmap.keys():
        glyph = glyphs[cmap[code]]
        scale = em_scale
        if fit:
            bounds = BoundsPen(glyphs)
            glyph.draw(bounds)
            if bounds.bounds is None:
                continue
            xmin, ymin, xmax, ymax = bounds.bounds
            extent = max(xmax - xmin, ymax - ymin)
            if not extent:
                continue
            scale = min(scale, 192 / extent)
        left = 112 - scale * glyph.width / 2
        baseline = 112 + scale * midline
        if fit:
            # Keep positions within the font cell unless the outline would clip.
            left = min(max(left, 16 - scale * xmin), 208 - scale * xmax)
            baseline = min(max(baseline, 16 + scale * ymax), 208 + scale * ymin)
        pen = SVGPathPen(glyphs, ntos=lambda value: str(otRound(value)))
        glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, left, baseline)))
        if path := pen.getCommands():
            paths[code] = path
    return paths


def write_paths(destination: Path, paths: dict[int, str]) -> None:
    pages: dict[int, dict[int, str]] = defaultdict(dict)
    for code, path in sorted(paths.items()):
        page, index = divmod(code, PAGE_SIZE)
        pages[page][index] = path

    # Each pair of offsets bounds one independently compressed 256-code-point page.
    with NamedTemporaryFile(dir=destination.parent, delete_on_close=False) as file:
        file.seek(4 * (PAGE_COUNT + 1))
        offsets = []
        for page in range(PAGE_COUNT):
            offsets.append(file.tell())
            if page in pages:
                data = json.dumps(pages[page], separators=(",", ":")).encode("ascii")
                compressed = subprocess.run(
                    ["brotli", "--quality=9", "--stdout"],
                    input=data,
                    capture_output=True,
                    check=True,
                )
                file.write(compressed.stdout)
        offsets.append(file.tell())
        file.seek(0)
        file.write(struct.pack(f"<{len(offsets)}I", *offsets))
        file.close()
        staged = Path(file.name)
        staged.chmod(0o644)
        staged.replace(destination)
