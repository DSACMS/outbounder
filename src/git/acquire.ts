import { realpath } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { RunDir } from "../run/tempdir.ts";
import type { Git, GitOptions } from "./exec.ts";
import { createGit, exit1AsNull, GitError } from "./exec.ts";
import type { Repo } from "./repo.ts";
import { countHistory, normalizeGitHubOrigin } from "./repo.ts";

/** A plain-language reason the run can't go on (exit code 2). */
export class AcquireError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AcquireError";
  }
}

export interface AcquireOptions {
  allowPartial: boolean;
}

async function isPartialClone(git: Git, options: GitOptions): Promise<boolean> {
  const get = (args: string[]): Promise<string | null> =>
    exit1AsNull(git.run(["config", ...args], options));
  if ((await get(["--get", "extensions.partialClone"])) !== null) return true;
  return (
    (await get(["--type=bool", "--get", "remote.origin.promisor"])) === "true"
  );
}

interface SourceFacts {
  headSha: string;
  branch: string | null;
  originUrl: string | null;
  fullHistory: boolean;
}

async function mirrorLocal(
  git: Git,
  path: string,
  dest: string,
  allowPartial: boolean,
): Promise<SourceFacts> {
  const source = await realpath(path);
  // Stops git from finding a repo in a parent folder, so a plain folder
  // inside some other repo isn't mistaken for the repo to check.
  const options = {
    cwd: source,
    env: { GIT_CEILING_DIRECTORIES: dirname(source) },
  };
  try {
    await git.run(["rev-parse", "--git-dir"], options);
  } catch (error) {
    if (
      error instanceof GitError &&
      /not a git repository/.test(error.message)
    ) {
      throw new AcquireError(
        `${path} isn't a git repo. Point outbounder at the repo's top folder.`,
      );
    }
    throw error;
  }

  const headSha = await exit1AsNull(
    git.run(["rev-parse", "--verify", "-q", "HEAD^{commit}"], options),
  );
  if (headSha === null) throw new AcquireError(`${path} has no commits yet.`);

  const shallow =
    (await git.run(["rev-parse", "--is-shallow-repository"], options)) ===
    "true";
  const partial = await isPartialClone(git, options);
  if (shallow && !allowPartial) {
    throw new AcquireError(
      `${path} is a shallow clone, so part of its history is missing. Get the full history with \`git fetch --unshallow\` in that folder, then run outbounder again.`,
    );
  }
  if (partial && !allowPartial) {
    throw new AcquireError(
      `${path} is a partial clone, so some of its history was never downloaded. Clone the repo again without --filter, then run outbounder again.`,
    );
  }

  const branch = await exit1AsNull(
    git.run(["symbolic-ref", "-q", "--short", "HEAD"], options),
  );
  const originUrl = await exit1AsNull(
    git.run(["config", "--get", "remote.origin.url"], options),
  );
  await git.run(["clone", "--mirror", "--quiet", source, dest]);

  // A commit that no branch or tag contains won't be published, and the
  // history scan (which follows refs) would never see it.
  const containing = await git.run(
    ["for-each-ref", "--count=1", "--contains", headSha, "--format=%(refname)"],
    { cwd: dest },
  );
  if (containing === "") {
    throw new AcquireError(
      `The commit checked out in ${path} isn't on any branch or tag. Check out a branch, then run outbounder again.`,
    );
  }
  return { headSha, branch, originUrl, fullHistory: !(shallow || partial) };
}

/**
 * Deletes pull request merge refs from the mirror. GitHub creates them for
 * its own test merges and nobody pushed them, but a fetch of `refs/pull/*`
 * brings them in. Keeping them would count those commits, so the same repo
 * would get a different commit count and fingerprint depending on how its
 * pull requests were fetched.
 */
async function dropMergeRefs(git: Git, gitDir: string): Promise<void> {
  const deletes = await git.run(
    [
      "for-each-ref",
      "--format=delete %(refname)",
      "refs/pull/*/merge",
      "refs/remotes/*/pull/*/merge",
    ],
    { cwd: gitDir },
  );
  if (deletes === "") return;
  await git.run(["update-ref", "--stdin"], {
    cwd: gitDir,
    input: `${deletes}\n`,
  });
}

/** Clones the local repo into a temporary mirror and reads its facts. */
export async function acquire(
  path: string,
  runDir: RunDir,
  options: AcquireOptions,
): Promise<Repo> {
  const git = createGit(runDir);
  const gitDir = join(runDir.path, "repo.git");
  const source = await mirrorLocal(git, path, gitDir, options.allowPartial);
  await dropMergeRefs(git, gitDir);
  return {
    git,
    gitDir,
    fullHistory: source.fullHistory,
    facts: {
      headSha: source.headSha,
      branch: source.branch,
      origin:
        source.originUrl === null
          ? null
          : normalizeGitHubOrigin(source.originUrl),
      ...(await countHistory(git, gitDir)),
    },
  };
}
