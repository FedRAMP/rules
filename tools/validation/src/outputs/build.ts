import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  readdirSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Snapshot } from "../core/json";
import { generator, type Request } from "./profiles";

export const sha = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
type Inputs = {
  project: string;
  source: Snapshot;
  schema: Snapshot;
  consolidated?: string;
  requests: Request[];
  release: boolean;
};

// Run only explicit local processes. No credentials, .env, automatic dependency
// installation or shell evaluation. The exporter sees the original snapshot
// through ordinary files under a new temporary root.
function local(cmd: string[], cwd: string) {
  const result = Bun.spawnSync(cmd, {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    timeout: 60_000,
    env: { PATH: process.env.PATH, NO_COLOR: "1" },
  });
  if (result.signalCode || result.exitCode === null)
    throw new Error("Local build interrupted. " + result.signalCode);
  return result;
}

function python(script: string, arg: string, cwd: string) {
  const result = local(["python3", "-I", "-B", join(import.meta.dir, script), arg], cwd);
  if (result.exitCode !== 0)
    throw new Error(
      result.stderr.toString().trim().split("\n").at(-1) +
        (script === "package.py"
          ? " Use Python 3.13+ with tools/release/requirements.txt installed."
          : ""),
    );
  return result.stdout.toString();
}

export function archive(file: string) {
  if (statSync(file).size > 200 * 1024 * 1024) throw new Error("Oversized ZIP input.");
  const files = new Map<string, Buffer>();
  for (const line of python("archive.py", file, dirname(file)).split("\n")) {
    if (!line) continue;
    const [name, data] = JSON.parse(line);
    files.set(name, Buffer.from(data, "base64"));
  }
  return files;
}

export function build(input: Inputs, keep?: string) {
  const root = mkdtempSync(join(tmpdir(), "rules-output-"));
  const cleanup = () => rmSync(root, { recursive: true, force: true });
  try {
    const dir = join(root, "artifacts");
    mkdirSync(join(dir, "exports"), { recursive: true });
    mkdirSync(join(dir, "tools"));
    mkdirSync(join(root, "tools"));
    copyFileSync(join(input.project, generator), join(root, generator));
    copyFileSync(join(root, generator), join(dir, generator));
    cpSync(join(input.project, "tools/src"), join(root, "tools/src"), { recursive: true });
    symlinkSync(join(input.project, "tools/node_modules"), join(root, "tools/node_modules"), "dir");
    writeFileSync(
      join(root, "tools/fedramp-rules.config.json"),
      JSON.stringify({ rulesFile: "../input.json", schemaFile: "../contract.json" }),
    );
    writeFileSync(join(root, "input.json"), input.source.text);
    writeFileSync(join(root, "contract.json"), input.schema.text);
    const calls = [];
    for (const { name, profile, supported } of input.requests) {
      const args = profile ? [profile.framework, profile.key] : ["definitions"];
      const {
        exitCode: exit,
        stdout,
        stderr,
      } = local([process.execPath, "--no-install", "--no-env-file", generator, ...args], root);
      calls.push({ name, exit, bytes: stdout.length, stderr: stderr.toString().trim() });
      if (supported && stdout.length) writeFileSync(join(dir, "exports", name + ".json"), stdout);
    }
    const evidence = {
      source: sha(input.source.text),
      schema: sha(input.schema.text),
      changelog: input.consolidated && sha(input.consolidated),
      generator: sha(readFileSync(join(dir, generator))),
      calls,
      release: input.release,
    };
    let problems: { archive?: string; manifest?: string } = {};
    if (input.release) {
      // The publisher validates an overlay too. Only hand the local rollup
      // the duplicate-checked consolidated sequence selected by the caller.
      if (input.consolidated) writeFileSync(join(root, "consolidated.yml"), input.consolidated);
      try {
        problems = JSON.parse(
          python("package.py", join(input.project, "tools/release/release.py"), root),
        );
      } catch (error) {
        problems.archive = String(error);
        problems.manifest = String(error);
      }
    }
    writeFileSync(join(dir, "evidence.json"), JSON.stringify({ ...evidence, problems }, null, 2));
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
