"""Compare the monochrome TTF and WOFF2 with the original polygons."""

import argparse
import json
from itertools import groupby
from pathlib import Path
from string import ascii_letters, digits

from fontTools.agl import UV2AGL
from fontTools.misc.roundTools import otRound
from fontTools.ttLib import TTFont
from fontTools.ttLib.sfnt import calcChecksum


def ring(points):
    # A contour may start at any corner, in either winding direction.
    return min(path[i:] + path[:i] for path in (points, points[::-1]) for i in range(len(path)))


def check_shape(font, name, contours, advance):
    glyph = font["glyf"][name]
    assert glyph.numberOfContours == len(contours) > 0, (name, "contour count")
    coords, ends, flags = glyph.getCoordinates(font["glyf"])
    assert all(flag & 1 for flag in flags), (name, "unexpected curve")
    start = 0
    for i, (outline, end) in enumerate(zip(contours, ends)):
        points = ((otRound(x), 700 - otRound(y)) for x, y in outline)
        expected = [pt for pt, _ in groupby(points)]
        if expected[0] == expected[-1]:
            expected.pop()
        actual = list(coords[start : end + 1])
        assert ring(actual) == ring(expected), (name, "vertices", i)
        edges = zip(actual, actual[1:] + actual[:1])
        area = sum(x * v - y * u for (x, y), (u, v) in edges)
        assert area < 0, (name, "non-clockwise exterior", i)
        start = end + 1
    left = min(x for x, _ in coords)
    assert font["hmtx"][name] == (otRound(advance), left), (name, "metrics")


def check(path, source):
    family = "CTRL Morse"
    ps_name = "CTRLMorse-Regular"
    glyphs = source["glyphs"]
    assert source["family"] == "CTRL Morse"
    assert glyphs.keys() == set(ascii_letters + digits)
    expected = {32: "space", 160: "space"}
    for char in glyphs:
        expected[ord(char)] = UV2AGL[ord(char)]
    with TTFont(path, checkChecksums=2) as font:
        if path.suffix == ".ttf":
            assert font.flavor is None and calcChecksum(path.read_bytes()) == 0xB1B0AFBA
        else:
            assert font.flavor == "woff2"
            assert (font.flavorData.majorVersion, font.flavorData.minorVersion) == (0, 400)
        names = {
            1: family, 2: "Regular", 3: f"0.400;NONE;{ps_name}",
            4: family + " Regular", 5: "Version 0.400", 6: ps_name,
            16: family, 17: "Regular",
        }
        for key, value in names.items():
            records = {r.toUnicode() for r in font["name"].names if r.nameID == key}
            assert records == {value}, ("name", key, records)
        head = font["head"]
        assert head.unitsPerEm == 1000 and round(head.fontRevision, 3) == 0.400
        assert head.yMin == -180, "descenders should reach design y=880"
        os2, hhea = font["OS/2"], font["hhea"]
        assert (os2.sCapHeight, os2.sxHeight, os2.fsType) == (700, 520, 0)
        assert (os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap) == (800, -200, 0)
        assert (os2.usWinAscent, os2.usWinDescent) == (800, 200)
        assert (hhea.ascent, hhea.descent, hhea.lineGap) == (800, -200, 0)
        assert font["maxp"].numGlyphs == len(glyphs) + 2
        assert font.getGlyphID(".notdef") == 0 and font["glyf"][".notdef"].numberOfContours > 0
        assert font["glyf"]["space"].numberOfContours == 0
        assert font["hmtx"]["space"] == (otRound(source.get("spaceAdvance", 350)), 0)
        cmap = font.getBestCmap()
        assert cmap == expected
        assert len({font.getGlyphID(cmap[ord(char)]) for char in glyphs}) == 62
        for table in font["cmap"].tables:
            if table.isUnicode():
                assert table.cmap == expected, ("cmap", table.platformID)
        for char, item in glyphs.items():
            check_shape(font, UV2AGL[ord(char)], item["contours"], item["advance"])
        assert "COLR" not in font and "CPAL" not in font
    print(f"{path.name}: {len(glyphs)} designs, {len(expected)} mapped characters verified")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run this check without Python's -O option.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output_dir", type=Path)
    folder = parser.parse_args().output_dir
    source = json.loads((folder / "glyphs.json").read_text(encoding="utf-8"))
    for extension in ("ttf", "woff2"):
        check(folder / f"CTRL-Morse-Regular.{extension}", source)
