#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { renderRules, renderText } from "./core/render";
import { runRules } from "./index";
import type { Operation } from "./repairs/run";
import type { OutputSuite } from "./suites/outputs";
import type { Selection } from "./suites/tools";

function integer(value?: string) {
  if (value === undefined) return;
  if (!/^\d+$/.test(value))
    throw new Error("Supply nonnegative decimal integers for seed and budget.");
  return Number(value);
}

function prompts() {
  // Keep one reader for the entire session, including answers already buffered
  // when the next question is asked.
  const answers = console[Symbol.asyncIterator]();
  function print(message: string) {
    process.stderr.write(message + "\n");
  }
  async function ask(question: string) {
    process.stderr.write("\n" + question + " [y/N] ");
    const answer = await answers.next();
    if (answer.done || !process.stdin.isTTY) print("");
    if (!answer.done) return /^(y|yes)$/i.test(answer.value.trim());
  }
  return { print, ask, close: () => answers.return?.() };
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
      interactive: { type: "boolean" },
      preview: { type: "boolean" },
      "output-dir": { type: "string" },
      format: { type: "string", default: "text" },
      seed: { type: "string" },
      budget: { type: "string" },
      case: { type: "string" },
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
  function emit<T extends { status: number }>(result: T, render: () => string) {
    if (values.format !== "text") console.log(JSON.stringify(result, null, 2));
    if (values.format !== "json") {
      const text = render();
      // Bun colors an entire console.error() string red on a terminal.
      if (text) process.stderr.write(text + "\n");
    }
    process.exitCode = result.status;
  }
  if (suite === "repair") {
    const outputDir = values["output-dir"];
    const allowed = ["config", "format", "source", "output-dir", "interactive", "preview"];
    if (
      positionals.length > 2 ||
      !values.config ||
      !["text", "json", "both"].includes(values.format) ||
      Object.keys(values).some((k) => !allowed.includes(k))
    )
      throw new Error(
        "Use rules-check repair [ids|display-names|order|all] --config <file> [--source <id>] [--interactive | --preview | --output-dir <new-directory>] [--format text|json|both].",
      );
    if (values.preview && outputDir !== undefined)
      throw new Error("Choose --preview or --output-dir.");
    if (outputDir !== undefined && (!positionals[1] || !values.source))
      throw new Error(
        "Writing candidates requires an explicit repair operation and --source <id>.",
      );
    const { executeRepairs, renderRepairs } = await import("./repairs/run");
    const operation = (positionals[1] ?? "all") as Operation;
    const options = values.source ? { sources: values.source, outputDir } : undefined;
    if (
      !values.interactive ||
      values.preview ||
      values.format === "json" ||
      outputDir !== undefined
    ) {
      const report = await executeRepairs(values.config, operation, options);
      emit(report.result, () => renderRepairs(report, terminal));
      return;
    }
    const { reviewTimeframes, isTimeframe } = await import("./repairs/timeframes");
    const { ask, print, close } = prompts();
    try {
      const report = await executeRepairs(
        values.config,
        operation,
        options,
        async (plan) => {
          print(plan);
          return (await ask("Apply these changes in place?")) === true;
        },
        terminal,
      );
      const { result } = report;
      const summary =
        result.mode === "preview" &&
        !result.status &&
        !result.citations.length &&
        !result.candidates.some((c) => c.changed)
          ? operation === "all"
            ? "No ID, citation, ordering or formatting fixes needed."
            : "No changes needed for the selected repairs."
          : renderRepairs(report, terminal);
      if (summary) print(summary);
      if (
        operation !== "all" ||
        result.mode === "cancelled" ||
        result.status === 2 ||
        result.validation.findings.some((f) => !isTimeframe(f))
      ) {
        emit(result, () => "");
        return;
      }
      const timeframes = await reviewTimeframes(values.config, values.source, terminal, ask, print);
      if (timeframes) {
        if (timeframes.decisions.some((item) => item.outcome === "applied"))
          result.mode = "in-place";
        const errors =
          timeframes.remaining.some((f) => f.severity === "error") ||
          result.validation.findings.some(
            (f) => values.source && !values.source.includes(f.at.sourceId),
          );
        result.status = errors || result.review.length ? 1 : 0;
      }
      emit({ ...result, timeframes }, () => "");
    } finally {
      await close();
    }
    return;
  }
  if (
    values.interactive ||
    values.preview ||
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
      "Use rules-check rules|tools|exports|release|outputs|all|catalog|fuzz|schema --config <file> [--format text|json|both], or repair [operation] --config <file> [--source <id>].",
    );
  }
  if (suite === "rules") {
    if (Object.keys(values).some((k) => k !== "format" && k !== "config"))
      throw new Error("The rules suite accepts only --config and --format.");
    const start = performance.now();
    const report = await runRules(values.config);
    const elapsedMs = performance.now() - start;
    emit(report.result, () => renderRules(report, elapsedMs, terminal));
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
  });
  emit(report.result, () => renderTools(report, terminal));
}

if (import.meta.main)
  main().catch((error) => {
    console.error(String(error));
    process.exitCode = 2;
  });
