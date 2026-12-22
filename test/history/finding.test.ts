import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { canonicalJson } from "../../src/core/canonical.ts";
import { acquire } from "../../src/git/acquire.ts";
import type { FindingSource } from "../../src/history/finding.ts";
import {
  makeFinding,
  redactLine,
  secretPreview,
} from "../../src/history/finding.ts";
import { buildHistoryIndex } from "../../src/history/index.ts";
import { withRunDir } from "../../src/run/tempdir.ts";
import type { FixtureRepo } from "../helpers/fixture-repo.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";

const VALUE = ["plain", "value", "to", "find"].join("-");

describe("makeFinding", () => {
  let fixture: FixtureRepo;
  beforeAll(async () => {
    fixture = await createFixtureRepo({
      commits: [
        {
          id: "kept",
          message: "add",
          files: { "kept.txt": `${VALUE}\n`, "edited.txt": `${VALUE}\n` },
        },
        { id: "main", message: "edit", files: { "edited.txt": "gone\n" } },
        { id: "pr", message: "pr", files: { "pr.txt": `${VALUE}\n` } },
      ],
      branches: { main: "main" },
      pullRequests: { 3: "pr" },
      checkout: { branch: "main" },
    });
  });
  afterAll(() => fixture.cleanup());

  async function locations(
    sources: Omit<FindingSource, "check" | "rule" | "line">[],
  ): Promise<string[]> {
    return withRunDir(async (runDir) => {
      const repo = await acquire(fixture.path, runDir, {
        allowPartial: false,
      });
      const index = await buildHistoryIndex(repo);
      const findings = await Promise.all(
        sources.map((s) =>
          makeFinding(index, {
            check: "history.pii",
            rule: "r",
            line: 1,
            ...s,
          }),
        ),
      );
      return findings.map((f) => f.location);
    });
  }

  it("places each finding at HEAD, in the history only, or only in a PR ref", async () => {
    const commit = (id: string) => fixture.shas[id] ?? "";
    expect(
      await locations([
        { path: "kept.txt", commit: commit("kept"), value: VALUE },
        { path: "edited.txt", commit: commit("kept"), value: VALUE },
        { path: "pr.txt", commit: commit("pr"), value: VALUE },
        { path: "kept.txt", commit: commit("kept"), value: null },
        { path: "", commit: commit("main"), value: VALUE },
      ]),
    ).toEqual(["head", "history_only", "pr_ref_only", "head", "history_only"]);
  });

  it("never keeps the raw value, and marks PII as sensitive", async () => {
    const secret = ["sEcReT", "vAlUe", "lOnG", "eNoUgH"].join("");
    const index = {
      mainCommits: new Set(["a".repeat(40)]),
      headPaths: new Set<string>(),
      headContains: () => Promise.resolve(false),
    };
    const base = { rule: "r", path: "p", line: 4, commit: "a".repeat(40) };
    const secretFinding = await makeFinding(index, {
      ...base,
      check: "history.secrets",
      value: secret,
    });
    const pii = await makeFinding(index, {
      ...base,
      check: "history.pii",
      value: secret,
    });
    expect(secretFinding).toMatchObject({
      preview: "sEcR…",
      sensitiveContent: false,
      fingerprint: `history.secrets:r:p:${"a".repeat(12)}:4`,
    });
    expect(pii).toMatchObject({ preview: null, sensitiveContent: true });
    for (const finding of [secretFinding, pii]) {
      expect(canonicalJson(finding)).not.toContain(secret);
    }
  });
});

describe("secretPreview", () => {
  it.each([
    [15, "…"],
    [16, "abcd…"],
    [40, "abcd…"],
  ])("a %i-character secret shows %j", (length, preview) => {
    const secret = "abcdefghij".repeat(4).slice(0, length);
    expect(secretPreview(secret)).toBe(preview);
  });
});

describe("redactLine", () => {
  const long = "x".repeat(200);
  it.each<[string, string, string, string[], string | null]>([
    ["one value", 'token = "VALUE1"', "VALUE1", [], 'token = "[redacted]"'],
    ["every copy", "VALUE1 VALUE1", "VALUE1", [], "[redacted] [redacted]"],
    [
      "other values on the line",
      "a=VALUE1 b=OTHER",
      "VALUE1",
      ["OTHER"],
      "a=[redacted] b=[redacted]",
    ],
    ["a value inside another", "k=ABCDEF", "CD", ["ABCDEF"], "k=[redacted]"],
    ["overlapping values", "k=ABCDEF;", "ABCD", ["CDEF"], "k=[redacted];"],
    ["a value not on the line", "nothing here", "VALUE1", [], null],
    ["an empty value", "anything", "", [], null],
    [
      "a long line, cut around the first value",
      `${long}VALUE1${long}`,
      "VALUE1",
      [],
      `…${"x".repeat(120)}[redacted]${"x".repeat(120)}…`,
    ],
  ])("%s", (_, line, secret, values, expected) => {
    expect(redactLine(line, secret, values)).toBe(expected);
  });
});
