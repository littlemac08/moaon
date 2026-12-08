"""Reproducibly build (or verify) the user-installable Chrome extension archive."""
from io import BytesIO
from pathlib import Path
import sys
from zipfile import ZipFile, ZipInfo

source = Path(__file__).resolve().parent
archive = source.parents[1] / "public/work/moaon-chatgpt.zip"
files = ("manifest.json", "monitor.js", "worker.js", "popup.html", "popup.css", "popup.js")
buffer = BytesIO()
with ZipFile(buffer, "w") as output:
    for name in files:
        item = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
        item.create_system = 3
        item.external_attr = 0o100644 << 16
        output.writestr(item, (source / name).read_bytes())
if sys.argv[1:] == ["--check"]:
    if not archive.is_file() or archive.read_bytes() != buffer.getvalue():
        sys.exit("Regenerate public/work/moaon-chatgpt.zip with package.py")
else:
    archive.parent.mkdir(parents=True, exist_ok=True)
    archive.write_bytes(buffer.getvalue())
