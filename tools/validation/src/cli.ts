#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { runRules, renderText } from "./index";
import type { Operation } from "./repairs/run";
import type { OutputSuite } from "./suites/outputs";
import type { Selection } from "./suites/tools";

function integer(value?: string) {
  if (value === undefined) return;
  if (!/^\d+$/.test(value))
    throw new Error("Supply nonnegative decimal integers for seed and budget.");
  return Number(value);
}

async function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    options: {
      config: { type: "string" },
      project: { type: "string" },
      build: { type: "string" },
      "keep-build": { type: "string" },
      source: { type: "string", multiple: true },
      "output-dir": { type: "string" },
      format: { type: "string", default: "text" },
      seed: { type: "string" },
      budget: { type: "string" },
      case: { type: "string" },
      accept: { type: "string" },
    },
    allowPositionals: true,
  });
  const [suite] = positionals;
  const terminal = {
    color: Boolean(
      process.stderr.isTTY &&
      !process.env.NO_COLOR &&
      process.env.TERM !== "dumb" &&
      process.env.FORCE_COLOR !== "0",
    ),
    width: process.stderr.columns,
  };
  // Emit both renderings from one run, including complete child logs in JSON.
  function emit(result: { status: number }, render: () => string) {
    if (values.format !== "text") console.log(JSON.stringify(result, null, 2));
    if (values.format !== "json") {
      const text = render();
      // Bun colors an entire console.error() string red on a terminal.
      if (text) process.stderr.write(text + "\n");
    }
    process.exitCode = result.status;
  }
  if (suite === "repair") {
    if (
      positionals.length !== 2 ||
      !values.config ||
      !values.source ||
      !["text", "json", "both"].includes(values.format) ||
      Object.keys(values).some((k) => !["config", "format", "source", "output-dir"].includes(k))
    )
      throw new Error(
        "Use rules-check repair ids|display-names|order|all --config <file> --source <id> [--output-dir <new-directory>] [--format text|json|both].",
      );
    const { runRepairs, renderRepairs } = await import("./repairs/run");
    const report = await runRepairs(values.config, positionals[1] as Operation, {
      sources: values.source,
      outputDir: values["output-dir"],
    });
    emit(report.result, () => renderRepairs(report));
    return;
  }
  if (
    values.source ||
    values["output-dir"] !== undefined ||
    positionals.length !== 1 ||
    !values.config ||
    !["text", "json", "both"].includes(values.format) ||
    ![
      "rules",
      "all",
      "exports",
      "release",
      "outputs",
      "tools",
      "catalog",
      "fuzz",
      "schema",
    ].includes(suite!)
  ) {
    throw new Error(
      "Use rules-check rules|tools|exports|release|outputs|all|catalog|fuzz|schema --config <file> [--format text|json|both], or repair <operation> --config <file> --source <id>.",
    );
  }
  if (suite === "rules") {
    if (Object.keys(values).some((k) => k !== "format" && k !== "config"))
      throw new Error("The rules suite accepts only --config and --format.");
    const report = await runRules(values.config);
    emit(report.result, () => renderText(report, terminal));
    return;
  }
  const output = {
    project: values.project,
    build: values.build,
    keepBuild: values["keep-build"],
  };
  if (["exports", "release", "outputs"].includes(suite!)) {
    if (
      Object.keys(values).some(
        (key) => !["config", "format", "project", "build", "keep-build"].includes(key),
      )
    )
      throw new Error(
        "Output suites accept --config, --format, --project, --build or --keep-build.",
      );
    const { runOutputs, renderOutputs } = await import("./suites/outputs");
    const report = await runOutputs(values.config, suite as OutputSuite, output);
    emit(report.result, () =>
      [
        renderText(
          {
            result: report.result.baseline,
            files: report.baselineFiles,
          },
          terminal,
        ),
        renderOutputs(report, terminal),
      ]
        .filter(Boolean)
        .join("\n"),
    );
    return;
  }
  const { runTools, renderTools } = await import("./suites/tools");
  const report = await runTools(values.config, suite as Selection, {
    ...output,
    seed: integer(values.seed),
    budget: integer(values.budget),
    only: values.case,
    approve: values.accept,
  });
  emit(report.result, () => renderTools(report, terminal));
}

if (import.meta.main)
  main().catch((error) => {
    console.error(String(error));
    process.exitCode = 2;
  });
