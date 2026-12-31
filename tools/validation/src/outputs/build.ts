import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  readdirSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  base,
  rulesFile,
  schemaFile,
  downloadName,
  makeArchive,
} from "./archive";
import { qualified, rollup, renderNotes, type Entry } from "./history";
import { fields } from "../fedramp/records";
import type { Snapshot } from "../core/json";
import { generator, type Request } from "./profiles";

export const sha = (bytes: Uint8Array | string) =>
  createHash("sha256").update(bytes).digest("hex");
type Inputs = {
  project: string;
  source: Snapshot;
  schema: Snapshot;
  consolidated?: Entry[];
  commit?: string;
  requests: Request[];
  release: boolean;
};

// Run only explicit local processes. No credentials, .env, automatic dependency
// installation or shell evaluation. The exporter sees the original snapshot
// through ordinary files under a new temporary root.
async function local(request: Request, cwd: string) {
  const { profile, enriched } = request;
  const args = profile
    ? [profile.framework, profile.key]
    : [enriched ? "consolidated" : "definitions"];
  if (enriched) args.push("--enriched");
  const proc = Bun.spawn([process.execPath, "--no-install", "--no-env-file", generator, ...args], {
    cwd,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    timeout: 60_000,
    env: { PATH: process.env.PATH, NO_COLOR: "1" },
  });
  // Drain both pipes while the child runs, including large enriched profiles.
  const [exit, stdout, stderr] = await Promise.all([
    proc.exited,
    new Response(proc.stdout).arrayBuffer(),
    proc.stderr.text(),
  ]);
  if (proc.signalCode || proc.exitCode === null)
    throw new Error("Local build interrupted for " + request.name + ". " + proc.signalCode);
  return { exit, stdout: Buffer.from(stdout), stderr: stderr.trim() };
}

async function exportAll(requests: Request[], root: string) {
  const results: Awaited<ReturnType<typeof local>>[] = [];
  let next = 0;
  async function worker() {
    while (next < requests.length) {
      const i = next++;
      results[i] = await local(requests[i]!, root);
    }
  }
  // Finish all active workers before cleanup. Consume in request order so
  // completion timing cannot affect call evidence or ZIP member order.
  const workers = await Promise.allSettled(Array.from({ length: 4 }, worker));
  for (const w of workers) if (w.status === "rejected") throw w.reason;
  return results;
}

export async function build(input: Inputs, keep?: string) {
  const root = mkdtempSync(join(tmpdir(), "rules-output-"));
  const cleanup = () => rmSync(root, { recursive: true, force: true });
  try {
    const dir = join(root, "artifacts");
    mkdirSync(join(dir, "exports"), { recursive: true });
    mkdirSync(join(dir, "tools"));
    mkdirSync(join(root, "tools/configs"), { recursive: true });
    copyFileSync(join(input.project, generator), join(root, generator));
    copyFileSync(join(root, generator), join(dir, generator));
    cpSync(join(input.project, "tools/rules"), join(root, "tools/rules"), {
      recursive: true,
    });
    symlinkSync(
      join(input.project, "tools/node_modules"),
      join(root, "tools/node_modules"),
      "dir",
    );
    writeFileSync(
      join(root, "tools/configs/rules.json"),
      JSON.stringify({
        rulesFile: "../../input.json",
        schemaFile: "../../contract.json",
      }),
    );
    writeFileSync(join(root, "input.json"), input.source.text);
    writeFileSync(join(root, "contract.json"), input.schema.text);
    const readable = new Map<string, Buffer>([
      [rulesFile, Buffer.from(input.source.text)],
      [schemaFile, Buffer.from(input.schema.text)],
    ]);
    const results = await exportAll(input.requests, root);
    const calls = input.requests.map((request, i) => {
      const { name, supported } = request;
      const { exit, stdout, stderr } = results[i]!;
      if (supported && stdout.length) {
        readable.set(downloadName(request), stdout);
        if (!input.release)
          writeFileSync(join(dir, "exports", name + ".json"), stdout);
      }
      return { name, exit, bytes: stdout.length, stderr };
    });
    const info = fields(fields(input.source.value).info);
    const baseline = String(fields(info.meta).baseline);
    const version = qualified(baseline, String(info.version));
    const asset = input.commit ? base + "-" + version + ".zip" : undefined;
    const evidence = {
      asset,
      source: sha(input.source.text),
      schema: sha(input.schema.text),
      changelog:
        input.consolidated &&
        sha(JSON.stringify({ [base]: input.consolidated })),
      generator: sha(readFileSync(join(dir, generator))),
      calls,
      release: input.release,
    };
    const problems: { archive?: string; manifest?: string } = {};
    if (input.release) {
      if (input.consolidated) {
        try {
          const included = rollup(input.consolidated, baseline);
          const manifest = {
            version,
            commit: input.commit,
            asset,
            included_versions: included.map((entry) => entry.version),
          };
          writeFileSync(
            join(dir, "manifest.json"),
            JSON.stringify(manifest, null, 2) + "\n",
          );
          writeFileSync(join(dir, "release-notes.md"), renderNotes(included));
        } catch (error) {
          problems.manifest = String(error);
        }
      }
      try {
        if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*\.v[0-9]{2}$/.test(version))
          throw new Error("Invalid distribution version.");
        writeFileSync(
          join(dir, asset ?? "release.zip"),
          makeArchive(version, readable),
        );
      } catch (error) {
        problems.archive = String(error);
        for (const request of input.requests) {
          const bytes = readable.get(downloadName(request));
          if (bytes)
            writeFileSync(join(dir, "exports", request.name + ".json"), bytes);
        }
      }
    }
    if (
      input.commit &&
      (problems.archive ||
        problems.manifest ||
        input.requests.some(
          (r, i) => r.supported && (calls[i]!.exit || !calls[i]!.bytes),
        ))
    )
      throw new Error(
        "Release generation failed. " + JSON.stringify({ problems, calls }),
      );
    writeFileSync(
      join(dir, "evidence.json"),
      JSON.stringify({ ...evidence, problems }, null, 2),
    );
    if (keep) {
      // Exclusive creation prevents a supplied path from overwriting inputs.
      mkdirSync(keep);
      for (const item of readdirSync(dir)) {
        if (item === "exports" && input.release && !problems.archive) continue;
        cpSync(join(dir, item), join(keep, item), {
          recursive: true,
          force: false,
          errorOnExist: true,
        });
      }
    }
    return { dir, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}
