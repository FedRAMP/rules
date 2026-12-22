// Include ad hoc warnings from ordinary tests as well as rules-file checks.
import { format } from "node:util";
import { reportFinding } from "../src/check-summary";

if (process.env.FEDRAMP_CHECK_SUMMARY && process.send) {
  console.warn = (...args) => {
    reportFinding({
      level: "warning",
      source: "Test runner",
      message: format(...args),
    });
  };
}
