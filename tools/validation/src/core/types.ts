export type Location = {
  sourceId: string;
  pointer: string;
  line?: number;
  column?: number;
};

export type Finding = {
  checkId: string;
  // Structural evidence grouped under a more specific diagnostic (22A).
  schemaErrors?: Finding[];
  code: string;
  severity: "error" | "warning";
  at: Location;
  related?: readonly Location[];
  recordId?: string;
  message: string;
  correction: string;
  expected?: unknown;
  actual?: unknown;
};

export type Diagnostic = Omit<Finding, "checkId">;

export interface Check<Context> {
  readonly id: string;
  readonly decisions: readonly string[];
  readonly scope: "input" | "source";
  readonly requires: readonly string[];
  run(context: Readonly<Context>): readonly Diagnostic[];
}

export type InputResult = {
  sourceId: string;
  role: "config" | "schema" | "ordering" | "consolidated" | "overlay" | "artifact" | "changelog";
  base?: string;
  sha256?: string;
  reads: number;
  parses: number;
  completed: string[];
  unavailable: { checkId: string; reason: string }[];
};

export type Failure = {
  at: Location;
  message: string;
  correction: string;
  checkId?: string;
};

export type RunResult = {
  version: string;
  suite: string;
  selected: string[];
  inputs: InputResult[];
  schemaCompiles: number;
  findings: Finding[];
  failures: Failure[];
  status: 0 | 1 | 2;
};
