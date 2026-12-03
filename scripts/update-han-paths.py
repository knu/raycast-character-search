"""Generate the bundled Han preview paths using FontTools and the brotli CLI."""

import argparse
import gzip
import hashlib
import json
import struct
import subprocess
from collections import defaultdict
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZipFile

from fontTools.misc.roundTools import otRound
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import SVGPath
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
# https://kamichikoichi.github.io/jigmo/Jigmo-20250912.zip
JIGMO_SHA256 = "5744c7386d129475d87607ca66d043c8793c65448adeaedc921b6931890e5d0b"
# https://glyphwiki.org/glyph/u2b81e-g.svg
GLYPHWIKI_SHA256 = "b714209154be3d0f78d47d30478ed4e122bf40ed5f33d34a6c4060f0e803f7d0"
PAGE_SIZE = 256
PAGE_COUNT = 0x110000 // PAGE_SIZE


def verified_bytes(path: Path, sha256: str) -> bytes:
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != sha256:
        raise ValueError(f"Unexpected SHA-256 for {path.name}")
    return data


def han_code_points() -> set[int]:
    with gzip.open(ROOT / "assets/catalog.json.gz", "rt", encoding="utf-8") as file:
        catalog = json.load(file)
    codes = set()
    for code_range, name in catalog["names"]:
        if name.startswith(("CJK UNIFIED IDEOGRAPH-", "CJK COMPATIBILITY IDEOGRAPH-")):
            first, _, last = code_range.partition("..")
            codes.update(range(int(first, 16), int(last or first, 16) + 1))
    return codes


def font_paths(font: TTFont, codes: set[int]) -> dict[int, str]:
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    scale = 176 / font["head"].unitsPerEm
    metrics = font["OS/2"]
    baseline = 112 + scale * (metrics.sTypoAscender + metrics.sTypoDescender) / 2
    paths = {}
    for code in codes & cmap.keys():
        glyph = glyphs[cmap[code]]
        pen = SVGPathPen(glyphs, ntos=lambda value: str(otRound(value)))
        left = 112 - scale * glyph.width / 2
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


def main(archive: Path, glyphwiki: Path) -> None:
    codes = han_code_points()
    paths = {}
    with ZipFile(BytesIO(verified_bytes(archive, JIGMO_SHA256))) as source:
        for name in ("Jigmo.ttf", "Jigmo2.ttf", "Jigmo3.ttf"):
            with TTFont(BytesIO(source.read(name))) as font:
                paths.update(font_paths(font, codes - paths.keys()))
        license_text = source.read("LICENSE.txt").decode("utf-8")

    # Unicode 18 added U+2B81E after the Jigmo release.
    svg = SVGPath.fromstring(verified_bytes(glyphwiki, GLYPHWIKI_SHA256))
    pen = SVGPathPen(None, ntos=lambda value: str(otRound(value)))
    svg.draw(TransformPen(pen, (0.88, 0, 0, 0.88, 24, 24)))
    paths.setdefault(0x2B81E, pen.getCommands())

    write_paths(ROOT / "assets/han-paths.bin", paths)
    (ROOT / "assets/LICENSE-Jigmo.txt").write_text(
        "Jigmo (2025-09-12), Koichi Kamichi and GlyphWiki contributors\n"
        "https://kamichikoichi.github.io/jigmo/\n\n"
        "The U+2B81E outline comes from GlyphWiki (u2b81e-g).\n"
        "https://glyphwiki.org/wiki/u2b81e-g\n"
        "GlyphWiki permits reuse, modification, and redistribution of glyph data.\n"
        "https://glyphwiki.org/wiki/GlyphWiki:データ・記事のライセンス\n\n"
        + license_text.replace("\r\n", "\n").rstrip()
        + "\n",
        encoding="utf-8",
    )
    print(f"{len(codes & paths.keys()):,} of {len(codes):,} Han ideographs")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Jigmo-20250912.zip")
    parser.add_argument("glyphwiki", type=Path, help="u2b81e-g.svg")
    args = parser.parse_args()
    main(args.archive, args.glyphwiki)
