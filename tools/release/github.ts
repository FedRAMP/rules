// Workflow-only service boundary. No checkout or generation commands.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { base, compareVersions, maxArchive } from "fedramp-rules-validation/distribution";
import { check, inspect, type Candidate } from "./candidate";
import { publication, repository, requireFork } from "./fork";
import { requirePublicationVersion } from "../ci/versions";

type Release = {
  id: number;
  tag_name: string;
  name: string;
  body: string;
  immutable?: boolean;
  draft: boolean;
  prerelease: boolean;
};
type Asset = { id: number; state: string; name: string; size: number };
type GitObject = { type: string; sha: string };
type Request = {
  method?: "POST" | "PATCH" | "DELETE";
  data?: object;
  optional?: boolean;
  binary?: boolean;
};

function requireValue(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

class GitHub {
  constructor(private readonly write: boolean) {}

  private async request(path: string, options: Request) {
    const { method = "GET", data, optional, binary } = options;
    requireValue(!options.method || this.write, "Read-only preview cannot modify GitHub.");
    const upload = Buffer.isBuffer(data);
    const host = upload ? "uploads.github.com" : "api.github.com";
    const url = "https://" + host + "/repos/" + repository + path;
    const response = await fetch(url, {
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(120000),
      headers: {
        Accept: binary ? "application/octet-stream" : "application/vnd.github+json",
        Authorization: "Bearer " + process.env.GH_TOKEN,
        "User-Agent": "rules-release",
        "Content-Type": upload ? "application/zip" : "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: upload ? data : data && JSON.stringify(data),
    });
    if (optional && response.status === 404) return;
    if (binary && response.status === 302) {
      // Never forward the workflow token to the asset CDN.
      const target = new URL(response.headers.get("location")!);
      requireValue(
        target.protocol === "https:" && target.hostname.endsWith(".githubusercontent.com"),
        "Unexpected asset redirect.",
      );
      const download = await fetch(target, {
        redirect: "error",
        signal: AbortSignal.timeout(120000),
      });
      requireValue(download.ok, "Asset download failed with HTTP " + download.status);
      return download;
    }
    if (!response.ok)
      throw new Error(
        method +
          " " +
          repository +
          path +
          " HTTP " +
          response.status +
          " " +
          (await response.text()).slice(0, 800),
      );
    return response;
  }

  async api<T>(path: string, options: Request = {}): Promise<T> {
    const res = await this.request(path, options);
    return res && res.status !== 204 ? ((await res.json()) as T) : (undefined as T);
  }

  async confirm(commit?: string) {
    const repo = await this.api<{ id: number; full_name: string; fork: boolean }>("");
    requireFork(repo.full_name, String(repo.id));
    requireValue(repo.fork, "Expected a test fork.");
    if (commit) {
      const head = await this.api<{ object: GitObject }>("/git/ref/heads/main");
      requireValue(head.object.sha === commit, "Fork main advanced. Start a fresh release.");
    }
  }

  async releases() {
    const releases: Release[] = [];
    for (let page = 1; ; page++) {
      const batch = await this.api<Release[]>("/releases?per_page=100&page=" + page);
      releases.push(...batch);
      if (batch.length < 100) return releases;
    }
  }

  async tag(name: string) {
    const ref = await this.api<{ object: GitObject } | undefined>("/git/ref/tags/" + name, {
      optional: true,
    });
    if (!ref) return;
    let obj = ref.object;
    for (let i = 0; i < 8; i++) {
      requireValue(/^[0-9a-f]{40}$/.test(obj.sha), "Invalid ref SHA.");
      if (obj.type === "commit") return obj.sha;
      requireValue(obj.type === "tag", "Tag must resolve to a commit.");
      obj = (await this.api<{ object: GitObject }>("/git/tags/" + obj.sha)).object;
    }
    throw new Error("Tag nesting too deep.");
  }

  async point(name: string, old: string | undefined, sha: string) {
    if (!old)
      await this.api("/git/refs", { method: "POST", data: { ref: "refs/tags/" + name, sha } });
    else if (old !== sha)
      await this.api("/git/refs/tags/" + name, { method: "PATCH", data: { sha, force: true } });
  }

  async asset(release: Release, allowPartial = false) {
    const list = await this.api<Asset[]>("/releases/" + release.id + "/assets?per_page=100");
    const asset = list[0];
    if (!asset) return;
    requireValue(
      list.length === 1 && asset.name === base + "-" + release.tag_name + ".zip",
      "Unexpected release assets.",
    );
    if (allowPartial && asset.state !== "uploaded") return { asset };
    requireValue(
      asset.state === "uploaded" && asset.size > 0 && asset.size <= maxArchive,
      "Incomplete or oversized asset.",
    );
    const res = await this.request("/releases/assets/" + asset.id, { binary: true });
    requireValue(res?.body, "Empty download.");
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      requireValue(size <= asset.size, "Oversized download.");
      chunks.push(Buffer.from(chunk));
    }
    requireValue(size === asset.size, "Incomplete download.");
    return { asset, bytes: Buffer.concat(chunks) };
  }
}

async function release(candidate: Candidate, write: boolean, force: boolean, requested: boolean) {
  const { version, commit, zip, asset, notes } = candidate;
  const gh = new GitHub(write);
  await gh.confirm(requested ? commit : undefined);
  const metadata = publication(version, commit, notes);
  const releases = await gh.releases();
  const matching = releases.filter((r) => r.tag_name === version);
  requireValue(matching.length <= 1, "Ambiguous release or draft.");
  let existing = matching[0];
  const target = await gh.tag(version);
  requireValue(
    force || !target || target === commit,
    "Version tag points to a different commit.",
  );
  if (existing) {
    requireValue(!force || !existing.immutable, "Cannot replace an immutable release.");
    requireValue(
      force ||
        (target === commit &&
          existing.name === metadata.name &&
          existing.body === metadata.body &&
          !existing.prerelease),
      "Conflicting release metadata.",
    );
  }
  const current = existing && (await gh.asset(existing, force));
  requireValue(force || !current || current.bytes?.equals(zip), "Existing ZIP differs.");
  requireValue(
    force || !existing || existing.draft || current,
    "Published release has no asset.",
  );
  // Only the current release's payload is in scope. Use published version
  // names for monotonicity and resolve a tag only to identify a moving alias.
  const alias = await gh.tag("2026");
  let known = force || !alias || alias === commit;
  for (const item of releases) {
    const name = item.tag_name;
    if (
      item.draft ||
      item.prerelease ||
      !/^(?:[a-zA-Z0-9][a-zA-Z0-9_-]*\.v\d{2,}|2026\.\d\d\.\d\d(?:\.\d{2,})?)$/.test(name)
    )
      continue;
    requireValue(compareVersions(name, version) <= 0, "Refusing rollback from " + name);
    if (!known && (await gh.tag(name)) === alias) known = true;
  }
  requireValue(known, "2026 tag does not point to a known release.");
  // Both the read-only preflight for a requested publication and the writer
  // check the live sequence. A dry run can still preview work in progress.
  if (requested)
    requirePublicationVersion(version, releases, !!existing && !existing.draft && !existing.prerelease);
  if (!write)
    return force
      ? "Forced preview. Reissue " +
          version +
          " and its ZIP, then move 2026 from " +
          (alias ?? "absent") +
          " to " +
          commit +
          "."
      : "Preview passed. No changes.";
  await gh.confirm(commit);
  const draft = { ...metadata, target_commitish: commit, draft: true, prerelease: false };
  if (force && existing) {
    existing = await gh.api<Release>("/releases/" + existing.id, {
      method: "PATCH",
      data: draft,
    });
    requireValue(existing.draft, "Cannot replace an active release.");
  }
  await gh.point(version, target, commit);
  if (!existing)
    existing = await gh.api<Release>("/releases", {
      method: "POST",
      data: { ...draft, tag_name: version },
    });
  if (force || !current) {
    requireValue(existing.draft, "Upload requires a draft.");
    if (current) await gh.api("/releases/assets/" + current.asset.id, { method: "DELETE" });
    await gh.api("/releases/" + existing.id + "/assets?name=" + encodeURIComponent(asset), {
      method: "POST",
      data: zip,
    });
    requireValue(
      (await gh.asset(existing))?.bytes?.equals(zip),
      "Uploaded ZIP verification failed.",
    );
  }
  if (existing.draft)
    existing = await gh.api<Release>("/releases/" + existing.id, {
      method: "PATCH",
      data: { draft: false, make_latest: "true" },
    });
  requireValue(
    !existing.draft &&
      !existing.prerelease &&
      existing.tag_name === version &&
      existing.name === metadata.name &&
      existing.body === metadata.body,
    "Unexpected published release metadata.",
  );
  await gh.point("2026", alias, commit);
  requireValue(
    (await gh.tag(version)) === commit && (await gh.tag("2026")) === commit,
    "Unexpected published tag targets.",
  );
  return "Verified release " + existing.id + " and both tags at " + commit + ".";
}

async function main() {
  const env = process.env;
  requireFork(env.GITHUB_REPOSITORY, env.GITHUB_REPOSITORY_ID);
  const mode = process.argv[2];
  requireValue(
    env.GITHUB_ACTIONS === "true" &&
      env.GITHUB_EVENT_NAME === "workflow_dispatch" &&
      (mode === "preview" || mode === "publish") &&
      env.GH_TOKEN,
    "Use the manual release workflow.",
  );
  requireValue(
    [env.DRY_RUN, env.FORCE_REPLACE].every((v) => v === "false" || v === "true"),
    "Invalid dispatch selections.",
  );
  const write = mode === "publish",
    requested = env.DRY_RUN === "false";
  requireValue(!write || requested, "Cannot publish a dry run.");
  requireValue(!requested || env.GITHUB_REF === "refs/heads/main", "Publication requires main.");
  const candidate = check(
    join(env.RUNNER_TEMP!, "candidate"),
    env.GITHUB_SHA!,
    env.CANDIDATE_DIGEST!,
  );
  inspect(candidate, requested);
  const status = await release(candidate, write, env.FORCE_REPLACE === "true", requested);
  console.log(status);
  appendFileSync(
    env.GITHUB_STEP_SUMMARY!,
    [
      "## " + repository + " · " + candidate.version,
      status,
      "Commit `" + candidate.commit + "`",
      "ZIP `" + candidate.asset + "`",
      "SHA-256 `" + candidate.zipHash + "`",
      candidate.notes,
    ].join("\n\n"),
  );
}

main().catch((error) => {
  console.error(String(error));
  console.error("Inspect the fork's release, upload and tags before rerunning the same commit.");
  process.exitCode = 1;
});
