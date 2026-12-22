"""Rebuild the small web fonts from whatever text the scene currently uses.

Needs fontTools + brotli, and two OFL fonts installed locally:
Source Han Serif CN Heavy, Noto Sans SC (variable). Run from the project root.
"""
import glob, os
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

LOCAL = os.path.expandvars(r'%LOCALAPPDATA%\Microsoft\Windows\Fonts')
SERIF = os.path.join(LOCAL, 'SourceHanSerifCN-Heavy.otf')
SANS = os.path.expandvars(r'%WINDIR%\Fonts\NotoSansSC-VF.ttf')

text = ''.join(open(p, encoding='utf8').read() for p in glob.glob('dist/*.js') + ['dist/index.html'])
used = {c for c in text if ord(c) > 126} | {chr(i) for i in range(32, 127)}
have = {chr(c) for c in TTFont('dist/vendor/komorebi-jp.ttf').getBestCmap()}


def build(font, chars, out, family):
    cmap = font.getBestCmap()
    missing = sorted(c for c in chars if ord(c) not in cmap)
    opts = subset.Options(flavor='woff2', layout_features=['kern', 'palt', 'vert'], hinting=False, name_IDs=[0, 13, 14], notdef_outline=True)
    s = subset.Subsetter(opts); s.populate(text=''.join(chars)); s.subset(font)
    for nid, val in ((1, family), (2, 'Regular'), (4, family), (6, family.replace(' ', ''))):
        font['name'].setName(val, nid, 3, 1, 0x409)
    font.flavor = 'woff2'; font.save(out)
    print(out, len(chars), 'chars', os.path.getsize(out) // 1024, 'KB', 'missing:', ascii(''.join(missing)))


build(TTFont(SERIF), sorted(used), 'dist/vendor/ame-mincho.woff2', 'Ame Mincho')
extra = sorted(used - have)
if extra:
    sans = instancer.instantiateVariableFont(TTFont(SANS), {'wght': 700})
    build(sans, extra, 'dist/vendor/komorebi-extra.woff2', 'Komorebi Extra')
