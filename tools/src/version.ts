import type { RulesDocument } from "./types";

export const rulesVersionPattern = /^[0-9]{2}$/;

export function releaseName(info: RulesDocument["info"]): string {
  return `${info.meta.baseline}.v${info.version}`;
}
