import { qualification, title, type Mention } from "../checks/citations";
import type { Location } from "../core/types";
import { enumeration, escapePattern } from "../fedramp/vocabulary";
import type { Records } from "../fedramp/records";

export type Review = { at: Location; message: string; related?: readonly Location[] };
export type NameEdit = { kind: "display-name"; at: Location; before: string; after: string };

// An unresolved target has no known title boundary. Protect every adjacent
// group, including nested parentheses, from edits to IDs inside the group.
function overlaps(text: string, start: number, next: number) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i]!;
    if (c === "(") depth++;
    else if (!depth && !/\s/.test(c)) return false;
    else if (c === ")") depth--;
    if (depth && i >= next) return true;
  }
  return depth !== 0;
}

// Profile and audience qualifications often look like titles. Recognize
// complete sequences such as "Rev5 Class B Providers" without treating every
// title that starts with a class or stakeholder as a qualification.
function scopeLabel(schema: unknown) {
  const labels = ["affected_party", "certification_type", "certification_path"].flatMap((key) =>
    enumeration(schema, key),
  );
  const classes = enumeration(schema, "class_name").map(escapePattern).join("|");
  // A class list can be part of a longer qualification. Consume its ranges
  // and bare continuations as one token before looking for the next audience.
  const letter = `(?:${classes})`;
  const classList = `Class(?:es)? ${letter}(?:(?:,? (?:and |or |to |through |& )?|[-–—/])(?:Class )?${letter})*`;
  const tokens = labels.sort((a, b) => b.length - a.length).map(escapePattern);
  const token = new RegExp(`^(?:${classList}|${tokens.join("|")})(?= |,|$)`, "iu");
  return (label: string) => {
    let text = label.replace(/^(?:for|to|except|including) /i, "");
    while (text) {
      const word = token.exec(text);
      if (!word) return false;
      text = text.slice(word[0].length).replace(/^,? +(?:(?:and|or|&) +)?/i, "");
    }
    return true;
  };
}

// 18C. Only consume a recognizable title. Keep qualifications and ask the
// editor about uncertain prose, malformed nesting and multiple possible titles.
function suffix(tail: string, name: string, scoped: (label: string) => boolean) {
  const text = tail.trimStart();
  let consumed = 0;
  let rest = text;
  if (text.startsWith(`(${name})`)) {
    consumed = tail.length - text.length + name.length + 2;
    rest = tail.slice(consumed).trimStart();
  } else if (
    text !== tail &&
    text.startsWith(name) &&
    !/^[\p{L}\p{N}_-]/u.test(text.slice(name.length))
  ) {
    consumed = tail.length - text.length + name.length;
    rest = tail.slice(consumed).trimStart();
  }
  while (rest.startsWith("(")) {
    const match = /^\(([^()]+)\)/.exec(rest);
    if (!match) return;
    const label = match[1]!;
    if (
      !qualification.test(label) &&
      !/^(?:when|unless|except|for example|e\.g\.,?) /i.test(label)
    ) {
      if (rest !== text || !title.test(label) || scoped(label)) return;
      consumed = tail.length - text.length + match[0].length;
    }
    rest = rest.slice(match[0].length).trimStart();
  }
  return consumed;
}

export function planNames(
  local: Records,
  mentions: readonly Mention[],
  review: Review[],
  schema: unknown,
) {
  const scoped = scopeLabel(schema);
  const edits: NameEdit[] = [];
  for (const [pointer, group] of Map.groupBy(mentions, (m) => m.pointer)) {
    const at = local.source.at(pointer);
    const before = group[0]!.value;
    let after = before;
    let safe = true;
    // Work backwards so every offset refers to the original text.
    for (let i = group.length - 1; i >= 0; i--) {
      const { id, offset, needsName, owner, target, nameContainsId } = group[i]!;
      if (!needsName) continue;
      const name = target?.fields.name;
      function problem(why: string) {
        review.push({ at, message: `Review ${id} at character ${offset + 1}. ${why}` });
      }
      if (!owner || owner.ids.get(id)?.length !== 1 || typeof name !== "string" || !name.trim()) {
        // A dangling ID after an explicit rename still needs manual review.
        // Keep independent citations editable unless the spans may overlap.
        if (overlaps(before, offset + id.length, group[i + 1]?.offset ?? Infinity)) safe = false;
        problem("A unique current name is unavailable. Check the cited ID.");
        continue;
      }
      const start = offset + id.length;
      const length = suffix(before.slice(start), name, scoped);
      const next = group[i + 1];
      if (length === undefined || nameContainsId || (next && next.offset < start + length)) {
        safe = false;
        problem("Ambiguous parentheses or overlapping citations. Edit the phrase manually.");
        continue;
      }
      after = after.slice(0, start) + ` (${name})` + after.slice(start + length);
    }
    if (safe && before !== after) edits.push({ kind: "display-name", at, before, after });
  }
  return edits;
}
