import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseTarget } from "../../src/git/target.ts";

describe("parseTarget", () => {
  let dir = "";
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "outbounder-target-"));
    await writeFile(join(dir, "file.txt"), "");
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("treats an existing folder as a local repo, with an absolute path", () => {
    expect(parseTarget(dir)).toEqual({
      ok: true,
      target: { kind: "local", path: dir },
    });
  });

  it("refuses an existing file", () => {
    const file = join(dir, "file.txt");
    expect(parseTarget(file)).toEqual({
      ok: false,
      message: `${file} is a file. Point outbounder at the repo's folder.`,
    });
  });

  it.each([
    "DSACMS/my-repo",
    "https://github.com/DSACMS/my-repo",
    "https://github.com/DSACMS/my-repo.git",
    "https://github.com/DSACMS/my-repo/",
    "https://GitHub.com/DSACMS/my-repo.git",
  ])("reads %s as a GitHub repo", (raw) => {
    expect(parseTarget(raw)).toEqual({
      ok: true,
      target: { kind: "github", owner: "DSACMS", repo: "my-repo" },
    });
  });

  it.each([
    "no-such-folder",
    "DSACMS/my-repo/extra",
    "DSACMS/..",
    "http://github.com/DSACMS/my-repo",
    "https://gitlab.com/DSACMS/my-repo",
    "git@github.com:DSACMS/my-repo.git",
  ])("refuses %s", (raw) => {
    expect(parseTarget(raw)).toEqual({
      ok: false,
      message: `${raw} isn't a folder on this computer or a GitHub repo. Use a local path, ORG/REPO, or https://github.com/ORG/REPO.`,
    });
  });
});
