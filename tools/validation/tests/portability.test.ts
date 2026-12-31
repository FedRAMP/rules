import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { name, version, bin as executable, dependencies } from "../package.json";
import { runRules, runTools, runOutputs, runRepairs, type RunResult } from "../src/index";
import { config, schemaPath, orderingPath, sources as configured } from "./project";
import { supplied } from "./downloads";
import { document, pretty } from "./fixtures";

const pkg = resolve(import.meta.dir, "..");
const cli = join(pkg, "src/cli.ts");
const hash = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");

function invoke(cwd: string, cmd: string[], status = 0) {
  const p = Bun.spawnSync(cmd, {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      ...process.env,
      NODE_PATH: "",
      PATH: dirname(process.execPath) + ":" + process.env.PATH,
    },
  });
  if (p.exitCode !== status) {
    throw new Error(`${cmd.join(" ")} exited ${p.exitCode}\n${p.stderr}\n${p.stdout}`);
  }
  return { out: p.stdout.toString(), err: p.stderr.toString() };
}

function lockedPackages(dir: string) {
  const lock = Bun.JSONC.parse(readFileSync(join(dir, "bun.lock"), "utf8")) as {
    packages: Record<string, [string, ...unknown[]]>;
  };
  return lock.packages;
}

async function install(root: string) {
  const project = join(root, "consumer");
  mkdirSync(project);
  invoke(pkg, [process.execPath, "pm", "pack", "--filename", join(project, "validator.tgz")]);
  // Install only the runtime dependency closure from the original lock.
  // A frozen consumer lock avoids a registry lookup even when Bun has the
  // exact installed package but no longer understands an older cache index.
  const locked = lockedPackages(pkg);
  const runtime = new Set(Object.keys(dependencies));
  for (const id of runtime) {
    const metadata = locked[id]![2] as {
      dependencies?: Record<string, string>;
    };
    for (const child of Object.keys(metadata.dependencies ?? {})) runtime.add(child);
  }
  const consumer = {
    name: "isolated-consumer",
    dependencies: { [name]: "file:./validator.tgz" },
  };
  writeFileSync(join(project, "package.json"), JSON.stringify(consumer));
  const integrity =
    "sha512-" +
    createHash("sha512")
      .update(readFileSync(join(project, "validator.tgz")))
      .digest("base64");
  writeFileSync(
    join(project, "bun.lock"),
    JSON.stringify({
      lockfileVersion: 2,
      configVersion: 1,
      workspaces: { "": consumer },
      packages: {
        ...Object.fromEntries([...runtime].map((id) => [id, locked[id]])),
        [name]: [name + "@./validator.tgz", { dependencies, bin: executable }, integrity],
      },
    }),
  );
  invoke(project, [
    process.execPath,
    "install",
    "--ignore-scripts",
    "--offline",
    "--frozen-lockfile",
  ]);
  for (const id of runtime) {
    const metadata = JSON.parse(
      readFileSync(join(project, "node_modules", id, "package.json"), "utf8"),
    );
    expect(id + "@" + metadata.version).toBe(locked[id]![0]);
  }
  const bin = join(project, "node_modules/.bin/rules-check");
  const installed = realpathSync(join(project, "node_modules", name));
  expect(installed.startsWith(realpathSync(project) + "/")).toBe(true);
  expect(realpathSync(bin)).toBe(join(installed, "src/cli.ts"));
  const api = join(project, "check.ts");
  writeFileSync(
    api,
    `
    import {runRules,runTools,runOutputs,runRepairs} from "${name}";
    const {result} = process.argv[3] === "exports"
      ? await runOutputs(process.argv[2],"exports",{project:process.argv[4],build:process.argv[4]})
      : process.argv[3] === "catalog"
      ? await runTools(process.argv[2],"catalog",{seed:194,only:"fuzz-6"})
      : process.argv[3] === "repair"
        ? await runRepairs(process.argv[2],"ids",{sources:[process.argv[4]]})
        : await runRules(process.argv[2]);
    console.log(JSON.stringify(result));
    process.exitCode = result.status;
  `,
  );
  // A working bin symlink alone cannot rule out imports back into the checkout.
  const build = await Bun.build({
    entrypoints: [api, bin],
    target: "bun",
    metafile: true,
  });
  const modules = Object.keys(build.metafile!.inputs).map((path) => realpathSync(path));
  expect(modules).toContain(realpathSync(bin));
  expect(modules.filter((path) => !path.startsWith(realpathSync(project) + "/"))).toEqual([]);
  return { bin, api };
}

// Independent oracle. Change just the quoted key, preserving all offsets and
// values, including any occurrences of the same ID in prose or history.
function edit(
  text: string,
  sourceId: string,
  otherSources: unknown[],
  findings: RunResult["findings"],
) {
  type Groups = Record<string, Record<string, { name?: string }>>;
  const document: { FRR: Record<string, { data: Record<string, Groups> }> } = JSON.parse(text);
  const used = new Set<string>();
  // Leave the original display order in place to exercise the membership
  // diagnostics. Avoid unrelated citations and changes to existing findings.
  const current = JSON.stringify([document, ...otherSources], (key, value) =>
    key === "updated" || key === "display_order" ? undefined : value,
  );
  const occurrences = new Map<string, number>();
  for (const [id, segment] of current.matchAll(/\b[A-Z]{3}-([A-Z]{3})-[A-Z0-9]{3}\b/g)) {
    occurrences.set(id, (occurrences.get(id) ?? 0) + 1);
    used.add(segment!);
  }
  const locations = findings.flatMap((f) => [f.at, ...(f.related ?? [])]);
  const candidates = [];
  for (const [process, info] of Object.entries(document.FRR)) {
    for (const [bucket, groups] of Object.entries(info.data)) {
      for (const [subset, rules] of Object.entries(groups)) {
        used.add(subset);
        for (const [key, value] of Object.entries(rules)) {
          used.add(key.split("-")[1]!);
          if (
            // A one-member group keeps the ordering evidence unchanged.
            Object.keys(rules).length === 1 &&
            key.startsWith(`${process}-${subset}-`) &&
            value?.name &&
            /^[A-Z]{3}-[A-Z]{3}-[A-Z0-9]{3}$/.test(key)
          ) {
            candidates.push({ process, bucket, subset, key });
          }
        }
      }
    }
  }
  const chosen = candidates.find(({ key }) => {
    // These two named rules are themselves prerequisites for Rev5 checks.
    if (key === "FRC-CSF-BSL" || key === "IVV-CSF-AIA" || occurrences.get(key) !== 1) return false;
    if (locations.some((at) => at.sourceId === sourceId && at.pointer.split("/").includes(key)))
      return false;
    const matches = text.match(new RegExp(`"${key}"\\s*:`, "g"));
    return matches?.length === 1;
  });
  if (!chosen) throw new Error("Coverage gap: no clean, unreferenced single-member rule.");
  const { process, bucket, subset, key } = chosen;
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let unused: string | undefined;
  search: for (const a of letters)
    for (const b of letters)
      for (const c of letters) {
        if (!used.has(a + b + c)) {
          unused = a + b + c;
          break search;
        }
      }
  if (!unused) throw new Error("Coverage gap: no unused subset segment.");
  const recordId = process + "-" + unused + "-" + key.slice(-3);
  const start = text.search(new RegExp(`"${key}"\\s*:`));
  const before = text.slice(0, start);
  const lines = before.split(/\r\n?|\n/);
  const at = {
    sourceId,
    pointer: `/FRR/${process}/data/${bucket}/${subset}/${recordId}`,
    line: lines.length,
    column: lines.at(-1)!.length + 1,
  };
  return {
    text: before + JSON.stringify(recordId) + text.slice(start + key.length + 2),
    originalId: key,
    finding: {
      checkId: "fedramp.id-placement",
      code: "misplaced-rule",
      severity: "error",
      recordId,
      at,
      expected: { process, subset },
      actual: { process, subset: unused },
    },
  };
}

test("the isolated rename skips citations, affected records and occupied overlay IDs", () => {
  const rule = { name: "Title" };
  const all = {
    DEF: { "ABC-DEF-ONE": rule },
    GHI: { "ABC-GHI-TWO": rule },
    JKL: { "ABC-JKL-SIX": rule },
    MNO: { "ABC-MNO-TEN": rule },
  };
  const text = JSON.stringify({ FRR: { ABC: { data: { all } } }, notes: ["See ABC-DEF-ONE."] });
  const overlay = { notes: ["See ABC-GHI-TWO."], "ABC-AAA-TEN": rule };
  const result = edit(
    text,
    "base",
    [overlay],
    [
      {
        checkId: "example",
        code: "example",
        message: "review",
        correction: "review",
        severity: "warning",
        at: { sourceId: "base", pointer: "/FRR/ABC/data/all/JKL/ABC-JKL-SIX/name" },
      },
    ],
  );
  expect(result.finding.recordId).toBe("ABC-AAB-TEN");
  expect(result.text).toBe(text.replace("ABC-MNO-TEN", "ABC-AAB-TEN"));
});

test("clean, real and edited inputs agree across repository and installed API and CLI", async () => {
  const inputs = [schemaPath, orderingPath, ...configured.map((s) => s.path)];
  const hashes = inputs.map(hash);
  const root = mkdtempSync(join(tmpdir(), "rules-proof-"));
  try {
    const { bin, api } = await install(root);
    const cwd = join(root, "unrelated");
    const layout = join(root, "consumer/settings");
    mkdirSync(cwd);
    mkdirSync(layout);
    const consumerConfig = join(layout, "proof.json");
    const sources = configured.map((s, i) => ({
      ...s,
      path: `../data-${i}.json`,
    }));
    writeFileSync(
      consumerConfig,
      JSON.stringify({
        schema: "./contract.json",
        ordering: "./policy.json",
        sources: [...sources.filter((s) => s.base), ...sources.filter((s) => !s.base)],
      }),
    );
    const copies = ["contract.json", "policy.json", ...sources.map((s) => s.path)].map((p) =>
      resolve(layout, p),
    );
    inputs.forEach((p, index) => copyFileSync(p, copies[index]!));

    async function compare(repoConfig: string) {
      const { result } = await runRules(repoConfig);
      expect(result.version).toBe(version);
      expect(result.selected).toEqual([
        "json.parse",
        "json.duplicate-key",
        "schema.validate",
        "fedramp.source-metadata",
        "fedramp.web-names",
        "fedramp.destinations",
        "fedramp.control-references",
        "fedramp.id-placement",
        "fedramp.unique-ids",
        "fedramp.unique-names",
        "fedramp.subset-identity",
        "fedramp.declarations",
        "fedramp.display-order",
        "fedramp.audience",
        "fedramp.applicability",
        "fedramp.completeness",
        "fedramp.evidence-scope",
        "fedramp.content-dependencies",
        "fedramp.force",
        "fedramp.timeframes",
        "fedramp.text-quality",
        "fedramp.class-mentions",
        "fedramp.definition-titles",
        "fedramp.glossary",
        "fedramp.citations",
        "fedramp.rev5-controls",
        "fedramp.history",
        "fedramp.layout",
        "fedramp.formatting",
      ]);
      expect(result.failures).toEqual([]);
      expect(result.schemaCompiles).toBe(2);
      expect(result.inputs.map((i) => i.sourceId)).toEqual([
        "config",
        "schema",
        "ordering",
        ...configured.map((s) => s.id),
      ]);
      for (const [index, input] of result.inputs.entries()) {
        expect([input.reads, input.parses]).toEqual([1, 1]);
        expect(input.unavailable).toEqual([]);
        expect(input.completed).toEqual(index < 3 ? result.selected.slice(0, 2) : result.selected);
        if (index) expect(input.sha256).toBe(hash(copies[index - 1]!));
      }
      const args = (path: string) => ["rules", "--config", path, "--format", "json"];
      for (const cmd of [
        [process.execPath, "--no-install", cli, ...args(repoConfig)],
        [bin, ...args(consumerConfig)],
        [process.execPath, "--no-install", api, consumerConfig],
      ]) {
        const { out, err } = invoke(cwd, cmd, result.status);
        expect(err).toBe("");
        const observed: RunResult = JSON.parse(out);
        expect(observed).toEqual(result);
      }
      return result;
    }

    const baseline = await compare(config);
    expect(baseline.status).toBe(baseline.findings.some((f) => f.severity === "error") ? 1 : 0);
    // The portable artifact must also contain both catalogs and the same
    // generator. Compare a bounded replay on a different filesystem layout.
    const replay = await runTools(config, "catalog", {
      seed: 194,
      only: "fuzz-6",
    });
    expect(replay.result.status).toBe(0);
    expect(replay.result.baseline).toEqual(baseline);
    const args = (path: string) => [
      "catalog",
      "--config",
      path,
      "--format",
      "json",
      "--seed",
      "194",
      "--case",
      "fuzz-6",
    ];
    for (const cmd of [
      [process.execPath, "--no-install", cli, ...args(config)],
      [bin, ...args(consumerConfig)],
      [process.execPath, "--no-install", api, consumerConfig, "catalog"],
    ]) {
      const { out, err } = invoke(cwd, cmd);
      expect(err).toBe("");
      expect(JSON.parse(out)).toEqual(replay.result);
    }
    const index = configured.findIndex((s) => s.role === "consolidated");
    const original = inputs[index + 2]!;
    const others = configured
      .filter((_, i) => i !== index)
      .map((s) => JSON.parse(readFileSync(s.path, "utf8")));
    const modified = edit(
      readFileSync(original, "utf8"),
      configured[index]!.id,
      others,
      baseline.findings,
    );
    const changed = join(root, "changed.json");
    const changedConfig = join(root, "changed-config.json");
    writeFileSync(changed, modified.text);
    writeFileSync(copies[index + 2]!, modified.text);
    writeFileSync(
      changedConfig,
      JSON.stringify({
        schema: inputs[0],
        ordering: inputs[1],
        sources: configured.map((s, i) => ({
          ...s,
          path: i === index ? changed : inputs[i + 2],
        })),
      }),
    );
    const failure = await compare(changedConfig);
    expect(failure.status).toBe(1);
    const delta = failure.findings.filter((f) => f.at.pointer === modified.finding.at.pointer);
    expect(delta).toHaveLength(1);
    expect(delta[0]).toMatchObject(modified.finding);
    expect(delta[0]!.related).toBeUndefined();
    const order = failure.findings.filter(
      (f) =>
        f.checkId === "fedramp.display-order" &&
        f.at.sourceId === configured[index]!.id &&
        (f.recordId === modified.originalId || f.recordId === modified.finding.recordId),
    );
    expect(order).toMatchObject([
      { code: "missing-display-order-id", recordId: modified.finding.recordId },
      { code: "unexpected-display-order-id", recordId: modified.originalId },
    ]);
    expect(failure.findings.filter((f) => !delta.includes(f) && !order.includes(f))).toEqual(
      baseline.findings,
    );
    const { err } = invoke(cwd, [bin, "rules", "--config", consumerConfig], 1);
    expect(err).toContain(modified.finding.at.pointer);
    expect(err).toContain(modified.finding.expected.subset);
    expect(err).toContain(modified.finding.actual.subset);
    expect(err).toContain("Move");
    console.log(
      `Baseline ${baseline.status}, ${baseline.findings.length} findings. Replay ${JSON.stringify(delta[0])}`,
    );
    // Exercise the explicit repair path only against the isolated copies.
    // No installed command has a path back to a writable repository input.
    const source = configured[index]!.id;
    const preview = await runRepairs(consumerConfig, "ids", {
      sources: [source],
    });
    expect(preview.result.status).toBe(0);
    expect(preview.result.candidates[0]?.edits).toMatchObject([
      {
        kind: "rename",
        before: modified.finding.recordId,
        at: modified.finding.at,
      },
    ]);
    const repair = [
      "repair",
      "ids",
      "--config",
      consumerConfig,
      "--source",
      source,
      "--format",
      "json",
    ];
    for (const cmd of [
      [process.execPath, "--no-install", cli, ...repair],
      [bin, ...repair],
      [process.execPath, "--no-install", api, consumerConfig, "repair", source],
    ]) {
      const { out, err } = invoke(cwd, cmd);
      expect(err).toBe("");
      expect(JSON.parse(out)).toEqual(preview.result);
    }
    const outDir = join(root, "candidate");
    const applied = JSON.parse(invoke(cwd, [bin, ...repair, "--output-dir", outDir]).out);
    const file = applied.candidates[0];
    expect(file.edits).toEqual(preview.result.candidates[0]!.edits);
    const [rename] = file.edits;
    const after = JSON.parse(readFileSync(join(outDir, file.output), "utf8"));
    const [, , processKey, , bucket, subset] = modified.finding.at.pointer.split("/");
    const group = after.FRR[processKey!].data[bucket!][subset!];
    expect(Object.keys(group)).toEqual([rename.after]);
    expect(
      group[rename.after].updated.find((u: { version: string }) => u.version === after.info.version)
        .comment,
    ).toContain(rename.event);
    expect(readFileSync(copies[index + 2]!, "utf8")).toBe(modified.text);
    // Preserve a positive proof even when new checks expose existing errors.
    const cleanConfig = join(root, "clean-config.json");
    const main = await pretty(document());
    const pilot = await pretty(document(true));
    const cleanSources = configured.map((s, i) => {
      const path = join(root, `clean-${i}.json`);
      const clean = s.role === "overlay" ? pilot : main;
      writeFileSync(path, clean);
      writeFileSync(copies[i + 2]!, clean);
      return { ...s, path };
    });
    writeFileSync(
      cleanConfig,
      JSON.stringify({
        schema: inputs[0],
        ordering: inputs[1],
        sources: cleanSources,
      }),
    );
    const valid = await compare(cleanConfig);
    expect(valid.findings).toEqual([]);
    expect(valid.status).toBe(0);
    // Recheck independent supplied downloads in an unrelated layout. The
    // installed package cannot rely on a checkout or invoke a local build.
    const bundle = join(root, "supplied");
    mkdirSync(bundle);
    const { definition, write } = supplied(bundle, hash(copies[index + 2]!), hash(copies[0]!));
    for (const status of [0, 1] as const) {
      if (status) write("exports/definitions.json", { ...definition, FRD: {} });
      const report = await runOutputs(cleanConfig, "exports", {
        project: bundle,
        build: bundle,
      });
      expect(report.result.status).toBe(status);
      expect(report.result.builds).toBe(0);
      if (status)
        expect(report.result.findings.map((f) => f.at.pointer)).toEqual(["/FRD/data", "/FRD/info"]);
      const args = (path: string) => [
        "exports",
        "--config",
        path,
        "--build",
        bundle,
        "--project",
        bundle,
        "--format",
        "json",
      ];
      for (const cmd of [
        [process.execPath, "--no-install", cli, ...args(cleanConfig)],
        [bin, ...args(consumerConfig)],
        [process.execPath, "--no-install", api, consumerConfig, "exports", bundle],
      ]) {
        const { out, err } = invoke(cwd, cmd, status);
        expect(err).toBe("");
        expect(JSON.parse(out)).toEqual(report.result);
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
    expect(inputs.map(hash)).toEqual(hashes);
  }
}, 60_000);
