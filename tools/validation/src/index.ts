export { runRules } from "./suites/rules";
export { renderText } from "./core/render";
export type { RunResult, InputResult, Finding, Failure, Location } from "./core/types";
export type { Selection, ToolOptions } from "./suites/tools";

// Keep all testing modules off the normal source path.
export async function runTools(...args: Parameters<typeof import("./suites/tools").runTools>) {
  return (await import("./suites/tools")).runTools(...args);
}

export type { Operation, RepairOptions } from "./repairs/run";

export async function runRepairs(...args: Parameters<typeof import("./repairs/run").runRepairs>) {
  return (await import("./repairs/run")).runRepairs(...args);
}

export type { OutputOptions, OutputSuite } from "./suites/outputs";

export async function runOutputs(
  ...args: Parameters<typeof import("./suites/outputs").runOutputs>
) {
  return (await import("./suites/outputs")).runOutputs(...args);
}
