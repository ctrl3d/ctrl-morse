"""Compile the CTRL Morse polygon source into reproducible TTF and WOFF2 files."""

import argparse
import json
import math
from pathlib import Path
from string import ascii_lowercase, ascii_uppercase, digits

from fontTools.agl import UV2AGL
from fontTools.fontBuilder import FontBuilder
from fontTools.misc.roundTools import otRound
from fontTools.misc.timeTools import timestampSinceEpoch
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.woff2 import WOFF2FlavorData


FAMILY = "CTRL Morse"
VERSION = "0.400"
CHARACTERS = ascii_uppercase + digits + ascii_lowercase
CAP, X_HEIGHT = 700, 520
UPM = 1000
ASCENT, DESCENT = 800, -200
# Fix both TrueType timestamps to the Unix epoch, independent of build time.
STAMP = timestampSinceEpoch(0)


def units(value):
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError("expected a finite design coordinate")
    return otRound(value)


def advance(value):
    width = units(value)
    if not 1 <= width <= 32767:
        raise ValueError("advance must be between 1 and 32767 units")
    return width


def draw_ring(pen, contour, *, hole=False):
    # Flip the design's downward Y axis, retaining its horizontal origin.
    points = []
    for x, y in contour:
        point = (units(x), CAP - units(y))
        if not points or point != points[-1]:
            points.append(point)
    if points and points[0] == points[-1]:
        points.pop()
    area = sum(x * v - y * u for (x, y), (u, v) in zip(points, points[1:] + points[:1]))
    if not area:
        raise ValueError("contour has zero area after rounding")
    # TrueType exteriors wind clockwise. Only .notdef has a counter.
    if (area > 0) != hole:
        points.reverse()
    pen.moveTo(points[0])
    for point in points[1:]:
        pen.lineTo(point)
    pen.closePath()


def outline(contours):
    if not contours:
        raise ValueError("empty outline")
    pen = TTGlyphPen(None)
    for contour in contours:
        draw_ring(pen, contour)
    return pen.glyph()


def build(source):
    if source["family"] != FAMILY:
        raise ValueError(f"expected family {FAMILY!r}")
    letters = source["glyphs"]
    missing = set(CHARACTERS) - letters.keys()
    extra = letters.keys() - set(CHARACTERS)
    if missing or extra:
        raise ValueError(f"missing {sorted(missing)}, unsupported {sorted(extra)}")

    pen = TTGlyphPen(None)
    draw_ring(pen, [(60, 0), (540, 0), (540, CAP), (60, CAP)])
    draw_ring(pen, [(120, 60), (480, 60), (480, CAP - 60), (120, CAP - 60)], hole=True)
    outlines = {".notdef": pen.glyph(), "space": TTGlyphPen(None).glyph()}
    widths = {".notdef": 600, "space": advance(source.get("spaceAdvance", 350))}
    cmap = {32: "space", 160: "space"}
    for char in CHARACTERS:
        item = letters[char]
        name = UV2AGL[ord(char)]
        try:
            outlines[name] = outline(item["contours"])
            widths[name] = advance(item["advance"])
        except (KeyError, ValueError, TypeError) as error:
            raise ValueError(f"{char}: {error}") from error
        cmap[ord(char)] = name
    ps_name = FAMILY.replace(" ", "") + "-Regular"
    font = FontBuilder(UPM, isTTF=True)
    font.setupHead(unitsPerEm=UPM, fontRevision=float(VERSION), created=STAMP, modified=STAMP)
    font.setupGlyphOrder(list(outlines))
    font.setupCharacterMap(cmap)
    font.setupGlyf(outlines)
    font.setupHorizontalMetrics({
        name: (widths[name], glyph.xMin) for name, glyph in outlines.items()
    })
    font.setupHorizontalHeader(ascent=ASCENT, descent=DESCENT, lineGap=0)
    font.setupNameTable({
        "familyName": FAMILY,
        "styleName": "Regular",
        "uniqueFontIdentifier": f"{VERSION};NONE;{ps_name}",
        "fullName": f"{FAMILY} Regular",
        "version": f"Version {VERSION}",
        "psName": ps_name,
        "typographicFamily": FAMILY,
        "typographicSubfamily": "Regular",
    })
    font.setupOS2(
        version=4,
        achVendID="NONE",
        fsType=0,
        fsSelection=0xC0,  # REGULAR | USE_TYPO_METRICS
        sTypoAscender=ASCENT,
        sTypoDescender=DESCENT,
        sTypoLineGap=0,
        usWinAscent=max(ASCENT, max(g.yMax for g in outlines.values())),
        usWinDescent=max(-DESCENT, -min(g.yMin for g in outlines.values())),
        sxHeight=X_HEIGHT,
        sCapHeight=CAP,
        yStrikeoutPosition=CAP // 2,
        yStrikeoutSize=50,
        usMaxContext=1,
    )
    font.setupPost(underlinePosition=-95, underlineThickness=50)
    return font


def save(font, directory, variant):
    ttf = directory / f"CTRL-Morse-{variant}.ttf"
    woff = ttf.with_suffix(".woff2")
    font.save(ttf)
    font.flavor = "woff2"
    font.flavorData = WOFF2FlavorData()
    # The WOFF2 container stores separate integer major/minor fields.
    font.flavorData.majorVersion, font.flavorData.minorVersion = map(int, VERSION.split("."))
    font.save(woff)
    for file in (ttf, woff):
        print(f"{file} ({file.stat().st_size} bytes)")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input_json", type=Path)
    parser.add_argument("output_dir", type=Path)
    args = parser.parse_args()
    try:
        source = json.loads(args.input_json.read_text(encoding="utf-8"))
        regular = build(source).font
        args.output_dir.mkdir(parents=True, exist_ok=True)
        save(regular, args.output_dir, "Regular")
    except (OSError, KeyError, ValueError, TypeError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
