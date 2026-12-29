import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect } from "vitest";
import type { Report } from "../../src/core/types.ts";
import { fakeGitHubToken, fakeNpi, fakeSsn } from "../helpers/fake-data.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";
import { goodFixtureFiles, validCodeJson } from "../helpers/good-fixture.ts";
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

  itWithGitleaks.each(["metadata", "message", "pr-message"] as const)(
    "blocks sensitive %s without echoing values in any output",
    async (where) => {
      const token = fakeGitHubToken(where);
      const npi = fakeNpi(where);
      const ssn = fakeSsn(where);
      const metadata = where === "metadata";
      const pr = where === "pr-message";
      const files = goodFixtureFiles();
      if (metadata) {
        files["code.json"] = JSON.stringify({
          ...validCodeJson(),
          repositoryURL: `https://test:${token}@github.com/DSACMS/other?ref=private-query`,
          languages: ["TypeScript", "private-language"],
        });
      }
      const repo = await createFixtureRepo({
        commits: [
          {
            id: "main",
            files,
            message:
              where === "message"
                ? `Summary\n\nToken ${token}`
                : "Initial files",
          },
          ...(pr
            ? [{ id: "pr", files: {}, message: `SSN ${ssn}\n\nNPI ${npi}` }]
            : []),
        ],
        branches: { main: "main" },
        pullRequests: { 1: pr ? "pr" : "main" },
        checkout: { branch: "main" },
      });
      cleanups.push(repo.cleanup);
      await repo.git.run(
        ["remote", "add", "origin", "https://github.com/DSACMS/good-example"],
        { cwd: repo.path },
      );
      const cwd = await tempDir("outbounder-canary-");
      const result = await runCliProcess(
        ["check", repo.path, "--tier", "1", "--out", "review"],
        { cwd, env: {} },
      );
      const json = await readFile(join(cwd, "review/report.json"), "utf8");
      const checklist = await readFile(
        join(cwd, "review/tier1-checklist.md"),
        "utf8",
      );
      for (const output of [json, checklist, result.stdout, result.stderr]) {
        for (const value of [
          token.slice(4),
          npi,
          ssn,
          "private-query",
          "private-language",
        ]) {
          expect(output.includes(value)).toBe(false);
        }
      }
      const report = JSON.parse(json) as Report;
      expect(result.code).toBe(1);
      expect(report.summary.result).toBe("blocked");
      const status = (id: string) =>
        report.checks.find((c) => c.id === id)?.status;
      if (pr) {
        expect(status("history.pii")).toBe("needs_person");
        for (const [rule, line] of [
          ["ssn", 1],
          ["npi", 3],
        ]) {
          expect(report.findings).toContainEqual(
            expect.objectContaining({
              check: "history.pii",
              rule: `outbounder-pii-${rule}`,
              path: "",
              commit: repo.shas.pr,
              line,
              location: "pr_ref_only",
              sensitiveContent: true,
              redactedLine: null,
            }),
          );
        }
      } else {
        expect(status("history.secrets")).toBe("fail");
        expect(report.findings).toContainEqual(
          expect.objectContaining({
            check: "history.secrets",
            rule: "github-pat",
            path: metadata ? "code.json" : "",
            commit: repo.shas.main,
            line: metadata ? 1 : 3,
            location: metadata ? "head" : "history_only",
            redactedLine: null,
          }),
        );
        if (metadata) expect(status("codejson.repository-url")).toBe("fail");
      }
    },
    30_000,
  );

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
