import type { RulesDocument } from "./types";

export function releaseName(info: RulesDocument["info"]): string {
  return `${info.meta.baseline}.v${info.version}`;
}
