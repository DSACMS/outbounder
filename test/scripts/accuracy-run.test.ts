import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { accuracyRun, parseList } from "../../scripts/accuracy-run.ts";
import type { FixtureRepo } from "../helpers/fixture-repo.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";
import { goodFixtureFiles, GOOD_GITHUB } from "../helpers/good-fixture.ts";

describe("parseList", () => {
  it("reads targets and commits, skipping blank lines and comments", () => {
    const text =
      "# past outbounds\n\n/repos/example@1a2b3c4\n/home/me/repo@v@abcdef1234567\n";
    expect(parseList(text)).toEqual([
      { target: "/repos/example", commit: "1a2b3c4" },
      { target: "/home/me/repo@v", commit: "abcdef1234567" },
    ]);
  });

  it.each([
    ["no commit", "/repos/example"],
    ["no target", "@1a2b3c4"],
    ["a branch name instead of a SHA", "/repos/example@main"],
  ])("rejects a line with %s", (_name, line) => {
    expect(() => parseList(`# list\n${line}\n`)).toThrow(/^Line 2 /);
  });
});

describe("accuracyRun", () => {
  let fixture: FixtureRepo;
  let outDir: string;
  beforeAll(async () => {
    const { "code.json": codeJson = "", ...withoutCodeJson } =
      goodFixtureFiles();
    fixture = await createFixtureRepo({
      commits: [
        { id: "old", message: "Start", files: withoutCodeJson },
        {
          id: "new",
          message: "Add code.json",
          files: { "code.json": codeJson },
        },
      ],
      branches: { main: "new" },
      checkout: { branch: "main" },
    });
    await fixture.git.run(
      ["remote", "add", "origin", "https://github.com/DSACMS/good-example.git"],
      { cwd: fixture.path },
    );
    outDir = await mkdtemp(join(tmpdir(), "outbounder-accuracy-"));
  });
  afterAll(async () => {
    await fixture.cleanup();
    await rm(outDir, { recursive: true, force: true });
  });

  it("checks each repo at its listed commit and writes a status per check", async () => {
    const log: string[] = [];
    const csv = await accuracyRun(
      [
        { target: fixture.path, commit: fixture.shas.old ?? "" },
        { target: fixture.path, commit: fixture.shas.new ?? "" },
        { target: fixture.path, commit: "0123456789abcdef" },
      ],
      outDir,
      (line) => log.push(line),
      { github: GOOD_GITHUB },
    );
    const [header = [], ...rows] = csv
      .trimEnd()
      .split("\n")
      .map((line) => line.split(","));
    const column = (id: string) => rows.map((row) => row[header.indexOf(id)]);
    expect(header.slice(0, 3)).toEqual(["repo", "commit", "result"]);
    expect(column("codejson.valid")).toEqual(["fail", "pass", ""]);
    // The mirror kept the source's GitHub origin.
    expect(column("codejson.repository-url")).toEqual([
      "couldnt_check",
      "pass",
      "",
    ]);
    expect(column("result")[2]).toBe("couldnt_run");
    expect(log[2]).toContain("has no commit 0123456789abcdef.");
    // The source repo still has the commit it had checked out.
    expect(
      await fixture.git.run(["rev-parse", "HEAD"], { cwd: fixture.path }),
    ).toBe(fixture.shas.new);
  }, 60_000);
});
