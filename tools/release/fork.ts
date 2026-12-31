// Temporary deployment boundary for this fork. Review separately before any transfer.
export const repository = "FedRAMP/rules-tmp";
export const repositoryId = "1508746336";

export function requireFork(name: string | undefined, id: string | undefined) {
  if (name !== repository || id !== repositoryId) throw new Error("Unexpected release repository.");
}

export function publication(version: string, commit: string, notes: string) {
  // Keep issue references and contributor handles inert in the public test release.
  const fence = "`".repeat(Math.max(3, ...(notes.match(/`+/g) ?? []).map((s) => s.length + 1)));
  return {
    name: "[FORK TEST] " + version,
    body: [
      "**Test release from FedRAMP/rules-tmp. Do not use for compliance.**",
      "",
      "Reviewed commit `" + commit + "`",
      "",
      fence + "markdown",
      notes.trimEnd(),
      fence,
    ].join("\n"),
  };
}
