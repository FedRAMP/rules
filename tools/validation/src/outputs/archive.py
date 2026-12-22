"""Read the ZIP container only. Never extract paths or interpret member JSON."""
from base64 import b64encode
import json
import sys
from zipfile import ZipFile

limit = 200 * 1024 * 1024
with ZipFile(sys.argv[1]) as archive:
    names = set()
    for item in archive.infolist():
        if not item.filename.endswith(".json"):
            continue
        if item.filename in names:
            raise ValueError("Ambiguous JSON member " + item.filename)
        names.add(item.filename)
        limit -= item.file_size
        if limit < 0 or item.file_size > 50 * 1024 * 1024:
            raise ValueError("Oversized JSON members")
        print(json.dumps([item.filename, b64encode(archive.read(item)).decode("ascii")]))
