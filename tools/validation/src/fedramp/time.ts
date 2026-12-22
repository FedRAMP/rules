import { normative } from "./vocabulary";

// 3A–F. Extract evidence from the statement alone, before looking at any
// structured values. A number must be part of the duration itself.
const obligation = normative(["MUST", "SHOULD", "MAY"], true);
const small =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const under100 = `(?:${small.join("|")}|(?:${tens.join("|")})(?:[ -](?:${small.slice(1, 10).join("|")}))?)`;
const under1000 = `(?:(?:a|${small.slice(1, 10).join("|")}) hundred(?: (?:and )?${under100})?|${under100})`;
const spelled = `(?:(?:a|${under1000}) thousand(?: (?:and )?${under1000})?|${under1000})`;
const number = String.raw`(?:\d+(?:,\d{3})*(?:\.\d+)?|${spelled})`;
const unit = String.raw`(?:(?:business|calendar)[ -]days?|(?:calendar )?(?:hours?|days?|weeks?|months?|quarters?|years?))`;
const amount = new RegExp(String.raw`\b(${number}|an?)[ -]+(${unit})\b`, "gi");
const implicit = new RegExp(String.raw`\b(?:each|every|per|once a|once an) +(${unit})\b`, "gi");
// Keep both bounds together before looking for singleton amounts. A writer
// may repeat a number in parentheses or suspend the first unit ("3- to 5-day").
const digits = String.raw`\d+(?:,\d{3})*`;
const bound = String.raw`(${number})(?: +\((${digits})\))?`;
const interval = new RegExp(
  String.raw`\b(?:between |from )?${bound}(?:[ -]+(${unit}))?(\s*[-–—]\s*|-?\s+(?:to|through|and(?: no more than)?)\s+)${bound}[ -]+(${unit})\b`,
  "gi",
);
const compound = new RegExp(`^${spelled}$`, "i");
const paired = new RegExp(String.raw`\b(${spelled}) +\((${digits})\) +(${unit})\b`, "gi");
const cadence: Record<string, [number, string]> = {
  hourly: [1, "hours"],
  daily: [1, "days"],
  weekly: [1, "weeks"],
  monthly: [1, "months"],
  quarterly: [3, "months"],
  annual: [1, "years"],
  annually: [1, "years"],
  yearly: [1, "years"],
};

function quantity(text: string) {
  if (/^an?$/i.test(text)) return 1;
  if (/^\d/.test(text)) return Number(text.replaceAll(",", ""));
  let thousands = 0;
  let result = 0;
  for (const part of text.toLowerCase().split(/[ -]/)) {
    if (part === "and") continue;
    if (part === "thousand") {
      thousands = result * 1000;
      result = 0;
    } else if (part === "hundred") result *= 100;
    else if (part === "a") result = 1;
    else result += small.includes(part) ? small.indexOf(part) : 10 * (2 + tens.indexOf(part));
  }
  return thousands + result;
}

function units(text: string) {
  const name = text.toLowerCase();
  if (name.startsWith("business")) return "bizdays";
  if (name.startsWith("calendar")) return units(name.slice(9));
  return name.endsWith("s") ? name : name + "s";
}

export type Timing = {
  phrase: string;
  expected?: Record<string, string | number>;
  review?: string;
  secondary?: boolean;
};

type Mention = { index: number; end: number; unit: string; value: number; upper?: number };

// Reject a partial reading of a compound amount or frequency. For
// instance, “an hour” inside “half an hour” cannot establish a full hour.
const complexAmount = new RegExp(
  String.raw`(?:\b(?:half|quarter|third)(?: of)?(?: an?)?|\d+\/\d+|[¼½¾])[- ]*(?:${unit})\b|\b(?:${unit}) and a half\b`,
  "i",
);
const complexRate = new RegExp(
  String.raw`\b(?:twice|thrice|\w+ times) (?:per|a|an|each|every|${Object.keys(cadence).join("|")})\b|\bevery other (?:${unit})\b`,
  "i",
);
const fractional = new RegExp(String.raw`\bhalf[ -]an?[ -](${unit})\b`, "gi");
const unfamiliarUnit = new RegExp(
  String.raw`\b(?:${number}|an?|every|each|per)[ -]+(?:business[ -]hours?|working[ -](?:days?|hours?)|minutes?|seconds?)\b`,
  "i",
);

export function timing(text: string): Timing | undefined {
  if (
    complexRate.test(text) ||
    unfamiliarUnit.test(text) ||
    /\b(?:(?:bi|semi)[ -]?(?:weekly|monthly|annual(?:ly)?)|biennially|fortnight(?:ly)?)\b/i.test(
      text,
    )
  )
    return { phrase: text, review: "unfamiliar or ambiguous frequency" };
  if (
    complexAmount.test(text) &&
    (!/\bhalf[ -]an?[ -]/i.test(text) || /\band (?:a )?half\b/i.test(text))
  )
    return { phrase: text, review: "fractional amount" };
  const found: Mention[] = [];
  function add(m: RegExpExecArray, value: number, unit: string, upper?: number) {
    const end = m.index + m[0].length;
    if (unit === "quarters") {
      value *= 3;
      if (upper !== undefined) upper *= 3;
      unit = "months";
    }
    if (!found.some((f) => f.end > m.index && f.index < end))
      found.push({ index: m.index, end, value, unit, upper });
  }
  for (const m of text.matchAll(fractional)) add(m, 0.5, units(m[1]!));
  for (const m of text.matchAll(interval)) {
    const [, low, lowDigits, firstUnit, separator, high, highDigits, lastUnit] = m;
    if (!firstUnit && separator === "-" && compound.test(low + "-" + high)) continue;
    if (separator!.trim().toLowerCase() === "and" && !/^between /i.test(m[0])) continue;
    if (
      (lowDigits && quantity(low!) !== quantity(lowDigits)) ||
      (highDigits && quantity(high!) !== quantity(highDigits))
    )
      return { phrase: text, review: "conflicting written and numeric amounts" };
    if (!firstUnit || units(firstUnit) === units(lastUnit!))
      add(m, quantity(low!), units(lastUnit!), quantity(high!));
  }
  for (const m of text.matchAll(paired)) {
    if (quantity(m[1]!) !== quantity(m[2]!))
      return { phrase: text, review: "conflicting written and numeric amounts" };
    add(m, quantity(m[1]!), units(m[3]!));
  }
  for (const m of text.matchAll(implicit)) add(m, 1, units(m[1]!));
  for (const m of text.matchAll(amount)) add(m, quantity(m[1]!), units(m[2]!));
  for (const m of text.matchAll(
    /\b(hourly|daily|weekly|monthly|quarterly|annual|annually|yearly)\b/gi,
  )) {
    // A capitalized event name alone does not schedule an action.
    if (
      /^[A-Z][a-z]+ [A-Z][a-z]/.test(text.slice(m.index)) &&
      !/\b(?:at least|every)\s+$/i.test(text.slice(0, m.index))
    )
      continue;
    const [value, unit] = cadence[m[0].toLowerCase()]!;
    add(m, value, unit);
  }
  found.sort((a, b) => a.index - b.index);
  const first = found[0];
  if (!first) {
    if (/\b(?:several|few|many|couple of) (?:days|months|weeks|years|hours)\b/i.test(text))
      return { phrase: text, review: "unfamiliar schedule" };
    return;
  }
  const before = text.slice(0, first.index);
  const after = text.slice(first.end);
  let upper = first.upper;
  const second = found.find(
    (f) => f.value !== first.value || f.upper !== first.upper || f.unit !== first.unit,
  );
  if (second) {
    const between = text.slice(first.end, second.index);
    if (
      found.length === 2 &&
      second.unit === first.unit &&
      upper === undefined &&
      second.upper === undefined &&
      /\b(?:at least|no (?:less|earlier) than|minimum of)\s*$/i.test(before) &&
      !between.match(obligation) &&
      /(?:^|\b(?:and|but)\b|,)\s*(?:within|at most|no (?:more|later) than|maximum of)\s*$/i.test(
        between,
      )
    )
      upper = second.value;
    else return { phrase: text, review: "multiple time expressions" };
  }
  const expected: Record<string, string | number> =
    upper === undefined
      ? { timeframe_type: first.unit, timeframe_num: first.value }
      : { timeframe_type: first.unit, timeframe_num_min: first.value, timeframe_num_max: upper };
  const obligations = before.match(obligation) ?? [];
  const secondary = obligations.length > 1;
  let review: string | undefined;
  if (/\b(?:past|previous|last)\s*$/i.test(before) || /^\s+(?:old|of histor\w*)\b/i.test(after))
    review = "age of evidence or historical window";
  else if (/\b(?:unless|exemption)\b/i.test(text) || obligations.at(-1) === "MAY")
    review = "exception or optional action";
  else if (/\b(?:their|its|the)\s+$/i.test(before) && /^annual\b/i.test(text.slice(first.index)))
    review = "reference to an annual event";
  return { phrase: text, expected, secondary, review };
}
