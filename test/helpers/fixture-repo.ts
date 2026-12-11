import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Git } from "../../src/git/exec.ts";
import { createGit } from "../../src/git/exec.ts";

export interface FixtureCommit {
  /** A label that branches, tags, PR refs and later commits can point at. */
  id?: string;
  /** The parent's label. Defaults to the commit before this one in the list. */
  parent?: string;
  message: string;
  /** Files to write, relative to the repo root. null deletes the file. */
  files: Record<string, string | null>;
  /** Replaces the fixed author identity for this commit. */
  author?: { name: string; email: string };
}

export interface FixtureSpec {
  commits: FixtureCommit[];
  /** Branch name → commit label. */
  branches: Record<string, string>;
  /** Tag name → commit label. */
  tags?: Record<string, string>;
  /** PR number → commit label, written as refs/pull/N/head. */
  pullRequests?: Record<number, string>;
  /** What's checked out at the end. */
  checkout: { branch: string } | { detached: string };
}

export interface FixtureRepo {
  /** The repo's working folder. */
  path: string;
  /** Commit label → SHA. */
  shas: Record<string, string>;
  /** Runs git with the same isolation the tool uses. */
  git: Git;
  /** A shallow (depth 1) or partial (blob:none) clone over file://. */
  cloneAs(kind: "shallow" | "partial"): Promise<string>;
  cleanup(): Promise<void>;
}

/** Fixed identities and incrementing fixed dates keep SHAs stable. */
function commitEnv(index: number): Record<string, string> {
  const date = `${1_700_000_000 + index * 60} +0000`;
  return {
    GIT_AUTHOR_NAME: "Fixture Author",
    GIT_AUTHOR_EMAIL: "author@example.com",
    GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_NAME: "Fixture Committer",
    GIT_COMMITTER_EMAIL: "committer@example.com",
    GIT_COMMITTER_DATE: date,
  };
}

function shaOf(shas: Record<string, string>, label: string): string {
  const sha = shas[label];
  if (sha === undefined)
    throw new Error(`No fixture commit has id "${label}".`);
  return sha;
}

/** Builds a git repo in a temp folder from a declarative spec. */
export async function createFixtureRepo(
  spec: FixtureSpec,
): Promise<FixtureRepo> {
  const root = await mkdtemp(join(tmpdir(), "outbounder-fixture-"));
  const runDir = { path: root, gitConfig: join(root, "gitconfig") };
  await writeFile(runDir.gitConfig, "");
  const git = createGit(runDir);
  const path = join(root, "repo");
  const inRepo = { cwd: path };
  await git.run(["init", "--quiet", "--initial-branch=main", path]);

  const shas: Record<string, string> = {};
  let previous: string | undefined;
  for (const [index, commit] of spec.commits.entries()) {
    const parent =
      commit.parent === undefined ? previous : shaOf(shas, commit.parent);
    if (parent !== undefined) {
      await git.run(["checkout", "--quiet", "--detach", parent], inRepo);
    }
    for (const [file, content] of Object.entries(commit.files)) {
      const full = join(path, file);
      if (content === null) {
        await rm(full);
        continue;
      }
      await mkdir(dirname(full), { recursive: true });
      await writeFile(full, content);
    }
    await git.run(["add", "--all"], inRepo);
    await git.run(
      ["commit", "--quiet", "--allow-empty", "-m", commit.message],
      {
        ...inRepo,
        env: {
          ...commitEnv(index),
          ...(commit.author && {
            GIT_AUTHOR_NAME: commit.author.name,
            GIT_AUTHOR_EMAIL: commit.author.email,
          }),
        },
      },
    );
    previous = await git.run(["rev-parse", "HEAD"], inRepo);
    if (commit.id !== undefined) shas[commit.id] = previous;
  }

  // The first commit landed on "main"; only the spec's branches should exist.
  await git.run(["checkout", "--quiet", "--detach"], inRepo);
  await git.run(["update-ref", "-d", "refs/heads/main"], inRepo);
  const refs: [string, string][] = [
    ...Object.entries(spec.branches).map(([n, l]): [string, string] => [
      `refs/heads/${n}`,
      l,
    ]),
    ...Object.entries(spec.tags ?? {}).map(([n, l]): [string, string] => [
      `refs/tags/${n}`,
      l,
    ]),
    ...Object.entries(spec.pullRequests ?? {}).map(
      ([n, l]): [string, string] => [`refs/pull/${n}/head`, l],
    ),
  ];
  for (const [ref, label] of refs) {
    await git.run(["update-ref", ref, shaOf(shas, label)], inRepo);
  }
  const checkout =
    "branch" in spec.checkout
      ? [spec.checkout.branch]
      : ["--detach", shaOf(shas, spec.checkout.detached)];
  await git.run(["checkout", "--quiet", ...checkout], inRepo);

  return {
    path,
    shas,
    git,
    cloneAs: async (kind) => {
      const dest = join(root, kind);
      const flag = kind === "shallow" ? "--depth=1" : "--filter=blob:none";
      await git.run(
        ["clone", "--quiet", flag, pathToFileURL(path).href, dest],
        {
          // upload-pack refuses filters unless the serving repo allows them.
          env: {
            GIT_CONFIG_COUNT: "1",
            GIT_CONFIG_KEY_0: "uploadpack.allowFilter",
            GIT_CONFIG_VALUE_0: "true",
          },
        },
      );
      return dest;
    },
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}
