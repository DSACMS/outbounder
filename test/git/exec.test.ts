import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGit, exit1AsNull, GitError } from "../../src/git/exec.ts";
import { withRunDir } from "../../src/run/tempdir.ts";

describe("createGit", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("ignores the user's global config and inherited GIT_* variables", async () => {
    const home = await mkdtemp(join(tmpdir(), "outbounder-home-"));
    try {
      const userConfig = join(home, ".gitconfig");
      await writeFile(userConfig, "[core]\n\teditor = leaky-editor\n");
      vi.stubEnv("HOME", home);
      vi.stubEnv("GIT_CONFIG_GLOBAL", userConfig);
      vi.stubEnv("GIT_CONFIG_PARAMETERS", "'alias.leaky'='status'");

      await withRunDir(async (runDir) => {
        const git = createGit(runDir);
        const get = (key: string): Promise<string | null> =>
          exit1AsNull(git.run(["config", "--get", key], { cwd: runDir.path }));
        expect(await get("core.editor")).toBeNull();
        expect(await get("alias.leaky")).toBeNull();
        expect(await get("core.quotepath")).toBe("off");
        expect(await get("user.name")).toBe("outbounder");
      });
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });

  it("puts git's stderr and exit code in the error", async () => {
    await withRunDir(async (runDir) => {
      const failing = createGit(runDir).run(["rev-parse", "HEAD"], {
        cwd: runDir.path,
      });
      await expect(failing).rejects.toThrow(GitError);
      await expect(failing).rejects.toMatchObject({
        exitCode: 128,
        message: expect.stringMatching(
          /^git rev-parse failed \(exit 128\): fatal: not a git repository/,
        ) as string,
      });
    });
  });

  it("rejects a streamed git command when a record handler fails", async () => {
    await withRunDir(async (runDir) => {
      const records = createGit(runDir).records(["--version"], "\n", () => {
        throw new Error("Could not write a record");
      });
      await expect(records).rejects.toThrow("Could not write a record");
    });
  });
});
