import type { Git } from "./exec.ts";

export interface RepoFacts {
  headSha: string;
  /** The checked-out branch; null when HEAD is detached. */
  branch: string | null;
  /** `github.com/org/repo`, or null when there's no GitHub origin. */
  origin: string | null;
  commitCount: number;
  branches: number;
  tags: number;
  pullRequestRefs: number;
}

/** A repo acquired into a temporary mirror. */
export interface Repo {
  git: Git;
  /** The mirror's folder. */
  gitDir: string;
  facts: RepoFacts;
  /** false when the source was shallow or partial and the run went ahead. */
  fullHistory: boolean;
}

const GITHUB_REMOTE =
  /^(?:(?:https?|ssh|git):\/\/(?:[^@/]+@)?|[^@/]+@)github\.com[:/]([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/i;

/**
 * Normalizes a remote URL to `github.com/org/repo`, dropping any user or
 * token part. Returns null for anything that isn't a GitHub repo URL.
 */
export function normalizeGitHubOrigin(url: string): string | null {
  const match = GITHUB_REMOTE.exec(url);
  return match ? `github.com/${match[1]}/${match[2]}` : null;
}

/** Fetches a clone's old pull requests into refs that PULL_REQUEST_REF counts. */
export const FETCH_PULL_REQUESTS =
  "git fetch origin '+refs/pull/*/head:refs/remotes/origin/pull/*'";

const PULL_REQUEST_REF =
  /^refs\/pull\/[^/]+\/head$|^refs\/remotes\/[^/]+\/pull\//;

/** Counts commits and refs in the mirror (BUILD_PLAN chunk 02). */
export async function countHistory(
  git: Git,
  gitDir: string,
): Promise<
  Pick<RepoFacts, "commitCount" | "branches" | "tags" | "pullRequestRefs">
> {
  // Ref names can't contain spaces, so a space separates the fields.
  const refs = await git.run(
    ["for-each-ref", "--format=%(refname) %(symref)"],
    { cwd: gitDir },
  );
  let branches = 0;
  let tags = 0;
  let pullRequestRefs = 0;
  for (const line of refs.split("\n")) {
    const [ref, symref] = line.split(" ");
    // Symbolic refs like refs/remotes/origin/HEAD point at a branch that's
    // already counted.
    if (!ref || symref) continue;
    if (PULL_REQUEST_REF.test(ref)) pullRequestRefs++;
    else if (ref.startsWith("refs/heads/") || ref.startsWith("refs/remotes/"))
      branches++;
    else if (ref.startsWith("refs/tags/")) tags++;
  }
  const commitCount = Number(
    await git.run(["rev-list", "--all", "--count"], { cwd: gitDir }),
  );
  return { commitCount, branches, tags, pullRequestRefs };
}

/** Lists every file path at HEAD. */
export async function listHeadFiles(repo: Repo): Promise<string[]> {
  const paths: string[] = [];
  await repo.git.records(
    ["ls-tree", "-r", "-z", "--name-only", repo.facts.headSha],
    "\0",
    (path) => paths.push(path),
    { cwd: repo.gitDir },
  );
  return paths;
}

/** Reads a file as bytes, as it was at a commit. */
export function readFileAt(
  repo: Repo,
  commit: string,
  path: string,
): Promise<Buffer> {
  return repo.git.runBuffer(["cat-file", "blob", `${commit}:${path}`], {
    cwd: repo.gitDir,
  });
}

/** Reads a file at HEAD as bytes. */
export function readHeadFile(repo: Repo, path: string): Promise<Buffer> {
  return readFileAt(repo, repo.facts.headSha, path);
}
