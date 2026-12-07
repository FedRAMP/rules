import { readFile, writeFile } from "node:fs/promises";
import { basename, relative, resolve } from "node:path";

import { format } from "prettier";

import { green, getOptionValue, hasFlag, writeJsonFile } from "./src/cli";
import { getResolvedPaths } from "./src/config";
import {
  applyAutoFixes,
  applyDisplayNamesFix,
  applyIdsFix,
  applyOrderFix,
  applyRelatedFix,
  applySubsetAffectsFix,
  applyTermsFix,
  collectAutoFixPlan,
  collectDisplayNamesFixPlan,
  collectIdsFixPlan,
  collectOrderFixPlan,
  collectRelatedFixPlan,
  collectSubsetAffectsFixPlan,
  collectTermsFixPlan,
  FIX_SCOPES,
  isFixScope,
} from "./src/fix";
import {
  cloneDocument,
  loadRulesDocument,
  loadSchemaDocument,
} from "./src/rules";
import type { RulesDocument } from "./src/types";

function printAutoCheck(
  label: string,
  count: number,
  fixCommand: string,
): void {
  if (count === 0) {
    console.log(`[CHECK] ${label}: clean`);
    return;
  }

  console.log(
    `[CHECK] ${label}: ${count} issue${count === 1 ? "" : "s"} -> ${fixCommand}`,
  );
}

const scopeValue = getOptionValue("--scope") ?? "auto";
if (!isFixScope(scopeValue)) {
  console.error(
    `Unsupported fix scope "${scopeValue}". Expected one of: ${FIX_SCOPES.join(", ")}.`,
  );
  process.exit(1);
}

const scope = scopeValue;
const commentMode = hasFlag("-comment") || hasFlag("--comment");
const dateOverride = getOptionValue("--date");
const outputPath = getOptionValue("--output");
const reportPath = getOptionValue("--report");

if (reportPath && scope !== "ids") {
  console.error("--report is only supported with --scope ids.");
  process.exit(1);
}

if (commentMode && scope !== "auto" && scope !== "terms") {
  console.error(
    "-comment/--comment is only supported with --scope auto or --scope terms.",
  );
  process.exit(1);
}

const { rulesPath, overlayPath, schemaPath } = getResolvedPaths();
const schema = loadSchemaDocument();
// A single output or ID report keeps its historical consolidated target.
const target =
  getOptionValue("--target") ??
  (outputPath || reportPath ? "consolidated" : "both");
if (
  !["both", "overlay", "consolidated"].includes(target) ||
  (target === "both" && (outputPath || reportPath))
) {
  throw new Error(
    "Use --target consolidated or overlay for a single output or report.",
  );
}
const inputs =
  target === "both"
    ? [rulesPath, overlayPath]
    : [target === "overlay" ? overlayPath : rulesPath];
const sourcePaths = [rulesPath, overlayPath, schemaPath];
if (reportPath && sourcePaths.includes(resolve(reportPath))) {
  throw new Error(
    "The ID report must be separate from the rules and schema files.",
  );
}
if (
  outputPath &&
  sourcePaths.includes(resolve(outputPath)) &&
  resolve(outputPath) !== inputs[0]
) {
  throw new Error(
    "The output would overwrite a different rules or schema file.",
  );
}
if (outputPath && reportPath && resolve(outputPath) === resolve(reportPath)) {
  throw new Error("Use separate destinations for --output and --report.");
}

function fixDocument(
  source: RulesDocument,
  inputPath: string,
  base?: RulesDocument,
): RulesDocument | undefined {
  const entryDate = dateOverride ?? source.info.last_updated;
  if (scope === "auto") {
    const plan = collectAutoFixPlan(source, schema, base);

    printAutoCheck(
      "test:terms (definition title casing)",
      plan.definitionTermIssueCount,
      "fix:terms",
    );
    printAutoCheck(
      "test:terms (terms sync)",
      plan.termSyncIssueCount,
      "fix:terms",
    );
    printAutoCheck("test:ids", plan.idIssueCount, "fix:ids");
    printAutoCheck(
      "test:consistency (related rule references)",
      plan.relatedRuleIssueCount,
      "fix:related",
    );
    printAutoCheck(
      "test:consistency (inline rule display names)",
      plan.inlineRuleDisplayNameIssueCount,
      "fix:display-names",
    );
    printAutoCheck(
      "test:consistency (FRR subset applicability affects)",
      plan.subsetApplicabilityAffectsIssueCount,
      "fix:subset-affects",
    );
    printAutoCheck("test:order", plan.propertyOrderIssueCount, "fix:order");

    if (
      !plan.needsTermsFix &&
      !plan.needsIdsFix &&
      !plan.needsDisplayNamesFix &&
      !plan.needsRelatedFix &&
      !plan.needsSubsetAffectsFix &&
      !plan.needsOrderFix
    ) {
      console.log(green("No automatic fixes were needed."));
      return;
    }

    const result = applyAutoFixes(
      cloneDocument(source),
      schema,
      {
        addTermComments: commentMode,
        entryDate,
      },
      base,
    );

    if (result.idFixedCount > 0 || result.idSkippedCount > 0) {
      console.log(
        `[FIX] fix:ids applied ${result.idFixedCount} fix${result.idFixedCount === 1 ? "" : "es"}` +
          ` and skipped ${result.idSkippedCount} collision${result.idSkippedCount === 1 ? "" : "s"}.`,
      );
    }
    if (result.definitionTermFixedCount > 0 || result.termSyncFixedCount > 0) {
      console.log(
        `[FIX] fix:terms applied ${result.definitionTermFixedCount} definition title fix${
          result.definitionTermFixedCount === 1 ? "" : "es"
        } and synchronized ${result.termSyncFixedCount} entr${result.termSyncFixedCount === 1 ? "y" : "ies"}.`,
      );
    }
    if (result.propertyOrderFixedCount > 0) {
      console.log(
        `[FIX] fix:order applied ${result.propertyOrderFixedCount} property order fix${
          result.propertyOrderFixedCount === 1 ? "" : "es"
        }.`,
      );
    }
    if (result.relatedRuleFixedCount > 0) {
      console.log(
        `[FIX] fix:related added ${result.relatedRuleFixedCount} related rule reference${
          result.relatedRuleFixedCount === 1 ? "" : "s"
        }.`,
      );
    }
    if (result.inlineRuleDisplayNameFixedCount > 0) {
      console.log(
        `[FIX] fix:display-names repaired ${result.inlineRuleDisplayNameFixedCount} inline rule display name${
          result.inlineRuleDisplayNameFixedCount === 1 ? "" : "s"
        }.`,
      );
    }
    if (result.subsetApplicabilityAffectsFixedCount > 0) {
      console.log(
        `[FIX] fix:subset-affects updated ${result.subsetApplicabilityAffectsFixedCount} FRR subset applicability affects array${
          result.subsetApplicabilityAffectsFixedCount === 1 ? "" : "s"
        }.`,
      );
    }

    const remaining = collectAutoFixPlan(result.document, schema, base);
    if (
      remaining.needsTermsFix ||
      remaining.needsIdsFix ||
      remaining.needsDisplayNamesFix ||
      remaining.needsRelatedFix ||
      remaining.needsSubsetAffectsFix ||
      remaining.needsOrderFix
    ) {
      console.error(
        "Automatic fixes completed, but some fixable issues still remain.",
      );
      process.exitCode = 1;
      return result.document;
    }

    console.log(green("Applied all needed automatic fixes."));
    return result.document;
  }

  if (scope === "terms") {
    const plan = collectTermsFixPlan(source, base);
    if (!plan.needsFix) {
      console.log(green("Terms are already synchronized."));
      return;
    }

    const result = applyTermsFix(
      cloneDocument(source),
      {
        addComment: commentMode,
        entryDate,
      },
      base,
    );
    console.log(
      green(
        `Applied ${result.definitionTermFixedCount} definition fixes and synchronized ${result.termSyncFixedCount} entries.`,
      ),
    );
    return result.document;
  }

  if (scope === "ids") {
    const plan = collectIdsFixPlan(source);
    if (!plan.needsFix) {
      console.log(green("All IDs are aligned with their parent keys."));
      return;
    }

    const result = applyIdsFix(cloneDocument(source), { entryDate });

    if (reportPath) {
      writeJsonFile(reportPath, {
        input: inputPath,
        output: outputPath ?? inputPath,
        fix_count: result.fixedCount,
        skipped_collision_count: result.skippedCount,
        fixes: result.issues,
      });
    }

    console.log(green(`Applied ${result.fixedCount} ID fixes.`));
    return result.document;
  }

  if (scope === "display-names") {
    const plan = collectDisplayNamesFixPlan(source, base);
    if (!plan.needsFix) {
      console.log(
        green("All inline rule IDs include parenthesized rule names."),
      );
      return;
    }

    const result = applyDisplayNamesFix(cloneDocument(source), base);
    console.log(
      green(
        `Repaired ${result.fixedCount} inline rule display name${result.fixedCount === 1 ? "" : "s"}.`,
      ),
    );
    return result.document;
  }

  if (scope === "related") {
    const plan = collectRelatedFixPlan(source);
    if (!plan.needsFix) {
      console.log(
        green("All mentioned rule IDs are already included in related arrays."),
      );
      return;
    }

    const result = applyRelatedFix(cloneDocument(source));
    console.log(
      green(
        `Added ${result.fixedCount} related rule reference${result.fixedCount === 1 ? "" : "s"}.`,
      ),
    );
    return result.document;
  }

  if (scope === "subset-affects") {
    const plan = collectSubsetAffectsFixPlan(source);
    if (!plan.needsFix) {
      console.log(
        green(
          "All FRR subset applicability affects match requirement affects.",
        ),
      );
      return;
    }

    const result = applySubsetAffectsFix(cloneDocument(source));
    console.log(
      green(
        `Updated ${result.fixedCount} FRR subset applicability affects array${
          result.fixedCount === 1 ? "" : "s"
        }.`,
      ),
    );
    return result.document;
  }

  const plan = collectOrderFixPlan(source, schema);
  if (!plan.needsFix) {
    console.log(
      green("All object properties follow the schema-defined order."),
    );
    return;
  }

  const result = applyOrderFix(cloneDocument(source), schema);
  console.log(green(`Applied ${result.fixedCount} property order fixes.`));
  return result.document;
}

console.log(`Fix scope: ${scope}`);
const baseSource = loadRulesDocument(rulesPath);
let fixedBase = baseSource;
const pending = [];
for (const path of inputs) {
  console.log(`${basename(path)}: checking ${scope} fixes`);
  const source = path === rulesPath ? baseSource : loadRulesDocument(path);
  const result = fixDocument(
    source,
    path,
    path === overlayPath ? fixedBase : undefined,
  );
  if (path === rulesPath && result) fixedBase = result;
  if (outputPath) {
    if (result) {
      writeJsonFile(outputPath, result);
      console.log(
        green(`${basename(path)}: wrote candidate to ${outputPath}.`),
      );
    }
  } else {
    const original = await readFile(path, "utf8");
    const formatted = await format(
      result ? JSON.stringify(result, null, 2) : original,
      {
        filepath: path,
      },
    );
    if (formatted !== original) pending.push({ path, formatted });
  }
}
for (const { path, formatted } of pending) {
  await writeFile(path, formatted, "utf8");
  console.log(
    green(
      `${basename(path)}: wrote formatted rules to ${relative(process.cwd(), path)}.`,
    ),
  );
}
