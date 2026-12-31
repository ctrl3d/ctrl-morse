"""Bundle only the distributable font files, specimens and artwork."""

from pathlib import Path
from string import ascii_lowercase, ascii_uppercase, digits
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

OUTPUT = Path(__file__).resolve().parents[2] / "output"
FILES = (
    "CTRL-Morse-Regular.ttf",
    "CTRL-Morse-Regular.woff2",
    "CTRL-Morse-Glyphs.svg",
    "CTRL-Morse.png",
    "CTRL-Morse.svg",
    "CTRL-Morse-Lowercase.png",
    "CTRL-Morse-Lowercase.svg",
    "index.html",
    "README.md",
    "glyphs.json",
    *(f"svg/lowercase/{char}.svg" for char in ascii_lowercase),
    *(f"svg/{char}.svg" for char in ascii_uppercase + digits),
)


def main():
    # Read before opening the destination so an incomplete build cannot
    # overwrite a previous archive. Ignore test screenshots and stale output.
    files = {name: (OUTPUT / "ctrl-morse" / name).read_bytes() for name in FILES}
    destination = OUTPUT / "ctrl-morse-kit.zip"
    with ZipFile(destination, "w") as archive:
        for name, data in files.items():
            # Fixed timestamps and permissions keep the archive reproducible.
            entry = ZipInfo(f"ctrl-morse/{name}", date_time=(1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    print(f"{destination.name} ({len(files)} files)")


if __name__ == "__main__":
    main()
