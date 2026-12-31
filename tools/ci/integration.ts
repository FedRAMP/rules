import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { rulesFile, schemaFile, sha, strictJSON } from "fedramp-rules-validation/distribution";
import type { Diagnostic } from "../validation/src/core/types";
import type { Snapshot } from "../validation/src/core/json";
import { compile } from "../validation/src/core/schema";
import { fields } from "../validation/src/fedramp/records";
import { differences } from "../validation/src/outputs/compare";
import { nextVersion } from "./versions";

type Git = (...args: string[]) => string;
type Options = { base?: string; asOf?: string };
type Event = { name: string; ref?: string; sha?: string; payload: unknown };

function commit(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{40}$/.test(value) || /^0+$/.test(value))
    throw new Error("Missing comparison commit. Check the event and fetch the required history.");
  return value;
}

export function comparison(git: Git, options: Options, event?: Event, now = new Date()) {
  const resolve = (ref: string) =>
    commit(git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}"));
  const head = resolve("HEAD");
  const payload = fields(event?.payload);
  if (event && head !== commit(event.sha)) throw new Error("Checkout differs from the event SHA.");
  let base: string | null;
  let timestamp: unknown = now.toISOString();
  let clock = "local";
  if (event?.name === "pull_request") {
    const pr = fields(payload.pull_request);
    base = commit(fields(pr.base).sha);
    timestamp = pr.updated_at;
    clock = "pull_request.updated_at";
  } else if (event?.name === "push") {
    if (commit(payload.after) !== head) throw new Error("Checkout differs from the pushed SHA.");
    base = payload.before === "0".repeat(40) ? null : commit(payload.before);
    timestamp = fields(payload.repository).pushed_at;
    clock = "repository.pushed_at";
    if (timestamp == null) {
      timestamp = fields(payload.head_commit).timestamp;
      clock = "head_commit.timestamp";
    }
  } else {
    if (event && event.name !== "workflow_dispatch")
      throw new Error("Unexpected validation event.");
    base =
      options.base !== undefined
        ? resolve(options.base)
        : event?.ref === "refs/heads/main"
          ? resolve("HEAD^1")
          : commit(git("merge-base", "HEAD", "origin/main"));
    if (event) {
      timestamp = git("show", "-s", "--format=%cI", head);
      clock = "dispatched commit";
    }
  }
  if (options.base !== undefined && event && event.name !== "workflow_dispatch")
    base = resolve(options.base);
  if (typeof timestamp === "string" && /^\d{10}$/.test(timestamp)) timestamp = Number(timestamp);
  if (typeof timestamp !== "number" && typeof timestamp !== "string")
    throw new Error("Missing comparison timestamp.");
  const time = new Date(typeof timestamp === "number" ? timestamp * 1000 : timestamp);
  const date =
    options.asOf ??
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(time);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0, 10) !== date)
    throw new Error("Use a valid --as-of YYYY-MM-DD.");
  return {
    event: event?.name ?? "local",
    base,
    head,
    date,
    clock: options.asOf ? "override" : clock,
    timestamp: time.toISOString(),
  };
}

function metadata(source: Snapshot) {
  const info = fields(fields(source.value).info);
  const baseline = fields(info.meta).baseline;
  if (
    typeof baseline !== "string" ||
    typeof info.version !== "string" ||
    !/^\d{2}$/.test(info.version) ||
    typeof info.last_updated !== "string"
  )
    throw new Error("Expected split release metadata for the comparison.");
  return { version: baseline + ".v" + info.version, date: info.last_updated };
}

export function compareMetadata(before: Snapshot, current: Snapshot, date: string) {
  const previous = metadata(before);
  const actual = metadata(current);
  const changed = differences(before.value, current, before).some(
    (d) => d.at.pointer !== "/info/version" && d.at.pointer !== "/info/last_updated",
  );
  const versionChanged = previous.version !== actual.version;
  const expected = nextVersion(previous.version);
  const issues: Diagnostic[] = [];
  if ((changed || versionChanged) && actual.version !== expected)
    issues.push({
      code: "version-increment",
      severity: "warning",
      at: current.at("/info/version"),
      expected: expected ?? "review baseline rollover",
      actual: actual.version,
      message: "The previous consolidated version was " + previous.version + ".",
      correction:
        "Check the next two-digit version and matching changelog entry before publication.",
    });
  if ((changed || versionChanged || previous.date !== actual.date) && actual.date !== date)
    issues.push({
      code: "planned-release-date",
      severity: "warning",
      at: current.at("/info/last_updated"),
      expected: date,
      actual: actual.date,
      message: "The planned release date differs from the Eastern comparison date.",
      correction: "Confirm the planned date. Keep it aligned with the consolidated changelog.",
    });
  return { previous, actual, expected, changed, issues };
}

export function integrate(project: string, current: Snapshot, path: string, options: Options) {
  if (relative(project, path) !== rulesFile)
    throw new Error("Expected the consolidated source path.");
  function git(...args: string[]) {
    const child = Bun.spawnSync(["git", ...args], { cwd: project, stdout: "pipe", stderr: "pipe" });
    if (child.exitCode !== 0)
      throw new Error(
        "Git comparison unavailable. Fetch the base or supply --base. " + child.stderr,
      );
    return child.stdout;
  }
  const env = process.env;
  const event =
    env.GITHUB_ACTIONS === "true"
      ? {
          name: env.GITHUB_EVENT_NAME!,
          sha: env.GITHUB_SHA,
          ref: env.GITHUB_REF,
          payload: JSON.parse(readFileSync(env.GITHUB_EVENT_PATH!, "utf8")),
        }
      : undefined;
  const context = comparison(
    (...args) =>
      git(...args)
        .toString()
        .trim(),
    options,
    event,
  );
  return compareBase(context, current, (ref, name) => git("cat-file", "blob", ref + ":" + name));
}

// Advice needs a trustworthy comparator. Never substitute the working copy
// for a missing or invalid prior revision. Git and compiler failures still fail.
export function compareBase(
  context: ReturnType<typeof comparison>,
  current: Snapshot,
  read: (ref: string, name: string) => Buffer,
) {
  const { base } = context;
  const skipped = (code: string, message: string) => ({
    ...context,
    actual: metadata(current),
    changed: undefined,
    previous: undefined,
    expected: undefined,
    baseSource: undefined,
    baseSchema: undefined,
    issues: [
      {
        at: current.at("/info/version"),
        code,
        severity: "warning" as const,
        message: message + " Skipped consolidated version and date comparison.",
        correction: "Use --base with a schema-valid revision to compare changes.",
      },
    ],
  });
  if (!base) return skipped("new-branch", "This push has no previous commit.");
  const bytes = read(base, rulesFile);
  const schema = read(base, "schemas/" + schemaFile);
  const hashes = { baseSource: sha(bytes), baseSchema: sha(schema) };
  const before = strictJSON("base", bytes);
  const errors = compile(strictJSON("base-schema", schema).value, () => {})(before);
  if (errors.length)
    return {
      ...skipped(
        "invalid-base",
        "Base " +
          base +
          " failed schema validation at " +
          (errors[0]!.at.pointer || "the root") +
          " (" +
          errors.length +
          " findings).",
      ),
      ...hashes,
      baseErrors: errors,
    };
  return { ...context, ...hashes, ...compareMetadata(before, current, context.date) };
}
