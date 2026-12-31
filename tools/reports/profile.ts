import type { ProfileRule } from "../rules/profile";
import type { ClassName } from "../rules/types";

const FORCE_ORDER = [
  "MUST",
  "MUST NOT",
  "SHOULD",
  "SHOULD NOT",
  "MAY",
  "unspecified",
] as const;

export function renderProfile(
  rules: ProfileRule[],
  className: ClassName,
): string {
  if (!rules.length) return "0 rules";
  const lines: string[] = [];
  for (const force of FORCE_ORDER) {
    const group = rules.filter((rule) => rule.force === force);
    if (!group.length) continue;
    if (lines.length) lines.push("");
    lines.push(
      `${force === "unspecified" ? "Unspecified" : force} (${group.length}):`,
      "",
    );
    lines.push(
      ...group.map(
        (rule) =>
          `${rule.id} (${rule.name})${rule.force === "unspecified" ? ` [missing effective Class ${className} force; force unspecified]` : ""}`,
      ),
    );
  }
  return lines.join("\n");
}
