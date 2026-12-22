# Rules releases

Run the manual [release workflow](../../.github/workflows/release.yml) to preview notes and downloads or publish a GitHub release. It operates in the repository where it is dispatched. Only publication updates releases and tags.

## One-time repository setup

Enable the workflow on the default branch. The preview uses read access. For publication, repository policy must allow the built-in `GITHUB_TOKEN` to write contents, create releases, and update the version tag and the moving `2026` tag. Tag rulesets still apply.

## Prepare a version

Edit the rules metadata and prepend an entry to `CHANGELOG.yml`. Store the baseline in `info.meta.baseline` and the version as a quoted, two-digit
string in `info.version`. For example, `"CR26"` and `"03"` produce the release
name `CR26.v03`. Use that name for changelog entries, Git tags, release notes,
and ZIP filenames. The exported JSON preserves both source fields.

Keep separate newest-first sequences under `fedramp-consolidated-rules` and
`20x-phase4-pilot-rules`. Match the newest entry in each to its JSON file's
release name and quoted `last_updated`. Use the overlay name for the pilot,
such as `20xP4.v01`. The helper validates both sequences when present. Only
the consolidated sequence determines publication eligibility, release notes
and contributor credits. A bare two-digit changelog version uses the current
dataset baseline or overlay name. Use qualified names to keep history unambiguous
across baselines. Record the update date separately as `YYYY-MM-DD`.
Historical dated versions retain their original tags, filenames, and date
checks. All CR26 versions sort after those historical releases.

Each entry requires `version`, `last_updated`, boolean `release`, and string
arrays `rules` and `schema`. Optional `tooling` and `contributors` are string
arrays; contributors use `@handle` syntax. Empty categories use `[]`. Unknown
fields, duplicate YAML keys, duplicate versions, and incorrect ordering fail.

The optional `commit` field stores the full 40-character lowercase Git SHA
through which the entry has been reviewed. On the next update to that version,
review changes since that commit and advance the checkpoint as described in
[Changelog generation](../AGENTS-TOOLS.md#changelog-generation). Publication
still uses the commit selected by the workflow.

Use `release: false` for interim changes. For the version being formally
published, use `release: true`. Release notes include this entry and consecutive
older false entries, stopping **before** the next true entry. That boundary is
based on the changelog, so do not mark an interim version true unless it is
intended to be a release. Notes retain Markdown, group rules/schema changes by
version, omit tooling, and deduplicate contributor handles case-insensitively.
There is no automatic contributor discovery from commits.

## Preview and publish

In **Actions → Release FedRAMP Consolidated Rules → Run workflow**, select a branch and leave
**dry_run** checked. A preview may use `release: false`. Review the job summary
and download `Rules Release Preview Files` for the notes, manifest, and ZIP.
Previews check GitHub releases and tags for conflicts.

Commit and push the intended dataset, schema, changelog, and workflow changes to
`main`. Run again on `main` with **dry_run** unchecked to publish. The workflow
first repeats the preview, then publishes exactly the dispatched commit. By
default, reusing a published version for changed content or a different commit
is rejected. Use the explicit replacement option below for fork testing.

CLI equivalents, executed from this repository:

```sh
gh workflow run release.yml --ref main -f dry_run=true
gh run list --workflow release.yml --limit 5
# After reviewing the preview:
gh workflow run release.yml --ref main -f dry_run=false
```

## Consumer URLs and history

Find the latest release at `/releases/latest` under the repository URL. Download a pinned asset from `/releases/download/$VERSION/fedramp-consolidated-rules-$VERSION.zip`, using the combined release name for `$VERSION`. The `2026` Git tag follows the newest published release.

Each ZIP contains the following formatted and minified JSON under `fcr-$VERSION/`.

- The original consolidated rules and schema, plus their `.min.json` copies.
- The definitions export alongside the consolidated files.
- Provider profiles for 20x Classes A–C in `20x/` and Rev5 Classes B–D in `rev5/`.

The [exporter](../export-profile.ts) validates effective class content and CTL/source agreement before generating datasets. The helper checks the rules against the accompanying schema and verifies each minified file against its original. Fixed archive metadata makes repeated builds reproducible.

The release helper also validates earlier release assets. It accepts historical four-file ZIPs at the archive root or under a version directory. A missing or malformed historical asset blocks publication. When reproducing an old release, use its original workflow revision to reproduce its ZIP layout.

## Diagnosing GitHub permission failures

For a 403, inspect the failing HTTP method, endpoint, GitHub response, effective token permissions, and applicable rulesets. The publish job requests `contents: write`. A generic 403 does not identify which permission or rule caused it.

## Force replacement for fork testing

Use `force_replace` to deliberately reissue the newest release in a test fork. Select the target repository and commit before dispatch. Preview the replacement first with both `dry_run` and `force_replace` checked. Publication requires `main` and `release: true`.

A replacement retains the existing release ID, moves it to draft, replaces its ZIP and notes, republishes it as latest, and updates the version and `2026` tags. This changes the bytes consumers receive at a pinned URL. The helper can repair an orphaned moving tag. A newer published version, GitHub release immutability, or tag protection can prevent replacement. The local CLI equivalents are `--force` for a replacement preview and `--force --publish` for the write.

## Failures and retries

Publication creates a version tag and draft release, uploads and verifies the ZIP, publishes the release, then advances `2026`. A failure can leave a draft, partial upload, or stale moving tag. Inspect the failed operation and the existing release before retrying.

Use **Re-run all jobs** to retry the original commit and inputs. The helper accepts matching tags, notes, and ZIPs, and resumes a missing upload on a matching draft. Conflicting content or an unrecognized partial upload requires inspection. Retry an interrupted force replacement with the same force setting. To release corrected content to consumers, prepare a new version and dispatch a new run.

## Local checks

```sh
(cd tools && bun install --frozen-lockfile)  # Use the Bun version pinned in the release workflow.
python3 -m venv /tmp/rules-release-venv
/tmp/rules-release-venv/bin/pip install -r tools/release/requirements.txt
/tmp/rules-release-venv/bin/python -m unittest discover -s tools/release -p 'test_*.py'
# Read-only GitHub preflight; use a new or empty output directory.
/tmp/rules-release-venv/bin/python tools/release/release.py \
  --output /tmp/rules-release-preview \
  --commit "$(git rev-parse HEAD)" --ref "$(git symbolic-ref HEAD)" \
  --repository "$(gh repo view --json nameWithOwner --jq .nameWithOwner)"
```

Local previews use the working-tree files, which may differ from the supplied
commit. Actions always uses a clean checkout of the dispatched commit. Unit
tests simulate GitHub writes and failure recovery; they do not publish anything.
Run `bun run check` from `tools/` for the existing maintenance suite. Validate
`.github/workflows/release.yml` with actionlint; older actionlint runner catalogs
need the narrow `-ignore 'label "ubuntu-26.04" is unknown'` allowance.
