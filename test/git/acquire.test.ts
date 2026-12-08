import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AcquireOptions } from "../../src/git/acquire.ts";
import {
  acquire,
  AcquireError,
  describeGitHubCloneFailure,
  githubCloneCommand,
} from "../../src/git/acquire.ts";
import { createGit } from "../../src/git/exec.ts";
import type { Repo, RepoFacts } from "../../src/git/repo.ts";
import { listHeadFiles, readHeadFile } from "../../src/git/repo.ts";
import type { Target } from "../../src/git/target.ts";
import { withRunDir } from "../../src/run/tempdir.ts";
import type { FixtureRepo, FixtureSpec } from "../helpers/fixture-repo.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";

const LOCAL: AcquireOptions = { allowPartial: false, token: null };

// Two branches, a commit only a tag reaches, and one only a PR ref reaches.
const SPEC: FixtureSpec = {
  commits: [
    { id: "root", message: "first", files: { "README.md": "# Example\n" } },
    { id: "main", message: "second", files: { "src/a.txt": "a\n" } },
    {
      id: "side",
      parent: "root",
      message: "side work",
      files: { "side.txt": "s\n" },
    },
    {
      id: "release",
      parent: "root",
      message: "release only",
      files: { "rel.txt": "r\n" },
    },
    {
      id: "pr",
      parent: "main",
      message: "pr only",
      files: { "pr.txt": "p\n" },
    },
  ],
  branches: { main: "main", side: "side" },
  tags: { "v1.0": "release" },
  pullRequests: { 7: "pr" },
  checkout: { branch: "side" },
};

function local(path: string): Target {
  return { kind: "local", path };
}

/** Acquires the target and runs `use` on the mirror before it's removed. */
function withRepo<T>(
  target: Target,
  options: AcquireOptions,
  use: (repo: Repo) => Promise<T>,
): Promise<T> {
  return withRunDir(async (runDir) =>
    use(await acquire(target, runDir, options)),
  );
}

function factsOf(target: Target, options = LOCAL): Promise<RepoFacts> {
  return withRepo(target, options, (repo) => Promise.resolve(repo.facts));
}

describe("acquire", () => {
  let fixture: FixtureRepo;
  beforeAll(async () => {
    fixture = await createFixtureRepo(SPEC);
  });
  afterAll(() => fixture.cleanup());

  it("mirrors every branch, tag and PR ref, with the source's checked-out branch as head", async () => {
    expect(await factsOf(local(fixture.path))).toEqual({
      headSha: fixture.shas.side,
      branch: "side",
      origin: null,
      commitCount: 5,
      branches: 2,
      tags: 1,
      pullRequestRefs: 1,
    });
  });

  it("ignores uncommitted changes and leaves the source repo untouched", async () => {
    const inRepo = { cwd: fixture.path };
    await writeFile(
      join(fixture.path, "README.md"),
      "# Edited, not committed\n",
    );
    await writeFile(join(fixture.path, "untracked.txt"), "new\n");
    const snapshot = async (): Promise<string[]> => [
      await fixture.git.run(
        ["for-each-ref", "--format=%(objectname) %(refname)"],
        inRepo,
      ),
      await readFile(join(fixture.path, ".git", "config"), "utf8"),
      await fixture.git.run(["status", "--porcelain"], inRepo),
    ];
    const before = await snapshot();

    const seen = await withRepo(local(fixture.path), LOCAL, async (repo) => ({
      files: await listHeadFiles(repo),
      readme: (await readHeadFile(repo, "README.md")).toString("utf8"),
    }));

    expect(seen).toEqual({
      files: ["README.md", "side.txt"],
      readme: "# Example\n",
    });
    expect(await snapshot()).toEqual(before);
  });

  it.each(["shallow", "partial"] as const)(
    "stops on a %s clone unless partial history is allowed",
    async (kind) => {
      const clone = await fixture.cloneAs(kind);
      await expect(factsOf(local(clone))).rejects.toThrow(
        new RegExp(`is a ${kind} clone`),
      );
      const repo = await withRepo(
        local(clone),
        { ...LOCAL, allowPartial: true },
        (r) => Promise.resolve(r),
      );
      expect(repo.fullHistory).toBe(false);
    },
  );

  it("reads the source's GitHub origin", async () => {
    const repo = await createFixtureRepo(SPEC);
    try {
      await repo.git.run(
        ["remote", "add", "origin", "git@github.com:DSACMS/Example.git"],
        { cwd: repo.path },
      );
      expect((await factsOf(local(repo.path))).origin).toBe(
        "github.com/DSACMS/Example",
      );
    } finally {
      await repo.cleanup();
    }
  });

  it("clones a URL target the way it clones GitHub, with the mirror's HEAD as head", async () => {
    const url = pathToFileURL(fixture.path).href;
    const repo = await withRepo({ kind: "url", url }, LOCAL, (r) =>
      Promise.resolve(r),
    );
    expect(repo.fullHistory).toBe(true);
    expect(repo.facts).toMatchObject({
      headSha: fixture.shas.side,
      branch: "side",
      tags: 1,
    });
  });

  it("drops pull request merge refs, which GitHub creates itself", async () => {
    const repo = await createFixtureRepo({
      ...SPEC,
      commits: [
        ...SPEC.commits,
        { id: "merge", parent: "pr", message: "test merge", files: {} },
      ],
    });
    try {
      for (const ref of ["refs/pull/7/merge", "refs/remotes/o/pull/7/merge"]) {
        await repo.git.run(["update-ref", ref, repo.shas.merge ?? ""], {
          cwd: repo.path,
        });
      }
      const url = pathToFileURL(repo.path).href;
      expect(await factsOf({ kind: "url", url })).toMatchObject({
        commitCount: 5,
        pullRequestRefs: 1,
      });
    } finally {
      await repo.cleanup();
    }
  });

  it("refuses a folder inside a repo that isn't the repo's top folder", async () => {
    const inner = join(fixture.path, "inner");
    await mkdir(inner, { recursive: true });
    await expect(factsOf(local(inner))).rejects.toThrow(
      new AcquireError(
        `${inner} isn't a git repo. Point outbounder at the repo's top folder.`,
      ),
    );
  });

  it("refuses a repo with no commits", async () => {
    await withRunDir(async (runDir) => {
      const empty = join(runDir.path, "empty");
      await createGit(runDir).run(["init", "--quiet", empty]);
      await expect(factsOf(local(empty))).rejects.toThrow(
        `${empty} has no commits yet.`,
      );
    });
  });

  it("refuses a checked-out commit that no branch or tag contains", async () => {
    const repo = await createFixtureRepo({
      commits: [
        { id: "a", message: "a", files: { "a.txt": "a\n" } },
        { id: "b", message: "b", files: { "b.txt": "b\n" } },
      ],
      branches: { main: "a" },
      checkout: { detached: "b" },
    });
    try {
      await expect(factsOf(local(repo.path))).rejects.toThrow(
        /isn't on any branch or tag/,
      );
    } finally {
      await repo.cleanup();
    }
  });

  it.skipIf(process.env.OUTBOUNDER_NETWORK_TESTS !== "1")(
    "clones octocat/Hello-World from GitHub and finds PR refs",
    async () => {
      const facts = await factsOf({
        kind: "github",
        owner: "octocat",
        repo: "Hello-World",
      });
      expect(facts.origin).toBe("github.com/octocat/Hello-World");
      expect(facts.pullRequestRefs).toBeGreaterThan(0);
    },
    120_000,
  );
});

describe("githubCloneCommand", () => {
  const token = ["fake", "token", "value"].join("-");

  it("passes the token only through environment config", () => {
    const command = githubCloneCommand(
      "DSACMS",
      "example",
      token,
      "/tmp/x/repo.git",
    );
    const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
    const args = command.args.join(" ");
    expect(command.args).toEqual([
      "clone",
      "--mirror",
      "--quiet",
      "https://github.com/DSACMS/example.git",
      "/tmp/x/repo.git",
    ]);
    expect(args).not.toContain(token);
    expect(args).not.toContain(basic);
    expect(command.env).toEqual({
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.https://github.com/.extraHeader",
      GIT_CONFIG_VALUE_0: `Authorization: Basic ${basic}`,
    });
  });

  it("adds no config without a token", () => {
    expect(githubCloneCommand("DSACMS", "example", null, "/d").env).toEqual({});
  });
});

describe("describeGitHubCloneFailure", () => {
  it.each([
    ["remote: Repository not found.", true, "doesn't give access"],
    [
      "fatal: could not read Username for 'https://github.com': terminal prompts disabled",
      false,
      "set GITHUB_TOKEN",
    ],
    [
      "fatal: Authentication failed for 'https://github.com/DSACMS/x.git/'",
      true,
      "doesn't give access",
    ],
  ])("explains %j as an access problem", (stderr, hadToken, hint) => {
    const message = describeGitHubCloneFailure("DSACMS/x", stderr, hadToken);
    expect(message).toMatch(
      /^Couldn't find DSACMS\/x on GitHub, or you don't have access to it\./,
    );
    expect(message).toContain(hint);
  });

  it("leaves other failures alone", () => {
    expect(
      describeGitHubCloneFailure(
        "DSACMS/x",
        "fatal: unable to access: Could not resolve host",
        false,
      ),
    ).toBeNull();
  });
});
