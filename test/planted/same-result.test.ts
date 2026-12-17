import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect } from "vitest";
import type { FixtureRepo } from "../helpers/fixture-repo.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";
import { itWithGitleaks } from "../helpers/gitleaks.ts";
import { runCliProcess } from "./cli-process.ts";
import { plantedSpec } from "./repo.ts";

// SPEC §7 rule 1: same input, same result, whoever runs it, wherever.

interface Run {
  /** The working folder, relative to this suite's temp folder. */
  cwd: string;
  /** --out, relative to the working folder unless absolute. */
  out: (root: string) => string;
  env: Record<string, string>;
}

const BASELINE: Run = {
  cwd: "a",
  out: () => "review",
  env: { TZ: "UTC", LANG: "C" },
};

describe("same input, same result", () => {
  let root: string | undefined;
  let repo: FixtureRepo | undefined;
  let baseline: Promise<Buffer[]> | undefined;
  afterAll(async () => {
    await repo?.cleanup();
    if (root !== undefined) await rm(root, { recursive: true, force: true });
  });

  /** report.json and the checklist from one run on the planted repo. */
  async function outputs(run: Run): Promise<Buffer[]> {
    root ??= await mkdtemp(join(tmpdir(), "outbounder-same-"));
    repo ??= await createFixtureRepo(plantedSpec());
    const cwd = join(root, run.cwd);
    await mkdir(cwd, { recursive: true });
    const out = run.out(root);
    const result = await runCliProcess(
      ["check", repo.path, "--tier", "1", "--out", out],
      { cwd, env: run.env },
    );
    expect(result.code).toBe(1);
    return Promise.all(
      ["report.json", "tier1-checklist.md"].map((name) =>
        readFile(join(resolve(cwd, out), name)),
      ),
    );
  }

  itWithGitleaks.each<[string, Run]>([
    ["a second run", BASELINE],
    [
      "another working folder and --out folder",
      { ...BASELINE, cwd: "b/c", out: (r) => join(r, "elsewhere", "out") },
    ],
    [
      "another time zone and locale",
      {
        ...BASELINE,
        cwd: "d",
        env: { TZ: "Pacific/Kiritimati", LANG: "tr_TR.UTF-8" },
      },
    ],
  ])(
    "writes the same bytes after %s",
    async (_name, run) => {
      // One after the other: the second run may share the first one's folders.
      const first = await (baseline ??= outputs(BASELINE));
      expect(await outputs(run)).toEqual(first);
    },
    60_000,
  );
});
