"""Workflow-only preview or publication. Never prepare or regenerate assets here."""
import argparse
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import candidate
import release


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["preview", "publish"])
    args = parser.parse_args()
    env = os.environ
    write = args.mode == "publish"
    release.require(env["GITHUB_ACTIONS"] == "true" and env["GITHUB_EVENT_NAME"] == "workflow_dispatch",
                    "Use the manually dispatched release workflow")
    release.require(env["DRY_RUN"] in ("true", "false") and env["FORCE_REPLACE"] in ("true", "false"),
                    "Missing release selections")
    release.require(not write or env["DRY_RUN"] == "false", "Cannot publish a preview")
    output = Path(env["RUNNER_TEMP"]) / "candidate"
    commit = env["GITHUB_SHA"]
    candidate.check(output, commit, env["CANDIDATE_DIGEST"])
    # Check eligibility before the preview of a requested write and again in
    # the separate writer. Force replacement never changes eligibility.
    if env["DRY_RUN"] == "false":
        release.require(env["GITHUB_REF"] == "refs/heads/main", "Real publication requires main")
        info = release.json_load((candidate.ROOT / release.RULES).read_bytes())["info"]
        release.changelog_entries(candidate.ROOT / "CHANGELOG.yml", info, publish=True)
    try:
        status = release.publish(release.GitHub(env["GITHUB_REPOSITORY"]), output,
                                 dry_run=not write, force=env["FORCE_REPLACE"] == "true")
    except Exception as error:
        release.summary(output, f"Failed: {error}. Inspect tags and releases before retrying the same commit.")
        return 1
    release.summary(output, status)
    return 0


if __name__ == "__main__":
    sys.exit(main())
