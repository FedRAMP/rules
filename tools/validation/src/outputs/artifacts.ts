import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { decode } from "../core/inputs";
import { object, type Snapshot } from "../core/json";
import type { Diagnostic, InputResult, RunResult } from "../core/types";
import { fields } from "../fedramp/records";
import { archive, base } from "./archive";
import { sha } from "./build";
import { generator, type Request } from "./profiles";

export function artifacts(dir: string, files: Map<string, string>, report: RunResult) {
  const parsed = new Map<string, Snapshot | undefined>();
  const fingerprints: Record<string, string> = {};
  let zip: ReturnType<typeof archive> | undefined;
  let asset = "release.zip";
  function members() {
    if (zip) return zip;
    // The workflow prepares a versioned ZIP. Resolve the actual asset from
    // the same manifest used by the publisher. Never follow arbitrary paths.
    const evidence = fields(read("evidence.json")?.value);
    if (evidence.asset !== undefined) {
      const name = fields(read("manifest.json")?.value).asset;
      if (
        typeof name !== "string" ||
        name !== evidence.asset ||
        !/^[A-Za-z0-9][A-Za-z0-9._-]*[.]zip$/.test(name)
      )
        throw new Error("Missing, unsafe or mismatched release asset.");
      asset = name;
    }
    return (zip = archive(join(dir, asset)));
  }
  function read(id: string, member?: string) {
    if (!parsed.has(id)) {
      files.set(id, member ? asset + "/" + member : id);
      const bytes = member ? members().get(member)! : readFileSync(join(dir, id));
      const input: InputResult = {
        sourceId: id,
        role: "artifact",
        reads: 1,
        parses: 0,
        completed: [],
        unavailable: [],
      };
      report.inputs.push(input);
      const result = decode(input, bytes, report);
      fingerprints[id] = input.sha256!;
      parsed.set(id, result.snapshot);
    }
    return parsed.get(id);
  }
  function pairs() {
    const all = members();
    return [...all.keys()].sort().flatMap((compact) => {
      if (!compact.endsWith(".min.json")) return [];
      const readable = compact.slice(0, -9) + ".json";
      return all.has(readable) ? [{ readable, compact }] : [];
    });
  }
  const member = (name: string) => read("zip:" + name, name);
  function downloads(zipped: boolean) {
    const result = new Map<string, string>();
    const names = zipped ? members().keys() : readdirSync(join(dir, "exports"));
    for (const path of names) {
      const file = basename(path);
      if (!file.endsWith(".json") || file.endsWith(".min.json")) continue;
      let name = file.slice(0, -5);
      if (zipped) {
        // Identify downloads by basename at any depth. Other ZIP members
        // need no inventory or location checks (27B, 27D).
        const profile = /^fedramp-providers-(.+)-class-(.+)-rules(-enriched)?$/.exec(name);
        if (name === "fedramp-definitions") name = "definitions";
        else if (name === base + "-enriched") name = "consolidated-enriched";
        else if (profile) name = profile[1] + "-" + profile[2] + (profile[3] ?? "");
        else continue;
      }
      if (result.has(name)) throw new Error("Ambiguous output for " + name);
      result.set(name, path);
    }
    return {
      names: [...result.keys()].sort(),
      get(name: string) {
        const path = result.get(name);
        if (!path) throw new Error("Missing generated output for " + name);
        return zipped ? member(path) : read("exports/" + path);
      },
    };
  }
  return { read, member, pairs, downloads, fingerprints };
}

export function checkGenerator(dir: string, evidence: Snapshot, project?: string) {
  const bytes = readFileSync(join(dir, generator));
  if (
    !bytes.length ||
    fields(evidence.value).generator !== sha(bytes) ||
    (project && !bytes.equals(readFileSync(join(project, generator))))
  )
    throw new Error(
      "Missing or mismatched generator. Verify " + generator + " at the build revision.",
    );
}

export function outcomes(plan: Request[], evidence: Snapshot, names?: string[]) {
  const findings: Diagnostic[] = [];
  const calls = fields(evidence.value).calls;
  if (!Array.isArray(calls)) throw new Error("Missing export request results.");
  const observed = new Map<string, number>();
  for (const [i, call] of calls.entries()) {
    if (
      !object(call) ||
      typeof call.name !== "string" ||
      observed.has(call.name) ||
      !Number.isInteger(call.exit) ||
      !Number.isSafeInteger(call.bytes) ||
      Number(call.bytes) < 0 ||
      typeof call.stderr !== "string"
    )
      throw new Error("Missing or ambiguous exporter evidence at /calls/" + i);
    observed.set(call.name, i);
  }
  for (const { name, supported } of plan) {
    if (!names && !supported) continue;
    const i = observed.get(name);
    if (i === undefined) throw new Error("Unverified request " + name);
    const call = calls[i]!;
    const ok = supported ? call.exit === 0 && call.bytes > 0 : call.exit !== 0 && call.bytes === 0;
    if (!ok)
      findings.push({
        at: evidence.at("/calls/" + i),
        severity: "error",
        code: supported ? "export-failed" : "unsupported-output",
        message: "Unexpected exporter result for " + name + ".",
        expected: supported ? "successful JSON output" : "nonzero exit with empty stdout",
        actual: call,
        correction: "Check the exporter against consolidated info.meta.profiles.",
      });
    observed.delete(name);
  }
  if (!names) return findings;
  const allowed = new Set(plan.filter((r) => r.supported).map((r) => r.name));
  for (const name of new Set([...observed.keys(), ...names.filter((id) => !allowed.has(id))]))
    findings.push({
      at: evidence.at("/calls"),
      severity: "error",
      code: "unexpected-download",
      message: "Unexpected consolidated export request or download.",
      actual: name,
      correction: "Keep the build scoped to the consolidated profile list.",
    });
  return findings;
}
