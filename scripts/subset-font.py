"""Build dist/vendor/komorebi-jp.* — the label font — from Noto Sans JP.

The scene draws every sign, poster and price tag on a canvas with the CSS family
"Komorebi". That family is a subset of Noto Sans JP (SIL OFL 1.1), limited to the
weights the labels use (500 for sub-lines, 700 for main text; default 700).

Source font (not committed, 9.6 MB):
  https://github.com/google/fonts/raw/main/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf

Usage (run from the repository root):
  python scripts/subset-font.py <NotoSansJP[wght].ttf> dist/vendor/komorebi-jp.ttf
  python scripts/subset-font.py <src> dist/vendor/komorebi-jp.woff2      # WOFF2 needs `brotli`
  python scripts/subset-font.py <src> <out> --all                        # copy the full font (development)
  python scripts/subset-font.py <src> <out> --extra "追加する文字"

Without --all, the subset keeps: printable ASCII, Latin-1, common punctuation and symbols,
all hiragana and katakana, full-width forms, a few counting kanji, and every non-ASCII
character that appears anywhere in dist/src/**/*.js and dist/index.html. Re-run it after
adding or changing label text.
"""
import argparse
import pathlib
import shutil
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

RESERVE_RANGES = [
    (0x20, 0x7E),      # ASCII
    (0xA0, 0xFF),      # Latin-1 (¥ × ÷ ° ...)
    (0x2010, 0x2027),  # dashes, quotes, bullets, ellipsis
    (0x2030, 0x203B),  # ‰ ′ ″ ※
    (0x2190, 0x2193),  # arrows
    (0x3000, 0x303F),  # CJK symbols and punctuation
    (0x3041, 0x3096),  # hiragana
    (0x3099, 0x309F),  # kana voicing marks, ゝゞゟ
    (0x30A0, 0x30FF),  # katakana
    (0xFF01, 0xFF5E),  # full-width ASCII
    (0xFF61, 0xFF9F),  # half-width katakana
]
RESERVE_CHARS = '〒℃★☆○●◎△▲▽▼□■◇◆♪一二三四五六七八九十百千万円年月日時分秒曜火水木金土'


def used_characters(root: pathlib.Path) -> set:
    files = list((root / 'dist' / 'src').rglob('*.js')) + [root / 'dist' / 'index.html']
    chars = set()
    for path in files:
        if path.exists():
            chars.update(ch for ch in path.read_text(encoding='utf-8') if ord(ch) > 0x7E)
    return chars


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('source', help='NotoSansJP[wght].ttf')
    ap.add_argument('output', help='.ttf or .woff2')
    ap.add_argument('--all', action='store_true', help='copy the full font unchanged (development build)')
    ap.add_argument('--extra', default='', help='additional characters to keep')
    ap.add_argument('--root', default='.', help='repository root (default: current directory)')
    args = ap.parse_args()
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')

    out = pathlib.Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    if args.all:
        # The full 17k-glyph font overflows fontTools' GSUB/GPOS packing when instanced, so the
        # development build ships the variable font as is; @font-face (font-weight: 500 700)
        # keeps the browser inside the weights the labels use.
        shutil.copyfile(args.source, out)
        print(f'{out}  {out.stat().st_size / 1024:.0f} KB  (full variable font, development only)')
        return 0

    font = TTFont(args.source)
    cmap = font.getBestCmap()
    wanted = {cp for lo, hi in RESERVE_RANGES for cp in range(lo, hi + 1)}
    wanted |= {ord(c) for c in RESERVE_CHARS + args.extra}
    wanted |= {ord(c) for c in used_characters(pathlib.Path(args.root))}
    missing = sorted(chr(cp) for cp in wanted if cp not in cmap and cp > 0x7E and not 0x3000 <= cp <= 0x30FF)
    if missing:
        print('not in the source font (skipped):', ''.join(missing))

    # Subset first (small tables, fast), then pin the weight axis.
    options = subset.Options()  # default layout features: what canvas text actually uses
    options.hinting = False
    options.name_IDs = ['*']
    options.notdef_outline = True
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=sorted(cp for cp in wanted if cp in cmap))
    subsetter.subset(font)
    if 'fvar' in font:
        # Keep a 500..700 weight range with 700 (Bold) as the default instance.
        font = instancer.instantiateVariableFont(font, {'wght': (500, 700, 700)})

    font.flavor = 'woff2' if out.suffix.lower() == '.woff2' else None
    font.save(out)
    print(f'{out}  {out.stat().st_size / 1024:.0f} KB  {font["maxp"].numGlyphs} glyphs  '
          f'{len(font.getBestCmap())} code points')
    return 0


if __name__ == '__main__':
    sys.exit(main())
