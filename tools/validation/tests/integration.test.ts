import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  accessSync,
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { schemaPath, orderingPath, sources } from "./project";
import { files } from "../package.json";
import { generation } from "../src/testing/fuzz";
import { golden } from "../src/testing/schema";
import { independent } from "../src/testing/catalog";

function isolated() {
  for (const file of [schemaPath, orderingPath, ...sources.map((s) => s.path)]) accessSync(file);
  const root = mkdtempSync(join(tmpdir(), "tools proof-"));
  const pkg = resolve(import.meta.dir, "..");
  const path = (name: string) => join(root, name);
  const read = (name: string) => readFileSync(path(name), "utf8");
  const write = (name: string, data: string) => writeFileSync(path(name), data);
  for (const name of [...files.filter((n) => n !== "tests"), "package.json", "node_modules"])
    cpSync(join(pkg, name), path(name), {
      recursive: true,
      verbatimSymlinks: true,
    });
  const copy = (relative: string, name: string) => {
    copyFileSync(relative, path(name));
    return name;
  };
  write(
    "config.json",
    JSON.stringify({
      schema: copy(schemaPath, "schema.json"),
      ordering: copy(orderingPath, "policy.json"),
      sources: sources.map((s, i) => ({
        ...s,
        path: copy(s.path, "input-" + i + ".json"),
      })),
    }),
  );
  const cli = (...args: string[]) => {
    const child = Bun.spawnSync(
      [
        process.execPath,
        "--no-install",
        "./src/cli.ts",
        ...args,
        "--config",
        "config.json",
        "--format",
        "json",
      ],
      { cwd: root, env: { ...process.env, NODE_PATH: "" } },
    );
    expect(child.stderr.toString()).toBe("");
    const response = JSON.parse(child.stdout.toString());
    expect(child.exitCode).toBe(response.status);
    return response;
  };
  return {
    root,
    path,
    read,
    write,
    cli,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

test("a missed seeded defect fails the real CLI and replays independently of the full budget", () => {
  const { root, path, read, write, cli, cleanup } = isolated();
  try {
    const seed = 17;
    const recipes = [...independent(), ...golden().cases];
    const generate = generation(recipes);
    const index = Array.from({ length: 16 }, (_, i) => i).find(
      (i) => generate(seed, i).recipe.expect[0]?.code === "force-mismatch",
    )!;
    const check = "src/checks/force.ts";
    write(check, read(check).replace("return issues;", "return [];"));
    const failure = cli("catalog", "--seed", String(seed), "--budget", "16");
    expect(failure.status).toBe(1);
    expect(failure.checks.counts.missed).toBeGreaterThan(1);
    const id = "fuzz-" + index;
    const replay = failure.replay.find((r: { id: string }) => r.id === id);
    expect(replay.command).toContain("--case " + id);
    const run = Bun.spawnSync(["/bin/sh", "-c", replay.command], { cwd: root });
    expect(run.exitCode).toBe(1);
    const repeat = JSON.parse(run.stdout.toString());
    expect(repeat.checks.cases).toEqual(
      failure.checks.cases.filter((r: { id: string }) => r.id === id),
    );
    expect(repeat.checks.cases[0].edit).toHaveLength(1);
    expect(repeat.checks.cases[0].missed[0].code).toBe("force-mismatch");
    expect(repeat.baseline).toEqual(failure.baseline);
    expect(repeat.baseline.inputs.find((i: { role: string }) => i.role === "schema").sha256).toBe(
      golden().sha256,
    );
    // Real jobs in a separate package with a tiny explicit test entry point.
    // No recursive invocation of the development test suite.
    mkdirSync(path("tests"));
    write(
      "tests/suite.test.ts",
      'import {expect,test} from "bun:test"; test("independent",()=>expect("wrong").toBe("right"));',
    );
    write("tests/broken.ts", "const wrong: number = 'string';");
    // The host project is explicit and outside the package compiler's
    // default file set. Neither compiler may suppress the other jobs.
    write("host.js", "/** @type {number} */ const hostValue = 'wrong';");
    write(
      "host.json",
      JSON.stringify({
        compilerOptions: { allowJs: true, checkJs: true, skipLibCheck: true },
        files: ["host.js"],
      }),
    );
    const standalone = read("config.json");
    write(
      "config.json",
      JSON.stringify({
        ...JSON.parse(standalone),
        toolsProject: "./host.json",
      }),
    );
    const partial = cli("all", "--build", "./missing-output", "--project", ".");
    expect(partial.status).toBe(2);
    expect(partial.outputs.builds).toBe(0);
    expect(partial.outputs.unavailable.map((u: { checkId: string }) => u.checkId)).toContain(
      "release.pairs",
    );
    expect(partial.jobs[0].summary).toContain("broken.ts");
    expect(partial.jobs[0].summary).not.toContain("host.js");
    expect(partial.jobs[1]).toMatchObject({
      id: "tools.project-typecheck",
      status: 2,
    });
    expect(partial.jobs[1].summary).toContain("host.js");
    expect(partial.jobs[2].summary).toContain("independent");
    expect(partial.jobs[2].summary).toContain("right");
    expect(partial.checks.counts.missed).toBeGreaterThan(0);
    expect(partial.baseline).toEqual(failure.baseline);
    write("config.json", standalone);
    renameSync(path("src/testing/select.ts"), path("omitted"));
    const broken = cli("all", "--build", "./missing-output", "--project", ".");
    expect(broken.status).toBe(2);
    expect(broken.baseline).toEqual(failure.baseline);
    expect(broken.jobs).toHaveLength(2);
    expect(broken.problems[0]).toContain("select");
  } finally {
    cleanup();
  }
}, 60000);

test("schema preview, exact approval, stale manual decisions, and repeat acceptance on independent copies", () => {
  const { read, write, cli, cleanup } = isolated();
  try {
    const manual = read("test-failures.json");
    const before = read("schema-golden.json");
    const candidate = JSON.parse(read("schema.json"));
    delete candidate.properties.info.properties.last_updated.format;
    candidate.$defs.force_enum.enum.push("$future");
    candidate.$defs.frr_requirement.required = candidate.$defs.frr_requirement.required.filter(
      (k: string) => k !== "name",
    );
    candidate.properties.info.properties.title.minLength = 1;
    const bytes = JSON.stringify(candidate);
    const sha = createHash("sha256").update(bytes).digest("hex");
    write("schema.json", bytes);
    const routine = cli("catalog", "--case", "schema-format-metadata");
    expect(routine.status).toBe(1);
    expect(routine.drift).toBe(true);
    expect(routine.checks.counts.missed).toBe(1);
    const preview = cli("schema");
    expect(preview.schema.current).toBe(sha);
    expect(preview.schema.changes.map((d: { kind: string }) => d.kind)).toEqual(
      expect.arrayContaining(["added", "removed", "changed"]),
    );
    expect(preview.schema.affected).toContain("schema-format-metadata");
    expect(preview.review).toContain("name-and-force");
    expect(preview.replay[0].command).toContain(" schema ");
    expect(preview.replay[0].command).not.toContain("accept");
    expect(preview.checks.counts.failures).toBe(0);
    expect(cli("schema", "--accept", "0".repeat(64)).status).toBe(2);
    expect(read("schema-golden.json")).toBe(before);
    const accepted = cli("schema", "--accept", sha);
    expect(accepted.accepted).toBe(true);
    expect(accepted.status).toBe(1);
    expect(accepted.review).toContain("name-and-force");
    const after = read("schema-golden.json");
    expect(after).not.toBe(before);
    expect(JSON.parse(after).sha256).toBe(sha);
    expect(after).not.toContain("schema-format-metadata");
    expect(cli("schema", "--accept", sha).accepted).toBe(false);
    expect(read("schema-golden.json")).toBe(after);
    expect(read("test-failures.json")).toBe(manual);
    expect(read("schema.json")).toBe(bytes);
    const fresh = cli("catalog");
    expect(fresh.drift).toBe(false);
    expect(fresh.checks.counts.missed).toBe(1);
    expect(
      fresh.checks.cases
        .filter((c: { missed?: unknown }) => c.missed)
        .map((c: { id: string }) => c.id),
    ).toEqual(["name-and-force"]);
    const malformed = JSON.parse(manual);
    malformed[0].pass = ["unknown"];
    write("test-failures.json", JSON.stringify(malformed));
    const shifted = bytes + "\n";
    write("schema.json", shifted);
    const blocked = cli("schema", "--accept", createHash("sha256").update(shifted).digest("hex"));
    expect(blocked.status).toBe(2);
    expect(blocked.accepted).toBeUndefined();
    expect(read("schema-golden.json")).toBe(after);
  } finally {
    cleanup();
  }
}, 60000);
