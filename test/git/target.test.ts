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

  it("takes an existing folder, as an absolute path", () => {
    expect(parseTarget(dir)).toEqual({ ok: true, path: dir });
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
    "https://GitHub.com/DSACMS/my-repo/",
  ])("refuses %s and gives the clone commands", (raw) => {
    const result = parseTarget(raw);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain(`${raw} isn't a folder on this computer.`);
    expect(result.message).toContain(
      "If you meant DSACMS/my-repo on GitHub, clone it",
    );
    expect(result.message).toContain(
      "\n  git clone https://github.com/DSACMS/my-repo.git\n  cd my-repo\n  git fetch origin '+refs/pull/*/head:refs/remotes/origin/pull/*'\n",
    );
  });

  it.each([
    "no-such-folder",
    "DSACMS/my-repo/extra",
    "DSACMS/..",
    "https://gitlab.com/DSACMS/my-repo",
  ])("refuses %s without clone commands", (raw) => {
    expect(parseTarget(raw)).toEqual({
      ok: false,
      message: `${raw} isn't a folder on this computer. outbounder checks a copy of the repo on your computer. Point outbounder at its folder.`,
    });
  });
});
