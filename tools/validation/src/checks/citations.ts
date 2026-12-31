import type { Diagnostic } from "../core/types";
import type { Entry, Records } from "../fedramp/records";
import { fields } from "../fedramp/records";
import { prose } from "./text";

// 11B, E, F. Flow endpoints and resource titles require a target only.
// Validation and display-name repairs consume the same mention stream.
function named(pointer: string) {
  if (/^\/FRD\/data\/[^/]+\/[^/]+\/(?:definition|notes\/\d+)$/.test(pointer)) return true;
  const content = pointer.replace(
    /^\/(?:FRR\/[^/]+\/data\/[^/]+\/[^/]+|KSI\/[^/]+\/indicators)\/[^/]+\/(?:varies_by_class\/[^/]+\/)?/,
    "",
  );
  return (
    content !== pointer &&
    /^(?:statement|notes\/\d+|following_information\/\d+|following_categories\/\d+\/(?:name|description)|notification\/\d+\/(?:target|name|notes\/\d+))$/.test(
      content,
    )
  );
}

// A second title can be leftover text. An explicit class list or prose
// condition following a name can be a separate qualification.
export const qualification =
  /^(?:if|see)\b|^class(?:es)? [A-Z](?:(?:, | and | or | & |[-–])(?:class )?[A-Z])*$|\bonly$/i;
export const title =
  /^\p{Lu}[\p{L}\p{N}’'-]*(?:\s+(?:[\p{Lu}\p{N}][\p{L}\p{N}’'-]*|of|the|for|to|and|in|on|a|an|or|with|&))*$/u;

export type Mention = {
  pointer: string;
  value: string;
  id: string;
  offset: number;
  needsName: boolean;
  nameContainsId: boolean;
  owner?: Records;
  target?: Entry;
};

export function citationMentions(schema: unknown) {
  const defs = fields(fields(schema).$defs);
  const patterns = ["frr_requirement_id", "ksi_indicator_id"].map((key) => {
    const { pattern } = fields(defs[key]);
    if (typeof pattern !== "string" || !pattern.startsWith("^") || !pattern.endsWith("$"))
      throw new Error(`Expected an anchored ID pattern in $defs.${key}.`);
    return pattern.slice(1, -1);
  });
  const ids = new RegExp(String.raw`\b(?:${patterns.join("|")})\b`, "gu");
  const embedded = new RegExp(ids.source, "u");
  return function* (local: Records, base?: Records): Generator<Mention> {
    for (const { pointer, value } of local.source.strings) {
      if (/\/(?:updated|supersedes|reference_url_web_name)(?:\/|$)/.test(pointer)) continue;
      // Subset order is local membership. A visible pilot or base citation
      // cannot establish it, and display-name repairs must leave IDs alone.
      if (/^\/FRR\/[^/]+\/info\/(?:[^/]+\/)?subsets\/[^/]+\/display_order\//.test(pointer)) continue;
      if (!value.includes("-")) continue;
      const needsName = named(pointer);
      const masked = needsName ? prose(value) : "";
      for (const match of value.matchAll(ids)) {
        const id = match[0];
        const owner = local.target(id) ? local : base;
        const target = owner?.target(id);
        yield {
          pointer,
          value,
          id,
          owner,
          target,
          nameContainsId:
            typeof target?.fields.name === "string" && embedded.test(target.fields.name),
          offset: match.index,
          needsName: needsName && masked[match.index] !== "\uFFFC",
        };
      }
    }
  };
}

export function citations(schema: unknown) {
  const mentions = citationMentions(schema);
  return (local: Records, base?: Records, unverified = false) => {
    const issues: Diagnostic[] = [];
    for (const { pointer, value, id, owner, target, offset, needsName } of mentions(local, base)) {
      const at = local.source.at(pointer);
      if (!owner || !target) {
        if (!unverified)
          issues.push({
            at,
            code: "unknown-citation",
            severity: "error",
            message: `The citation ${id} at character ${offset + 1} has no target in scope.`,
            actual: id,
            expected: "a visible rule or indicator ID",
            correction: "Check the current ID and the document where the target is defined.",
          });
        continue;
      }
      const name = target.fields.name;
      if (typeof name !== "string" || !needsName || owner.ids.get(id)?.length !== 1) continue;
      const expected = `${id} (${name})`;
      const tail = value.slice(offset);
      // A following prose qualification, e.g. “(if applicable)”, is independent.
      const rest = tail.slice(expected.length);
      if (tail.startsWith(expected)) {
        const second = /^\s*\(([^()]+)\)/.exec(rest)?.[1];
        if (!second || qualification.test(second) || !title.test(second)) continue;
        issues.push({
          at,
          code: "review-citation",
          severity: "warning",
          expected,
          actual: value,
          related: [owner.source.at(target.pointer + "/name")],
          message: `A second possible title follows ${id} at character ${offset + 1}.`,
          correction: "Check whether the second parenthesis is an obsolete display name.",
        });
        continue;
      }
      issues.push({
        at,
        code: "citation-name",
        severity: "error",
        expected,
        actual: value,
        related: [owner.source.at(target.pointer + "/name")],
        message: `The citation of ${id} at character ${offset + 1} needs its exact current display name.`,
        correction: `Verify the intended ID and use “${expected}” once, replacing any stale name.`,
      });
    }
    return issues;
  };
}
