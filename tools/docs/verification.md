# Fork verification record

**The test and release migration is complete on [FedRAMP/rules-tmp](https://github.com/FedRAMP/rules-tmp).** This page records evidence. Follow [validation](validation.md) and [release operations](releases.md) for current commands. A production transfer requires separate review.

## Decisions retained

The numbers in source comments refer to the original audit. The six planning documents are preserved together in [Git history at 71fe19c](https://github.com/FedRAMP/rules-tmp/tree/71fe19cae59744ccc534695648f3c303faa608d8). Use that snapshot for the decision text, original case matrix and earlier measurements. Its paths, open findings and phase instructions describe those revisions.

| Audit decisions | Current owner and scope |
| --- | --- |
| 1–13, 19, 22 | [Source checks](../validation/src/suites/rules.ts), the controlled [catalog](../validation/data/test-failures.json) and [diagnostics](../validation/src/core/render.ts). Schema validation, effective content, relationships, citations and ordering run locally. No network reachability checks. |
| 14–18 | [History](../validation/src/checks/history.ts), [layout](../validation/src/checks/layout.ts) and [reviewed repairs](../README.md#fixes). Retain IDs and past versions. No version register, automatic audience changes, title rewrites or stored term synchronization. |
| 20–21 | Keep the [production exporter](../export-profile.ts) and [text reports](../reports/). Verify downloaded JSON independently. The two exporter corrections cover class case and matching within one subset declaration. |
| 23–24 | [Explicit suite](../validation/tests/suite.test.ts), separate compilers and [read-only push checks](../../.github/workflows/check.yml). The previous runner, hook, live cache and test discovery were removed. |
| 25–27 | [Shared distribution API](../validation/src/distribution.ts) and [hosted release workflow](../../.github/workflows/release.yml). One consolidated build, independent verification and a separate publication step. Retired Python and simulated service tests. No revalidation of historical assets. |

The reconciliation covered 173 former Bun cases and 32 Python cases. The counts differ across versions because the migration combined some cases and deliberately retired others.

## Hosted trials

All linked trials used the fork. A failure in the table was an expected rejection. Reports and artifact IDs are recorded because Actions artifacts expire after 14 days.

| Run | Observed result |
| --- | --- |
| [Push](https://github.com/FedRAMP/rules-tmp/actions/runs/51355610599), [manual validation](https://github.com/FedRAMP/rules-tmp/actions/runs/51355654964), [docs only](https://github.com/FedRAMP/rules-tmp/actions/runs/51356045373) | Shared workflow passed. |
| [Deliberate compiler error](https://github.com/FedRAMP/rules-tmp/actions/runs/51355709842) | Isolated branch reported TS2322, exit 2. The second compiler and other checks still ran. The fault stayed outside main. |
| [Legacy handoff](https://github.com/FedRAMP/rules-tmp/actions/runs/51355648408), [TypeScript handoff](https://github.com/FedRAMP/rules-tmp/actions/runs/51358893218) | Prepared candidate replay matched the hosted report. Preview stopped on the inherited moving tag with no published release. |
| [First forced preview](https://github.com/FedRAMP/rules-tmp/actions/runs/51360042064) and [publication](https://github.com/FedRAMP/rules-tmp/actions/runs/51360508202) | At `c715077`, the published test release had ID 494746625 and one asset, ID 928608319. |
| [Normal retry](https://github.com/FedRAMP/rules-tmp/actions/runs/51360851828) | Both IDs, release notes, tags and ZIP bytes were preserved. |
| [Second push](https://github.com/FedRAMP/rules-tmp/actions/runs/51361288895) and [ordinary preview](https://github.com/FedRAMP/rules-tmp/actions/runs/51361354918) | At `71fe19c`, 166 tests passed. The conflicting version tag stopped preview. The writer was skipped. |
| [Forced preview](https://github.com/FedRAMP/rules-tmp/actions/runs/51361621824) | Attempt 1, candidate 17675455404 and report 17675470562. No remote changes. |
| [Forced replacement](https://github.com/FedRAMP/rules-tmp/actions/runs/51361946727) | Attempt 1, candidate 17673439011 and report 17673429487. Release 494746625 retained its ID. New asset 928643200 matched the verified ZIP. |

## CR26.v34 test distribution

The [fork test release](https://github.com/FedRAMP/rules-tmp/releases/tag/CR26.v34) used Bun 1.5.0 and validator 0.8.0. The dataset's `info.last_updated` was `2027-01-05`. The two tags `CR26.v34` and `2026` pointed to the commit below. The previous version and dated tags stayed unchanged.

| Item | SHA or SHA-256 |
| --- | --- |
| Reviewed commit | `71fe19cae59744ccc534695648f3c303faa608d8` |
| Consolidated source | `c980604fcdb3a68b8e8015ac6acfb6136ae946cd993a4a9a3e8774b4408999b2` |
| Schema | `98df02f39baee22cc07200a2e5c9a3b6c39e961c8d3a0a3078d1f60882695e35` |
| Candidate | `6a0d1dfe6cfbdcd8bec91258aa311ff6de3169c2bf9fb510441cbeccb092a8d3` |
| Published ZIP | `83a3909dd7e3783f92f8a017d54e7b809581a96a9f346bd1219078e05c969cc2` |

The preview and publication reports matched local replay byte for byte. Eight checks verified nine JSON pairs with no rebuilds. Removing the additional dataset and its changelog section made no difference to the candidate at the same commit. GitHub's automatic source archives also excluded the separate dataset. Independent review exercised duplicate members, special files, unsafe paths, CRC failures, different time zones, missing members and tampered evidence.

The subsequent tools reorganization retained the same 18 member bytes and ZIP hash. Validator 0.9.0 passed 167 tests, both compiler jobs and 157 catalog cases. A separate packed installation with reversed sources reproduced the local results after accounting for child logs and the generation count. The candidate digest binds the commit and tools, so always use the original revision to reproduce a past digest.

## Rechecking a hosted result

Use a clean checkout at the run's SHA and the [locked setup](../README.md#setup). Inspect the event, attempt, jobs, effective permissions and summary links. To download the matching attempt from the fork while artifacts are available, set `run` and `attempt` first.

```sh
proof=$(mktemp -d)
gh run view "$run" --repo FedRAMP/rules-tmp --attempt "$attempt" \
  --json url,event,headBranch,headSha,attempt,conclusion,jobs
gh run download "$run" --repo FedRAMP/rules-tmp --dir "$proof"
```

Read `suite` in the artifact’s `result.json`. Current artifacts use `checks-shared-<attempt>-validation-report.<suffix>`. The runs recorded above used `checks-shared-<attempt>`. Use `bun run test:all --format json` for ordinary branch pushes. For a full run with a comparison base, use `bun run test:full --base <SHA> --as-of <YYYY-MM-DD> --format json` with the base and Eastern date from `extra.evidence["integration.metadata"]`. On a PR check out the tested merge SHA. Compare source and output hashes, completed checks, inventory and generated cases. Inspect the event timestamps, child logs and live HTTP results separately because the environment and web responses can change. For a release, use the preparation digest from the job log and [replay the downloaded candidate](releases.md#local-checks). Verify the writer skipped on preview or failed verification. Preserve the run URL, inputs, both digests, artifact IDs and final tag targets with the decision.
