import { realpath } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { RunDir } from "../run/tempdir.ts";
import type { Git, GitOptions } from "./exec.ts";
import { createGit, exit1AsNull, GitError } from "./exec.ts";
import type { Repo } from "./repo.ts";
import { countHistory, normalizeGitHubOrigin } from "./repo.ts";
import type { Target } from "./target.ts";

/** A plain-language reason the run can't go on (exit code 2). */
export class AcquireError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AcquireError";
  }
}

export interface AcquireOptions {
  allowPartial: boolean;
  /** Used for GitHub targets only. */
  token: string | null;
}

export interface CloneCommand {
  args: string[];
  env: Record<string, string>;
}

/**
 * Builds the GitHub mirror clone. The token travels in environment config,
 * never in the arguments or the URL (BUILD_PLAN §3.4).
 */
export function githubCloneCommand(
  owner: string,
  repo: string,
  token: string | null,
  dest: string,
): CloneCommand {
  const args = [
    "clone",
    "--mirror",
    "--quiet",
    `https://github.com/${owner}/${repo}.git`,
    dest,
  ];
  if (token === null) return { args, env: {} };
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return {
    args,
    env: {
      GIT_CONFIG_COUNT: "1",
      // Scoped to github.com so a redirect can't carry the token elsewhere.
      GIT_CONFIG_KEY_0: "http.https://github.com/.extraHeader",
      GIT_CONFIG_VALUE_0: `Authorization: Basic ${basic}`,
    },
  };
}

/** Explains a failed GitHub clone, or returns null if it isn't an access problem. */
export function describeGitHubCloneFailure(
  name: string,
  stderr: string,
  hadToken: boolean,
): string | null {
  if (
    !/not found|could not read Username|Authentication failed|error: 403/i.test(
      stderr,
    )
  ) {
    return null;
  }
  const hint = hadToken
    ? "The GitHub token outbounder found doesn't give access to it. Check that the token can read this repo."
    : "For a private repo, set GITHUB_TOKEN or GH_TOKEN, or sign in with `gh auth login`.";
  return `Couldn't find ${name} on GitHub, or you don't have access to it. ${hint}`;
}

async function headOf(git: Git, options: GitOptions): Promise<string | null> {
  return exit1AsNull(
    git.run(["rev-parse", "--verify", "-q", "HEAD^{commit}"], options),
  );
}

async function branchOf(git: Git, options: GitOptions): Promise<string | null> {
  return exit1AsNull(
    git.run(["symbolic-ref", "-q", "--short", "HEAD"], options),
  );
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

  const headSha = await headOf(git, options);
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

  const branch = await branchOf(git, options);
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

async function mirrorRemote(
  git: Git,
  name: string,
  command: CloneCommand,
  dest: string,
): Promise<SourceFacts> {
  await git.run(command.args, { env: command.env });
  const options = { cwd: dest };
  const headSha = await headOf(git, options);
  if (headSha === null) throw new AcquireError(`${name} has no commits yet.`);
  const branch = await branchOf(git, options);
  const originUrl = await git.run(
    ["config", "--get", "remote.origin.url"],
    options,
  );
  return { headSha, branch, originUrl, fullHistory: true };
}

/**
 * Deletes pull request merge refs from the mirror. GitHub creates them for
 * its own test merges; nobody pushed them, and the local fetch command we
 * suggest doesn't bring them in. Keeping them would give the same repo a
 * different commit count and fingerprint from GitHub than from a local copy.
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

/** Clones the target into a temporary mirror and reads its facts. */
export async function acquire(
  target: Target,
  runDir: RunDir,
  options: AcquireOptions,
): Promise<Repo> {
  const git = createGit(runDir);
  const gitDir = join(runDir.path, "repo.git");
  const source = await mirrorTarget(git, target, gitDir, options);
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

async function mirrorTarget(
  git: Git,
  target: Target,
  gitDir: string,
  options: AcquireOptions,
): Promise<SourceFacts> {
  switch (target.kind) {
    case "local":
      return mirrorLocal(git, target.path, gitDir, options.allowPartial);
    case "url":
      return mirrorRemote(
        git,
        target.url,
        { args: ["clone", "--mirror", "--quiet", target.url, gitDir], env: {} },
        gitDir,
      );
    case "github": {
      const name = `${target.owner}/${target.repo}`;
      const command = githubCloneCommand(
        target.owner,
        target.repo,
        options.token,
        gitDir,
      );
      try {
        return await mirrorRemote(git, name, command, gitDir);
      } catch (error) {
        if (!(error instanceof GitError)) throw error;
        const message = describeGitHubCloneFailure(
          name,
          error.message,
          options.token !== null,
        );
        if (message === null) throw error;
        throw new AcquireError(message);
      }
    }
  }
}
