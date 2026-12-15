"""Subset Shippori Mincho B1 ExtraBold (the Japanese display face) to the characters MAGI shows.

The full font is ~15 MB; the app only sets fixed Japanese labels in it, so a subset of the kanji used
in src/ plus kana, CJK punctuation and ASCII is ~100x smaller. Anything else falls back to Noto Sans JP.

Run after adding new Japanese labels (tests/unit/fonts.test.ts fails until you do):
    pip install fonttools brotli
    curl -LO https://raw.githubusercontent.com/google/fonts/main/ofl/shipporiminchob1/ShipporiMinchoB1-ExtraBold.ttf
    python scripts/subset-display-font.py ShipporiMinchoB1-ExtraBold.ttf
"""
import pathlib
import sys

from fontTools import subset

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "src/assets/fonts/shippori-mincho-b1-800-magi.woff2"
LIST = ROOT / "src/assets/fonts/shippori-subset.txt"


def kanji_in_src() -> str:
    chars = set()
    for ext in ("*.svelte", "*.ts", "*.css"):
        for p in (ROOT / "src").rglob(ext):
            for ch in p.read_text(encoding="utf-8"):
                if 0x3400 <= ord(ch) <= 0x9FFF:
                    chars.add(ch)
    return "".join(sorted(chars))


def main(src: str) -> None:
    kanji = kanji_in_src()
    ranges = [(0x20, 0x7E), (0xB7, 0xB7), (0x3000, 0x303F), (0x3040, 0x309F), (0x30A0, 0x30FF), (0xFF01, 0xFF60)]
    unicodes = {ord(c) for c in kanji} | {u for a, b in ranges for u in range(a, b + 1)}
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    font = subset.load_font(src, opts)
    s = subset.Subsetter(opts)
    s.populate(unicodes=unicodes)
    s.subset(font)
    subset.save_font(font, str(OUT), opts)
    LIST.write_text(kanji + "\n", encoding="utf-8")
    print(f"{OUT.name}: {OUT.stat().st_size} bytes, {len(kanji)} kanji")


if __name__ == "__main__":
    main(sys.argv[1])
