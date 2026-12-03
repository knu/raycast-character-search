"""Generate kana and symbol previews using FontTools and the brotli CLI."""

import argparse
import gzip
import json
from io import BytesIO
from pathlib import Path

from fontTools.ttLib import TTFont
from glyph_paths import code_range, font_paths, verified_bytes, write_paths

ROOT = Path(__file__).resolve().parents[1]
# https://github.com/google/fonts/tree/a3ce071dcb9e6fee84b92523b8064a9eee8742ad/ofl
# https://unifoundry.com/pub/unifont/unifont-18.0.02/font-builds/
# Fonts earlier in the list have priority.
FONTS = (
    (
        "notoserifhentaigana/NotoSerifHentaigana[wght].ttf",
        "94d31f3669977a8464d7f4c6597a2c0bacab636e70548e1a3184ffc7e0a5abf1",
    ),
    (
        "notomusic/NotoMusic-Regular.ttf",
        "aeb2998c380f5807cda77e1d94e4ac596429cb74d4fffb8da279d4f3144c0eae",
    ),
    (
        "notosanssymbols2/NotoSansSymbols2-Regular.ttf",
        "7d5fb73b7ca67a6798101741f5d280a3d016a56a197afcd4199dbb57b4b82a21",
    ),
    (
        "notosanssymbols/NotoSansSymbols[wght].ttf",
        "f7e7e04b4a24b6c78893d50cbfd2b2f6cae49617ab047bfef668d252adb128f7",
    ),
    (
        "unifont_upper-18.0.02.otf",
        "3d2b61b5f5b30cd161932f5d0dd6c66a65bcb8e3a25d2430aebe21f2f875140d",
    ),
    (
        "unifont-18.0.02.otf",
        "0ff8da810d395c4211187c4a2dcb5e0daf93a97e175ffc68f1a96d99d622a8e7",
    ),
)

BLOCKS = {
    "Kana Extended-B",
    "Kana Supplement",
    "Kana Extended-A",
    "Small Kana Extension",
    "Katakana Phonetic Extensions",
    "Block Elements",
    "Box Drawing",
    "Braille Patterns",
    "Domino Tiles",
    "Mahjong Tiles",
    "Miscellaneous Technical",
    "Playing Cards",
}
BLOCK_TERMS = {
    "Arrows",
    "Dingbats",
    "Enclosed",
    "Geometric",
    "Mathematical",
    "Musical",
    "Symbols",
}


def preview_codes() -> set[int]:
    with gzip.open(ROOT / "assets/catalog.json.gz", "rt", encoding="utf-8") as file:
        catalog = json.load(file)
    named = {code for value, _ in catalog["names"] for code in code_range(value)}
    emoji = {int(value, 16) for value, _ in catalog["emoji"] if " " not in value}
    codes = set()
    for value, name in catalog["blocks"]:
        if name != "Combining Diacritical Marks for Symbols" and (
            name in BLOCKS or BLOCK_TERMS.intersection(name.split())
        ):
            codes.update(code_range(value))
    # Ideographic Space and Braille Pattern Blank have no visible outline.
    return (codes & named) - emoji - {0x2800, 0x3000}


def main(source: Path) -> None:
    codes = preview_codes()
    paths = {}
    for name, sha256 in FONTS:
        with TTFont(BytesIO(verified_bytes(source / name, sha256))) as font:
            paths.update(font_paths(font, codes - paths.keys(), fit=True))

    write_paths(ROOT / "assets/kana-symbol-paths.bin", paths)
    print(f"{len(paths):,} of {len(codes):,} kana and symbols")
    if missing := codes - paths.keys():
        print(
            "Without an outline: "
            + ", ".join(f"U+{code:04X}" for code in sorted(missing))
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "source", type=Path, help="Directory with the pinned font files"
    )
    main(parser.parse_args().source)
