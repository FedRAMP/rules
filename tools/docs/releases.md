# Rules releases

Build a release locally with the [pinned Bun](../../mise.toml). The [manual workflow](../../.github/workflows/release.yml) uses the same TypeScript producer and verifier. On this branch the workflow and [service client](../release/github.ts) require **FedRAMP/rules-tmp** and repository ID **1508746336**. Never dispatch in the parent. The [fork settings](../release/fork.ts) also mark test releases and keep issue and contributor text inside a literal Markdown block.

The sole dataset for publication and exports is [fedramp-consolidated-rules.json](../../fedramp-consolidated-rules.json). Use its matching schema and the consolidated section of the changelog. Distribute any other datasets by direct link to their current commit separately. The repository's full source check remains independent.

## Local checks

Follow [setup](../README.md#setup) once. From `tools/` with Bun 1.5.0 active, use a new directory for each build.

```sh
proof=$(mktemp -d)
bun run release:build --out "$proof/release"
bun run --silent release:verify --build "$proof/release/candidate" > "$proof/replay.json"
cmp "$proof/release/verification.json" "$proof/replay.json"
```

The build prints the versioned ZIP path. No GitHub client, credentials or network are needed. Inspect the following files under the output directory.

| Path | Contents |
| --- | --- |
| `candidate/` | Versioned ZIP, `manifest.json`, `release-notes.md`, `evidence.json` and the actual generator entry point |
| `candidate.sha256` | Identity for this commit, consolidated inputs, ordering policy, tools, locks, workflow and candidate bytes |
| `fcr-<version>/` | Exact readable and minified JSON members in their ZIP layout |
| `verification.json`, `verification.log` | Machine report and human diagnostics including the separate ZIP hash |

Preparation and verification each run all consolidated source checks. Errors or incomplete checks block release. The builder calls the [shared producer](../validation/src/outputs/build.ts) once, running up to four exporter processes concurrently and recording requests in a fixed order. It uses the existing exporter, the schema's request vocabulary and Bun's native ZIP support. Bun 1.5.0 marks this API experimental and may print a warning to stderr. Verification reads the prepared output, so the report shows zero builds. The shared output checks build once internally. Host tests prepare a separate disposable candidate. `test:outputs --build` can replay either type of output. Exit 1 indicates findings and 2 indicates incomplete verification.

To reproduce the two read-only workflow jobs separately from `tools/`, keep the digest outside the candidate. To replay a hosted artifact, supply the SHA and digest from the run, check out that revision and use the downloaded candidate directory. Never regenerate a missing digest from untrusted bytes.

```sh
commit=$(git rev-parse HEAD)
digest=$(bun run --silent release:prepare --out "$proof/candidate" --commit "$commit") &&
bun run release:check --build "$proof/candidate" --commit "$commit" --digest "$digest" &&
bun run --silent release:verify --build "$proof/candidate" --commit "$commit" --digest "$digest" > "$proof/verified.json"
```

Local commands use the working tree and label it with HEAD by default. Use `--commit` with a full SHA for a copy without Git metadata. A label alone cannot authenticate a local checkout. Hosted jobs check out the exact dispatched SHA. Leave service calls to Actions.

## One-time repository setup

Enable the workflow on the default branch. The preview uses read access. For publication, repository policy must allow the built-in `GITHUB_TOKEN` to write contents, create releases, and update the version tag and the moving `2026` tag. Tag rulesets still apply.

## Prepare a version

Edit the rules metadata and prepend an entry to `CHANGELOG.yml`. Store the baseline in `info.meta.baseline` and the version as a quoted, two-digit
string in `info.version`. For example, `"CR26"` and `"03"` produce the release
name `CR26.v03`. Use that name for changelog entries, Git tags, release notes,
and ZIP filenames. The exported JSON preserves both source fields.

Keep the `fedramp-consolidated-rules` sequence newest first. Match the newest entry to the dataset's release name and quoted `last_updated`. Only this section supplies eligibility, notes and contributor credits. The shared YAML file must parse. A bare two-digit changelog version uses the current baseline. Use qualified names across baselines. Store dates separately as `YYYY-MM-DD`. Historical dated identifiers sort before CR26 versions.

Each entry requires `version`, `last_updated`, boolean `release`, and string
arrays `rules` and `schema`. Optional `tooling` and `contributors` are string
arrays. Contributors use `@handle` syntax. Empty categories use `[]`. Unknown
fields, duplicate YAML keys, duplicate versions, and incorrect ordering fail.

The optional `commit` field stores the full 40-character lowercase Git SHA
through which the entry has been reviewed. The default **FULL** review rebuilds
the entry from the previous release snapshot to the reviewed tip, even when
the checkpoint already matches the tip. Only an explicitly requested
**INCREMENTAL** review starts at the checkpoint. Both modes record the
reviewed tip as described in [Changelog generation](../AGENTS-TOOLS.md#changelog-generation).
Publication still uses the commit selected by the workflow.

Use `release: false` while preparing the next version and `release: true`
when ready to publish. Keep editing the same draft until publication.
The notes renderer retains support for historical false entries up to
the previous true entry. Notes retain Markdown, group rules/schema changes by
version, omit tooling, and deduplicate contributor handles case-insensitively.
There is no automatic contributor discovery from commits.

### Publication sequence

A new consolidated release must be exactly one above the latest published
consolidated GitHub release in the same baseline. For example, after
`CR26.v34` publish `CR26.v35`. Drafts, prereleases and pilot entries cannot
advance the sequence. Missing published history, a baseline transition or
overflow past 99 requires separate review. The planned date must match the
changelog. It can differ from the merge or publication date.

Both the read-only preflight of a publication request and the writer enforce
the sequence using current GitHub release metadata before any write. An
identical retry or an explicit replacement can reissue the latest version.
Force cannot skip numbers or authorize rollback. A dry run can preview a
draft without enforcing the increment. The [integration check](validation.md#full-validation)
gives advance notice against the selected Git base.

## Preview and publish

In **Actions → Release FedRAMP Consolidated Rules → Run workflow**, select a branch and leave
**dry_run** checked. A preview may use `release: false`. The workflow prepares a
candidate without publication credentials at the dispatched commit.
The `Rules Release Candidate <attempt>` artifact contains the notes, manifest,
versioned ZIP, exporter evidence and a copy of the generator. An artifact can
exist even when verification fails. Check the job conclusion.

The read-only verification job downloads the same-run artifact by ID outside
the checkout. It compares the digest from preparation and runs the shared
`bun run test:outputs --build` against that exact directory. Inspect both
the source prerequisites and all export and release results in the uploaded
checks report. Only a successful verification permits the read-only GitHub
preview of releases and tags. A preview still requires a GitHub token.

Commit and push the intended dataset, schema, changelog, and workflow changes to
`main`. Run again on `main` with **dry_run** unchecked to publish. The workflow
prepares and verifies its own candidate, then repeats the preview. The
write job requires both earlier jobs, downloads their candidate by ID,
rechecks its digest, eligibility and current main SHA, and publishes the
verified bytes without rebuilding. Neither force mode nor reruns bypass verification. By
default, reusing a published version for changed content or a different commit
is rejected. Use the explicit replacement option below for fork testing.

Run these commands from the fork.

```sh
gh workflow run release.yml --repo FedRAMP/rules-tmp --ref main -f dry_run=true -f force_replace=false
gh run list --repo FedRAMP/rules-tmp --workflow release.yml --limit 5
# After reviewing the preview:
gh workflow run release.yml --repo FedRAMP/rules-tmp --ref main -f dry_run=false -f force_replace=false
```

## Consumer URLs and history

Find the latest release at `/releases/latest` under the repository URL. Download a pinned asset from `/releases/download/$VERSION/fedramp-consolidated-rules-$VERSION.zip`, using the combined release name for `$VERSION`. The `2026` Git tag follows the newest published release.

Each ZIP contains the following formatted and minified JSON under `fcr-$VERSION/`.

- The original consolidated rules and schema, plus their `.min.json` copies.
- The definitions export alongside the consolidated files.
- Provider profiles for 20x Classes A–C in `20x/` and Rev5 Classes B–D in `rev5/`.
- [Enriched copies](../README.md#enriched-json) of the consolidated rules and every provider profile under `enriched/`. The release builder includes these automatically. The schema and definitions remain shared.

The enriched directory mirrors the provider directories. Add `-enriched` before `.json` or `.min.json`. For example, the consolidated copy is `enriched/fedramp-consolidated-rules-enriched.json` and the compact 20x Class A copy is `enriched/20x/fedramp-providers-20x-class-a-rules-enriched.min.json`. With six profiles the ZIP contains 16 pairs (32 files). The local build extracts the same paths.

The [exporter](../export-profile.ts) validates effective class content and CTL/source agreement before generating datasets. The helper checks the rules against the accompanying schema and verifies each minified file against its original. Fixed archive metadata makes repeated builds reproducible.

The publisher uses published version names to prevent rollback and checks the moving tag. It only downloads the selected release asset. Earlier ZIPs are final. To reproduce an earlier asset use the original workflow revision. The native ZIP headers differ from the old writer even when member files match.

## Diagnosing GitHub permission failures

For a 403, inspect the failing HTTP method, endpoint, GitHub response, effective token permissions, and applicable rulesets. The publish job requests `contents: write`. A generic 403 does not identify which permission or rule caused it.

## Force replacement for fork testing

Use `force_replace` to deliberately reissue the newest release in a test fork. Select the target repository and commit before dispatch. Preview the replacement first with both `dry_run` and `force_replace` checked. Publication requires `main` and `release: true`.

A replacement retains the existing release ID, moves it to draft, replaces its ZIP and notes, republishes it as latest, and updates the version and `2026` tags. This can change the bytes consumers receive at a pinned URL. The helper can repair an orphaned moving tag. A newer published version, GitHub release immutability, or tag protection can prevent replacement. Use the workflow for these operations. Local release commands cannot publish.

## Failures and retries

Publication creates a version tag and draft release, uploads and verifies the ZIP, publishes the release, then advances `2026`. A failure can leave a draft, partial upload, or stale moving tag. Inspect the failed operation and the existing release before retrying.

Retry the same commit and inputs while main is unchanged. Use a fresh dispatch or **Re-run all jobs**. The helper accepts matching tags, notes, and ZIPs, and resumes a missing upload on a matching draft. Conflicting content or an unrecognized partial upload requires inspection. Retry an interrupted force replacement with the same force setting. To release corrected content to consumers, prepare a new version and dispatch a new run.

For workflow edits run `actionlint .github/workflows/*.yml`. Version 1.7.12 needs the narrow `-ignore 'label "ubuntu-26.04" is unknown'` allowance for the hosted runner label. See the [fork verification record](verification.md).
