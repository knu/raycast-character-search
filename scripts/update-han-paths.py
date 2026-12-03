"""Generate the bundled Han preview paths using FontTools and the brotli CLI."""

import argparse
import gzip
import json
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from fontTools.misc.roundTools import otRound
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import SVGPath
from fontTools.ttLib import TTFont
from glyph_paths import code_range, font_paths, verified_bytes, write_paths

ROOT = Path(__file__).resolve().parents[1]
# https://kamichikoichi.github.io/jigmo/Jigmo-20250912.zip
JIGMO_SHA256 = "5744c7386d129475d87607ca66d043c8793c65448adeaedc921b6931890e5d0b"
# https://glyphwiki.org/glyph/u2b81e-g.svg
GLYPHWIKI_SHA256 = "b714209154be3d0f78d47d30478ed4e122bf40ed5f33d34a6c4060f0e803f7d0"


def han_code_points() -> set[int]:
    with gzip.open(ROOT / "assets/catalog.json.gz", "rt", encoding="utf-8") as file:
        catalog = json.load(file)
    codes = set()
    for value, name in catalog["names"]:
        if name.startswith(("CJK UNIFIED IDEOGRAPH-", "CJK COMPATIBILITY IDEOGRAPH-")):
            codes.update(code_range(value))
    return codes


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
