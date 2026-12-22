"""Offline workflow preparation and integrity checks. No service client or credentials."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import release

ROOT = Path(__file__).resolve().parents[2]
GENERATOR = "tools/export-profile.ts"
PLAN = "tools/validation/src/outputs/dispatch.ts"
INPUTS = (release.RULES, "schemas/" + release.SCHEMA, "CHANGELOG.yml", GENERATOR,
          "tools/fedramp-rules.config.json", "tools/release/release.py", PLAN,
          "tools/validation.config.json", "tools/package.json", "tools/validation/package.json",
          "tools/bun.lock", "tools/validation/bun.lock",
          "tools/release/requirements.txt", "mise.toml")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def inputs():
    # The production command resolves its own configuration. Ensure it
    # actually uses the files selected for the release.
    config = release.json_load((ROOT / "tools/fedramp-rules.config.json").read_bytes())
    for key, name in (("rulesFile", release.RULES), ("schemaFile", "schemas/" + release.SCHEMA)):
        release.require((ROOT / "tools" / config[key]).resolve() == ROOT / name,
                        f"Exporter {key} must resolve to {name}")
    paths = [ROOT / name for name in INPUTS]
    paths.extend((ROOT / "tools/src").rglob("*.ts"))
    return {str(path.relative_to(ROOT)): sha(path.read_bytes()) for path in paths}


def identity(output, commit, original=None):
    """Bind the checked files to this checkout and the dispatched revision."""
    release.require(re.fullmatch("[0-9a-f]{40}", commit), "Expected full commit SHA")
    release.require(not output.is_symlink() and not (output / "tools").is_symlink(),
                    "Candidate directories must not be links")

    def read(name):
        file = output / name
        release.require(file.is_file() and not file.is_symlink(), f"Invalid candidate file {name}")
        return file.read_bytes()

    manifest = release.json_load(read("manifest.json"))
    evidence = release.json_load(read("evidence.json"))
    info = release.json_load((ROOT / release.RULES).read_bytes())["info"]
    version = release.release_name(info)
    asset = f"{release.BASE}-{version}.zip"
    release.require(manifest["version"] == version and manifest["commit"] == commit
                    and manifest["asset"] == evidence["asset"] == asset
                    and evidence["release"] is True, "Wrong candidate version, commit or asset")
    current = inputs()
    if original is not None:
        release.require(current == original, "Inputs changed during preparation")
    files = {name: sha(read(name)) for name in
             (asset, "manifest.json", "release-notes.md", "evidence.json", GENERATOR)}
    release.require(evidence["source"] == current[release.RULES]
                    and evidence["schema"] == current["schemas/" + release.SCHEMA]
                    and evidence["generator"] == files[GENERATOR] == current[GENERATOR],
                    "Candidate input or generator changed")
    return sha(json.dumps([commit, current, files], sort_keys=True).encode())


def prepare(output, commit):
    original = inputs()
    output.mkdir()
    calls = []
    manifest = release.prepare(ROOT, output, commit, calls=calls)
    env = {"PATH": os.environ["PATH"], "NO_COLOR": "1"}
    plan = subprocess.run(["bun", "--no-install", "--no-env-file", PLAN,
                           release.RULES, "schemas/" + release.SCHEMA],
                          cwd=ROOT, env=env, stdout=subprocess.PIPE, check=True)
    evidence = release.json_load(plan.stdout)
    for args in evidence.pop("unsupported"):
        # If the production profile list is stale, retain the actual outcome
        # above. The shared verifier will report the unexpected download.
        name = "-".join(args)
        if any(call["name"] == name for call in calls):
            continue
        result = subprocess.run(["bun", "--no-install", "--no-env-file", GENERATOR, *args],
                                cwd=ROOT, env=env, capture_output=True, timeout=60)
        release.require(result.returncode >= 0, f"Interrupted request {name}")
        calls.append(dict(name=name, exit=result.returncode, bytes=len(result.stdout),
                          stderr=result.stderr.decode().strip()))
    evidence.update(release=True, calls=calls, asset=manifest["asset"])
    (output / "tools").mkdir()
    (output / GENERATOR).write_bytes((ROOT / GENERATOR).read_bytes())
    (output / "evidence.json").write_text(json.dumps(evidence, indent=2) + "\n")
    return identity(output, commit, original)


def check(output, commit, digest):
    release.require(identity(output, commit) == digest, "Prepared candidate digest mismatch")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["prepare", "check"])
    parser.add_argument("output", type=Path)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--digest")
    args = parser.parse_args()
    if args.mode == "prepare":
        print(prepare(args.output, args.commit))
    else:
        check(args.output, args.commit, args.digest)
        print("Candidate SHA-256 verified", args.digest)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        if isinstance(error, subprocess.CalledProcessError) and error.stderr:
            print(error.stderr.decode(errors="replace"), file=sys.stderr)
        sys.exit(f"Candidate {error}")
