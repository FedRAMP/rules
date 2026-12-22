"""Local build adapter only. Never enter release.main, prepare, or GitHub."""
import importlib.util
import json
import re
from pathlib import Path
import sys

spec = importlib.util.spec_from_file_location("release", sys.argv[1])
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)

rules = Path("input.json").read_bytes()
schema = Path("contract.json").read_bytes()
output = Path("artifacts")
datasets = {}
for stem, args in release.EXPORTS.items():
    name = "-".join(args)
    if not re.fullmatch("[A-Za-z0-9][A-Za-z0-9_-]*", name):
        raise ValueError("Invalid export name")
    path = output / "exports" / (name + ".json")
    if path.is_file():
        datasets[stem] = path.read_bytes()

# Keep boundary selection independent of packaging failures, and vice versa.
problems = {}
if Path("consolidated.yml").exists():
    try:
        info = release.json_load(rules)["info"]
        rows = release.changelog_entries(Path("consolidated.yml"), info, publish=False)
        manifest = {"included_versions": [row["version"] for row in rows]}
        (output / "manifest.json").write_text(json.dumps(manifest))
    except Exception as error:
        problems["manifest"] = str(error)
try:
    (output / "release.zip").write_bytes(release.make_zip(rules, schema, datasets))
except Exception as error:
    problems["archive"] = str(error)
print(json.dumps(problems))
