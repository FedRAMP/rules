// Rules checks send the diagnostics they actually produced. Ordinary Bun tests
// have no rules document, so keep their test file and assertion details too.
export interface Finding {
  level: "error" | "warning";
  source: string;
  message: string;
  test?: string;
}

export function reportFinding(finding: Finding): void {
  if (process.env.FEDRAMP_CHECK_SUMMARY && process.send) {
    process.send(finding);
  } else if (finding.level === "warning") {
    console.warn(`${finding.source}: ${finding.message}`);
  }
}

function cleanMessage(message: string): string {
  return Bun.stripANSI(message)
    .split("\n")
    .filter((line) => !/^\s*(?:at |\d+ \||\^$|expect\(received\)\.)/.test(line))
    .join("\n")
    .trim();
}

function colorFinding(message: string): string {
  // Each subset field lists its most frequent values first, including ties.
  const topCounts = new Map<string, string>();
  let accent = 36;
  return message
    .split("\n")
    .map((line, index) => {
      const variant = /^(ID|Name|Description) \((\d+)\/\d+\) — /.exec(line);
      if (variant) {
        const prefix = variant[0];
        const field = variant[1]!;
        const count = variant[2]!;
        if (!topCounts.has(field)) topCounts.set(field, count);
        const mostFrequent = count === topCounts.get(field);
        accent = mostFrequent ? 36 : 33;
        const value = line.slice(prefix.length);
        const styledValue = mostFrequent ? value : `\x1b[33m${value}\x1b[0m`;
        return `\x1b[1;${accent}m${prefix}\x1b[0m${styledValue}`;
      }
      const path = /^(  FRR\.\*\.\S+) (\(.+\))$/.exec(line);
      if (path) {
        return `\x1b[2m${path[1]}\x1b[0m \x1b[1;${accent}m${path[2]}\x1b[0m`;
      }
      if (index === 0 && message.includes("\n")) return `\x1b[1m${line}\x1b[0m`;
      return line;
    })
    .join("\n");
}

export class CheckSummary {
  private findings: Finding[] = [];
  private failures = new Map<string, Finding>();
  private file = "Test runner";
  private diagnostic = "";
  private finished = false;

  receive(finding: Finding) {
    this.findings.push(finding);
  }

  typeErrors(output: string) {
    for (const block of Bun.stripANSI(output)
      .trim()
      .split(/\n(?=\S)/)) {
      if (!block || block.startsWith('error: script "typecheck"')) continue;
      const match = /^(.+?)\((\d+),(\d+)\): error (TS\d+): ([\s\S]*)/.exec(
        block,
      );
      this.receive({
        level: "error",
        source: match?.[1] ?? "TypeScript",
        message: match
          ? `Line ${match[2]}, column ${match[3]} (${match[4]}) — ${match[5]}`
          : block,
      });
    }
  }

  // Fall back to Bun's failure output for tests outside rulesTest, including
  // uncaught errors during imports. Ignore the repeated list before the totals.
  readLine(raw: string) {
    if (this.finished) return;
    const line = Bun.stripANSI(raw);
    if (/^\d+ tests? failed:|^\s*\d+ pass$/.test(line)) {
      this.flush();
      this.finished = true;
    } else if (line.endsWith(".test.ts:")) {
      this.flush();
      this.file = line.slice(0, -1);
    } else if (/^(?:✗|\(fail\)) /.test(line)) {
      const title = line.replace(/^(?:✗|\(fail\)) | \[\d+(?:\.\d+)?ms\]$/g, "");
      this.flush(title);
    } else if (/^(?:error|\w*Error): /.test(line)) {
      this.diagnostic = line.replace(/^error: /, "");
    } else if (this.diagnostic && !/^(?:[✓✗]|\(\w+\)) /.test(line)) {
      this.diagnostic += "\n" + line;
    }
  }

  private flush(test?: string) {
    const detail = cleanMessage(this.diagnostic);
    this.diagnostic = "";
    if (!test && !detail) return;
    this.failures.set(`${this.file}\n${test ?? detail}`, {
      level: "error",
      source: this.file,
      test,
      message: [test, detail].filter(Boolean).join("\n"),
    });
  }

  format(exitCode: number, color = false): string {
    this.flush();
    const reported = new Set(this.findings.map((entry) => entry.test));
    const entries = [
      ...this.findings,
      ...[...this.failures.values()].filter(
        (f) => !f.test || !reported.has(f.test),
      ),
    ];
    if (exitCode && !entries.some((entry) => entry.level === "error")) {
      entries.push({
        level: "error",
        source: "Test runner",
        message: `Bun exited with code ${exitCode} before reporting the failure. Run bun test to diagnose the interruption.`,
      });
    }
    const lines: string[] = [];
    for (const level of ["error", "warning"] as const) {
      const group = entries.filter((entry) => entry.level === level);
      if (!group.length) continue;
      const title = level === "error" ? "Errors to fix" : "Warnings to review";
      const heading = `${title} (${group.length})`;
      lines.push(
        "",
        color
          ? `\x1b[1;${level === "error" ? 31 : 33}m${heading}\x1b[0m`
          : heading,
      );
      for (const [source, items] of Map.groupBy(
        group,
        (entry) => entry.source,
      )) {
        lines.push("");
        lines.push(color ? `  \x1b[1;4m${source}\x1b[0m` : `  ${source}`);
        let previousMultiline = false;
        for (const { message } of items) {
          if (previousMultiline) lines.push("");
          const clean = cleanMessage(message);
          const text = color ? colorFinding(clean) : clean;
          lines.push("    - " + text.replaceAll("\n", "\n      "));
          previousMultiline = clean.includes("\n");
        }
      }
    }
    return lines.join("\n");
  }
}
