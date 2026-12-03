import { describe, expect, it } from "vitest";
import { acquire } from "../../src/git/acquire.ts";
import {
  listHeadFiles,
  normalizeGitHubOrigin,
  readHeadFile,
} from "../../src/git/repo.ts";
import { withRunDir } from "../../src/run/tempdir.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";

describe("normalizeGitHubOrigin", () => {
  it.each([
    "https://github.com/DSACMS/example.git",
    "https://github.com/DSACMS/example",
    "https://github.com/DSACMS/example/",
    "http://github.com/DSACMS/example",
    "https://GitHub.com/DSACMS/example",
    "https://someone:not-a-real-token@github.com/DSACMS/example.git",
    "git@github.com:DSACMS/example.git",
    "ssh://git@github.com/DSACMS/example.git",
  ])("normalizes %s", (url) => {
    expect(normalizeGitHubOrigin(url)).toBe("github.com/DSACMS/example");
  });

  it.each([
    "https://gitlab.com/DSACMS/example",
    "https://github.com.example.org/DSACMS/example",
    "https://github.com/DSACMS",
    "https://github.com/DSACMS/example/tree/main",
    "file:///srv/example.git",
    "/srv/example.git",
  ])("returns null for %s", (url) => {
    expect(normalizeGitHubOrigin(url)).toBeNull();
  });
});

describe("HEAD file access", () => {
  it("lists and reads files at HEAD, including names with non-ASCII characters", async () => {
    const repo = await createFixtureRepo({
      commits: [
        {
          id: "only",
          message: "files",
          files: {
            "README.md": "# Héllo\n",
            "docs/café ☕.md": "x\n",
            "src/a.txt": "a\n",
          },
        },
      ],
      branches: { main: "only" },
      checkout: { branch: "main" },
    });
    try {
      const seen = await withRunDir(async (runDir) => {
        const acquired = await acquire(
          { kind: "local", path: repo.path },
          runDir,
          {
            allowPartial: false,
            token: null,
          },
        );
        return {
          files: await listHeadFiles(acquired),
          readme: await readHeadFile(acquired, "README.md"),
        };
      });
      expect(seen.files).toEqual(["README.md", "docs/café ☕.md", "src/a.txt"]);
      expect(seen.readme.equals(Buffer.from("# Héllo\n"))).toBe(true);
    } finally {
      await repo.cleanup();
    }
  });
});
