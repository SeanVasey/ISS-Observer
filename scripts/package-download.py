"""Package the reviewed offline tracker and artwork. No network access."""

import json
import re
from datetime import date
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / "docs" / "brand"
PUBLIC = ROOT / "public"
OUTPUT = ROOT / "artifacts"


def release_date():
    """Use a consistent timestamp across builds of the same release."""
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    log = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    match = re.search(rf"^## \[{re.escape(version)}\] — (\d{{4}}-\d{{2}}-\d{{2}})", log, re.M)
    if not match:
        raise ValueError(f"Missing changelog date for version {version}")
    return date.fromisoformat(match.group(1)).timetuple()[:3] + (0, 0, 0)


def write_archive(name, files):
    stamp = release_date()
    target = OUTPUT / name
    tmp = target.with_suffix(".tmp")
    with ZipFile(tmp, "w") as archive:
        for entry, source in sorted(files.items()):
            info = ZipInfo(entry, date_time=stamp)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, source.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(tmp) as archive:
        for entry, source in files.items():
            if archive.read(entry) != source.read_bytes():
                raise ValueError(f"Unexpected contents in {entry}")
    tmp.replace(target)
    print(f"Verified {name} ({len(files)} files, {target.stat().st_size:,} bytes)")


def main():
    icons = {
        "ISS-Observer-AppStore-1024.png": BRAND / "iss-observer-1024.png",
        "Variations.png": BRAND / "variations.png",
        **{path.name: path for path in PUBLIC.glob("*.png")},
    }
    marks = {"Icon": PUBLIC / "iss-icon-ios.svg", "on-dark": PUBLIC / "iss-icon.svg"}
    for key in ["on-light", "ink", "white"]:
        marks[key] = BRAND / (key + ".svg")
    for key, path in marks.items():
        icons[f"ISS-Observer-{key}.svg"] = path
        icons[f"ISS-Observer-{key}.png"] = OUTPUT / "icons" / (key + ".png")
    shared = {"LICENSE.txt": ROOT / "LICENSE"}
    write_archive("ISS-Observer-Icons.zip", {**icons, **shared})
    write_archive("ISS-Observer-Offline.zip", {
        **shared,
        **{"ISS-Observer-Icons/" + name: path for name, path in icons.items()},
        "ISS-Observer.html": OUTPUT / "ISS-Observer.html",
        "ISS-Observer-Research.pdf": ROOT / "docs" / "ISS-Observer-Research.pdf",
        "READ-ME.txt": ROOT / "docs" / "downloads" / "READ-ME.txt",
        "Software-licenses.txt": ROOT / "dist" / "licenses.txt",
    })


if __name__ == "__main__":
    main()
