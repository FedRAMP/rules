import { format } from "prettier/standalone";
import * as babel from "prettier/plugins/babel";
import * as estree from "prettier/plugins/estree";
import type { Snapshot } from "../core/json";
import type { Diagnostic } from "../core/types";

// Prettier's check would format internally and discard the result. Reuse
// the same rendering for the comparison and an explicit candidate (18H).
export function formatted(text: string) {
  return format(text, { parser: "json", plugins: [babel, estree] });
}

export async function formatting(source: Snapshot): Promise<Diagnostic[]> {
  if ((await formatted(source.text)) === source.text) return [];
  return [
    {
      at: source.at(""),
      code: "formatting",
      severity: "warning",
      message: "The rules file differs from Prettier’s JSON formatting.",
      correction: "Format this file with the package’s pinned Prettier version.",
    },
  ];
}
