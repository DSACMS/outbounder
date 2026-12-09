import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acquire } from "../../src/git/acquire.ts";
import { evaluateHistory } from "../../src/history/evaluate.ts";
import { toolRuleRegExp } from "../../src/history/gitleaks-config.ts";
import {
  impoliteRule,
  parseImpoliteWords,
  readImpoliteWords,
} from "../../src/history/impolite.ts";
import { withRunDir } from "../../src/run/tempdir.ts";
import { findGitleaks } from "../../src/tools/gitleaks.ts";
import type { FixtureRepo } from "../helpers/fixture-repo.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";
import { itWithGitleaks } from "../helpers/gitleaks.ts";

const { words } = readImpoliteWords();
// Any word from the list will do, so no rude word is written out here.
const WORD = words[0] ?? "";

describe("the rude-word list", () => {
  it("has a version, a reasonable size, and none of the innocent words", () => {
    expect(readImpoliteWords().version).toBe("1");
    expect(words.length).toBeGreaterThanOrEqual(30);
    for (const innocent of [
      "kill",
      "execute",
      "dummy",
      "master",
      "hack",
      "abort",
    ]) {
      expect(words).not.toContain(innocent);
    }
  });

  it.each([
    ["no version header", "a\nb\n", /must start with/],
    [
      "an entry that isn't one word",
      "# version: 1\nok\ntwo words\n",
      /on line 3/,
    ],
    ["a regex character", "# version: 1\na|b\n", /on line 2/],
  ])("rejects a list with %s", (_name, text, error) => {
    expect(() => parseImpoliteWords(text)).toThrow(error);
  });
});

describe("matching", () => {
  const matches = (text: string) =>
    [...text.matchAll(toolRuleRegExp(impoliteRule(words)))].map((m) => m[1]);

  it("matches whole words only, in any case", () => {
    // "ass" is on the list, so these words would match without word boundaries.
    expect(words).toContain("ass");
    expect(matches("class assert passed")).toEqual([]);
    expect(matches(`a ${WORD.toUpperCase()}, really`)).toEqual([
      WORD.toUpperCase(),
    ]);
  });
});

describe("history.impolite", () => {
  let fixture: FixtureRepo;
  beforeAll(async () => {
    fixture = await createFixtureRepo({
      commits: [
        {
          message: "start",
          files: { "notes.md": `This class is fine.\nWell, ${WORD} this.\n` },
        },
        {
          id: "main",
          message: `Fix the build\n\nThe ${WORD.toUpperCase()} test was flaky.`,
          files: { "a.txt": "x\n" },
        },
      ],
      branches: { main: "main" },
      checkout: { branch: "main" },
    });
  });
  afterAll(() => fixture.cleanup());

  function scan(env: NodeJS.ProcessEnv = process.env) {
    return withRunDir(async (runDir) =>
      evaluateHistory({
        repo: await acquire({ kind: "local", path: fixture.path }, runDir, {
          allowPartial: false,
          token: null,
        }),
        runDir,
        mode: "local",
        platform: {
          available: true,
          reason: null,
          topics: [],
          pullRequests: 0,
        },
        gitleaks: await findGitleaks(runDir, env),
      }),
    );
  }

  const where = (f: {
    path: string;
    line: number | null;
    preview: string | null;
  }) => `${f.path}:${f.line ?? 0} ${f.preview ?? ""}`;

  it("finds a rude word in a commit message, even without gitleaks", async () => {
    const {
      checks,
      findings: all,
      impoliteWords,
    } = await scan({
      OUTBOUNDER_GITLEAKS: "/nonexistent/gitleaks",
    });
    const findings = all.filter((f) => f.check === "history.impolite");
    expect(findings.map(where)).toEqual([`:3 ${WORD.toUpperCase()}`]);
    expect(findings[0]?.commit).toBe(fixture.shas.main);
    expect(checks.find((c) => c.id === "history.impolite")?.status).toBe(
      "needs_person",
    );
    expect(impoliteWords).toBe("1");
  });

  itWithGitleaks("finds rude words in files too", async () => {
    const { findings } = await scan();
    expect(
      findings
        .filter((f) => f.check === "history.impolite")
        .map(where)
        .sort(),
    ).toEqual([`:3 ${WORD.toUpperCase()}`, `notes.md:2 ${WORD}`]);
  });
});
