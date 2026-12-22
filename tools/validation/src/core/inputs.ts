import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parse, parseCheck, duplicateCheck } from "./json";
import type { InputResult, RunResult } from "./types";

export const inputChecks = [parseCheck, duplicateCheck];

export function decode(input: InputResult, bytes: Uint8Array, result: RunResult) {
  if (input.role !== "config") input.sha256 = createHash("sha256").update(bytes).digest("hex");
  input.parses++;
  const parsed = parse(input.sourceId, bytes);
  for (const check of inputChecks) {
    for (const issue of check.run(parsed)) result.findings.push({ checkId: check.id, ...issue });
    if (check === duplicateCheck && !parsed.scanned) {
      input.unavailable.push({
        checkId: check.id,
        reason: "JSON scanning stopped before the end of the input.",
      });
    } else input.completed.push(check.id);
  }
  return parsed;
}

export function createLoader(result: RunResult, files: Map<string, string>) {
  return function load(sourceId: string, path: string, role: InputResult["role"], base?: string) {
    const input: InputResult = {
      sourceId,
      role,
      ...(base ? { base } : {}),
      reads: 0,
      parses: 0,
      completed: [],
      unavailable: [],
    };
    files.set(sourceId, path);
    result.inputs.push(input);
    try {
      input.reads++;
      const bytes = readFileSync(path);
      const parsed = decode(input, bytes, result);
      if (!parsed.snapshot && role !== "consolidated" && role !== "overlay") {
        result.failures.push({
          at: { sourceId, pointer: "" },
          message: `Invalid ${role} input.`,
          correction: "Resolve the JSON errors before rerunning.",
        });
      }
      return { input, snapshot: parsed.snapshot };
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      const message = code
        ? `Cannot read input (${code}).`
        : `Input processing failed. ${String(e)}`;
      result.failures.push({
        at: { sourceId, pointer: "" },
        message,
        correction: "Check the configured path, permissions and file contents.",
      });
      for (const { id } of inputChecks) input.unavailable.push({ checkId: id, reason: message });
      return { input, snapshot: undefined };
    }
  };
}
