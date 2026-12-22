import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect } from "vitest";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";
import { itWithGitleaks } from "../helpers/gitleaks.ts";
import { runCliProcess } from "./cli-process.ts";
import { plantedSpec, plantedValues } from "./repo.ts";

// SPEC §7 rule 3, as a canary: plant values, run the real CLI, and look for
// them everywhere it writes.

describe("never show secrets", () => {
  const cleanups: (() => Promise<void>)[] = [];
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
  });

  async function tempDir(prefix: string): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), prefix));
    cleanups.push(() => rm(dir, { recursive: true, force: true }));
    return dir;
  }

  itWithGitleaks(
    "keeps every planted secret and PII value out of the outputs, and cleans up its temp folders",
    async () => {
      const repo = await createFixtureRepo(plantedSpec());
      cleanups.push(repo.cleanup);
      const work = await tempDir("outbounder-canary-");
      // A temp folder of its own, so other tests' folders can't get mixed in.
      const temp = await tempDir("canary-tmp-");

      const result = await runCliProcess(
        ["check", repo.path, "--tier", "1", "--out", "review"],
        { cwd: work, env: { TMPDIR: temp } },
      );
      expect(result.code).toBe(1);

      const outDir = join(work, "review");
      const files = await readdir(outDir, {
        recursive: true,
        withFileTypes: true,
      });
      const outputs = [result.stdout, result.stderr];
      for (const file of files.filter((f) => f.isFile())) {
        outputs.push(await readFile(join(file.parentPath, file.name), "utf8"));
      }
      expect(outputs.length).toBeGreaterThanOrEqual(4);
      for (const value of plantedValues()) {
        // The rest after the 4-character preview catches a value whose
        // start was hidden and whose end was left showing.
        const tail = value.length >= 12 ? value.slice(4) : value;
        for (const output of outputs) expect(output).not.toContain(tail);
      }
      expect(
        (await readdir(temp)).filter((name) => name.startsWith("outbounder-")),
      ).toEqual([]);
    },
    30_000,
  );
});
