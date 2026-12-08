import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { acquire } from "../../src/git/acquire.ts";
import { headSnapshot } from "../../src/git/snapshot.ts";
import { withRunDir } from "../../src/run/tempdir.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";

describe("headSnapshot", () => {
  it("checks out HEAD once, inside the run folder, and leaves the source alone", async () => {
    const fixture = await createFixtureRepo({
      commits: [
        { id: "a", message: "one", files: { "a.txt": "first\n" } },
        { id: "b", message: "two", files: { "a.txt": "second\n" } },
      ],
      branches: { main: "b", old: "a" },
      checkout: { branch: "main" },
    });
    try {
      const worktrees = () =>
        fixture.git.run(["worktree", "list"], { cwd: fixture.path });
      const before = await worktrees();
      await withRunDir(async (runDir) => {
        const repo = await acquire(
          { kind: "local", path: fixture.path },
          runDir,
          {
            allowPartial: false,
            token: null,
          },
        );
        const snapshot = headSnapshot(repo, join(runDir.path, "head"));
        const dir = await snapshot();
        expect(dir).toBe(join(runDir.path, "head"));
        expect(await snapshot()).toBe(dir);
        expect(await readFile(join(dir, "a.txt"), "utf8")).toBe("second\n");
      });
      expect(await worktrees()).toBe(before);
    } finally {
      await fixture.cleanup();
    }
  });
});
