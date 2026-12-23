# Phase 7B verification on a fork

**Pending.** Use this checklist for a later hosted session. Record results in [TEST-INTEGRATION.md](TEST-INTEGRATION.md#actions-verification). The [local evidence](TEST-INTEGRATION.md#stage-3-retirement) covers failure propagation and independent installation. It cannot establish event delivery, runner availability, artifact transport or GitHub permissions.

Push verification and release verification have separate outcomes. A failed job can demonstrate correct propagation of a genuine defect. Never accept that failure as a passing validation, skip a check or change a severity.

The release steps below describe the current Python implementation and shared TypeScript output checks. The [planned Python replacement](TEST-INTEGRATION.md#coverage-and-consumers) is separate. If the release implementation changes before the fork trial, recheck the commands, workflow and artifact contract at the trial SHA.

## 1. Prepare the fork

- [ ] Create the fork under the intended owner. Check that Actions can run there, including the pinned actions and `ubuntu-26.04`. If repository setup is needed, leave it to the fork owner. No upstream changes, secrets, branch protection edits, tags or publication are part of this test.
- [ ] Use a clean, disposable clone of the **local repository containing the reviewed commits**. A new fork of upstream alone may lack them. Record the exact reviewed SHA including the Stage 3 retirement. Generate fresh candidates at that revision. The bound host sources and lock changed in Stage 3. Check for hooks and leave local Git settings alone.
- [ ] Verify the fork owner, parent, default branch and exact push destination. In the original checkout `origin` points to **FedRAMP/rules**. Never assume a remote named `origin` is the fork. Use the fork's explicit URL for writes and an explicit repository for every GitHub CLI command. Stop if the target is upstream or ambiguous.
- [ ] Before each push, identify the fork URL, source SHA and destination branch and get explicit authorization. Before each dispatch, identify the fork, workflow, branch tip and both inputs and get separate authorization. No force pushes, tag pushes or upstream PRs.

Run these inspection commands from the clean review checkout. Replace `OWNER` with the verified fork owner.

```sh
fork=OWNER/rules
gh repo view "$fork" --json nameWithOwner,isFork,parent,defaultBranchRef,url
git remote -v
git status --short --branch
git rev-parse HEAD
shasum -a 256 fedramp-consolidated-rules.json 20x-phase4-pilot-rules.json \
  schemas/fedramp-consolidated-rules.schema.json tools/export-profile.ts
```

Use a fresh checkout of each SHA for the [locked local setup](tools/README.md#setup), [local run](TEST-INTEGRATION.md#local-reproduction) and [packed consumer](TEST-INTEGRATION.md#independent-consumer). Save reports outside the checkout. Verify the protected hashes again afterwards. Keep source data, schema and exporter unchanged. Run controlled edits only on independent disposable copies.

## 2. Verify every push

Make three individually authorized pushes to the fork. Start each branch from the reviewed SHA. Keep the release review branch fixed during dispatch. Do not merge the test branches.

| Branch example | Change | Expected evidence on the current inputs |
| --- | --- | --- |
| `phase7b/review` | Exact reviewed commit | Shared job fails with exit 1. Both schema checks complete. All 17 source errors, 12 warnings and seven generator-path errors remain visible. |
| `phase7b/docs` | One documentation-only commit | The same job starts on a `push` event. The shared result matches a local run at this new SHA. |
| `phase7b/fault` | Only append `const deliberateTypeFault: number = 'invalid';` to the copy's `tools/report.ts` | Shared job fails with exit 2 and TS2322 at the injected line. Both other jobs inside the tools suite succeed. Source findings, catalog and output evidence survive. |

- [ ] Inspect [check.yml](.github/workflows/check.yml) at each SHA. Expect **Rules validation** on every push, with one job named **Shared rules, tools and outputs** (`shared`) invoking `bun run test:all`. The former **Basic Integration Check** job should be absent.
- [ ] Verify runner, pinned checkout without persisted credentials, read permissions, shallow shared checkout, Bun pin and both frozen installs. The shared job also requires Python 3.13+ and the seven pinned dependencies with `pip check`. Distinguish setup failure from an executed validator.
- [ ] Inspect the first lines of each job summary and follow both links. Download the reports even on failure. Current retention is 14 days. Expect `checks-shared-<attempt>` containing `status`, `check.log` and `result.json` with raw child logs.
- [ ] Confirm the stored status, command exit and job conclusion agree. Inspect the installed API and CLI test for clean, real and edited inputs. Compare the full JSON with the same-SHA local run and packed consumer. Review the raw child logs separately. Allow only presentation, timing and checkout paths to differ, plus one build versus zero for supplied-output replay. Compare checks, input hashes, seed, counts, exact findings, unavailable work, compiler results and status. Counts in this guide are observations, never acceptance thresholds.

For each run set `run` and `attempt` from its Actions page. Use a fresh directory per run. Check the repository, event, SHA, branch and attempt before using a [downloaded artifact](https://cli.github.com/manual/gh_run_download). Set `local_json` to the local full report for this same revision and build mode.

```sh
proof=$(mktemp -d)
gh run view "$run" --repo "$fork" --attempt "$attempt" \
  --json url,event,headBranch,headSha,attempt,conclusion,jobs > "$proof/run.json"
cat "$proof/run.json"
gh run download "$run" --repo "$fork" --name "checks-shared-$attempt" --dir "$proof/shared" &&
cat "$proof/shared/status" &&
jq -S '.jobs |= map(del(.log))' "$local_json" > "$proof/local.sorted" &&
jq -S '.jobs |= map(del(.log))' "$proof/shared/result.json" > "$proof/hosted.sorted" &&
diff -u "$proof/local.sorted" "$proof/hosted.sorted"
```

Investigate every unexplained difference. An absent report, missing check or unexplained green result leaves verification open.

## 3. Verify release preparation and handoff separately

- [ ] Confirm the fork has [release.yml](.github/workflows/release.yml) with `workflow_dispatch` on its default branch and that the operator has write access. GitHub requires this even when [running a different branch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow). If missing, record the prerequisite for the fork owner. Confirm no release run is active or queued.
- [ ] Verify the review branch still points to the authorized SHA. Inspect the workflow and actions **at that SHA** for the dry-run inputs, read-only preparation and verification, and the non-dry-run, main-only publish gate. In the **fork's** Actions tab choose **Release FedRAMP Consolidated Rules**, select the reviewed non-main branch, check **dry_run** and leave **force_replace** unchecked. Dispatch only with authorization. Confirm `workflow_dispatch`, actual SHA, `dry_run=true` and `force_replace=false`. Never test a write or forced replacement.
- [ ] On the current SHA, confirm Python discovery runs and preparation fails at [the null pilot rules list](CHANGELOG.yml#L83), `20xP4.v01.rules`. Expect no candidate and skipped verification and publication. This proves the stop only. Keep Python discovery and the remaining release safeguards.
- [ ] After a separate maintainer changelog correction, repeat on the new reviewed SHA with fresh authorization. Confirm one preparation, one numeric artifact ID, and the **candidate SHA-256 printed in the preparation log**. Verify restore uses that same run and ID, the checked-out SHA and the independently supplied digest. Record the ZIP hash separately.
- [ ] Download `Rules Release Candidate <attempt>` and `checks-verify-<attempt>` from this dispatch. Inspect manifest, asset name, pending versions, supported and unsupported requests, all eight output checks, JSON pairs and zero rebuilds. On the current exporter expect seven errors at `/info/meta/source`, exit 1, failed verification, no preview and skipped publication.

For replay set `run` and `attempt` to the **release** run, `sha` to the confirmed dispatch SHA and `digest` to the preparation log value. Use a clean checkout of that SHA with both installs. If a partial rerun mixes preparation and verification attempts, request a fresh full dispatch. Stop on any download or identity failure. Record the verifier exit even if it fails.

```sh
release_proof=$(mktemp -d)
candidate="$release_proof/candidate"
gh run download "$run" --repo "$fork" --name "Rules Release Candidate $attempt" --dir "$candidate" &&
gh run download "$run" --repo "$fork" --name "checks-verify-$attempt" --dir "$release_proof/verify" &&
test "$(git rev-parse HEAD)" = "$sha" &&
  python3 -I -B tools/release/candidate.py check "$candidate" --commit "$sha" --digest "$digest"
```

Only after identity succeeds, run the following without shell exit-on-error so the status is captured.

```sh
(cd tools && bun run --silent test:outputs --build "$candidate" --format both) \
  > "$release_proof/local.json" 2> "$release_proof/local.log"
result=$?
printf 'Local exit %s, hosted exit %s\n' "$result" "$(cat "$release_proof/verify/status")"
jq -S . "$release_proof/local.json" > "$release_proof/local.sorted" &&
jq -S . "$release_proof/verify/result.json" > "$release_proof/hosted.sorted" &&
diff -u "$release_proof/local.sorted" "$release_proof/hosted.sorted"
```

- [ ] After production fixes, repeat the relevant runs without allowances. Only successful output verification may reach the read-only service preview. The [consumer](tools/release/consume.py) checks the fork's own releases, historical assets and tags. Record any conflict and stop. Keep force disabled. Confirm the publish job skipped in every trial. Inspect its main-only condition, job dependencies, eligibility check, restricted write permission and digest recheck without invoking it.

## 4. Record the decision

For each run save the fork, URL, attempt, event, branch, full SHA, input hashes, runtime versions, elapsed time, job conclusions, exit codes, artifact names and IDs, summary links, comparison and unresolved differences. For release runs include the candidate digest, ZIP hash, last completed step and skipped steps. Keep the evidence before artifacts expire.

Report push parity, candidate handoff and service preview separately. Keep the release gate open wherever execution stopped. Fork results cannot establish upstream required-check settings or publisher recovery. Review any change from **Basic Integration Check** to **Shared rules, tools and outputs** with the maintainer separately. Leave branch protection unchanged. Discard disposable copies and arrange separately authorized cleanup of temporary fork branches after evidence is saved.
