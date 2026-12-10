import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  DecisionsError,
  loadDecisions,
  parseDecisions,
} from "../../src/decisions/load.ts";

const VALID = `version: 1
false_positives:
  - finding: "history.secrets:generic-api-key:test/a.ts:9f86d081884c:12"
    reason: Dummy value used in unit tests
    by: Jane Doe
    confirmed: true
  - rule: generic-api-key
    path: "test/fixtures/**"
    reason: All fixtures use fake keys
    by: Jane Doe
    confirmed: true
hosts:
  - host: BuildServer
    decision: internal
    reason: Old Jenkins box
    by: Jane Doe
    confirmed: true
overrides:
  - check: codejson.repository-url
    status: pass
    reason: Repo moves at outbound
    by: An agent
    confirmed: false
`;

function parse(text: string) {
  return parseDecisions(Buffer.from(text), "decisions.yaml");
}

const ENTRY = "    reason: r\n    by: b\n    confirmed: true\n";

describe("parseDecisions", () => {
  it("reads every kind of entry, with the file's hash", () => {
    const { decisions, hash } = parse(VALID);
    expect(hash).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(decisions.map((d) => [d.entry.kind, d.confirmed])).toEqual([
      ["false_positive", true],
      ["false_positive", true],
      ["host", true],
      ["override", false],
    ]);
    expect(decisions[1]?.entry).toMatchObject({
      finding: null,
      rule: "generic-api-key",
      path: "test/fixtures/**",
    });
    // Hosts are matched in lowercase, like the history scan reports them.
    expect(decisions[2]?.entry).toMatchObject({ host: "buildserver" });
  });

  it("accepts a file with only a version", () => {
    expect(parse("version: 1\n").decisions).toEqual([]);
  });

  it.each([
    ["an empty file", "", "Line 1: the file must start with version: 1."],
    ["a wrong version", "version: 2\n", "Line 1: version must be 1."],
    [
      "broken YAML",
      "version: 1\nhosts:\n  - host: a\n    decision: public\n  by: b\n",
      "Line 5: this isn't valid YAML",
    ],
    [
      "an unknown section",
      "version: 1\nnotes: []\n",
      "Line 1: the file has a section outbounder doesn't know: notes.",
    ],
    [
      "a missing field",
      "version: 1\nhosts:\n  - host: a\n    decision: public\n    reason: r\n    by: b\n",
      "Line 3: hosts, entry 1, confirmed is missing.",
    ],
    [
      "an empty reason",
      `version: 1\noverrides:\n  - check: c\n    status: pass\n    reason: "  "\n    by: b\n    confirmed: true\n`,
      "Line 5: overrides, entry 1, reason can't be empty.",
    ],
    [
      "a wrong host decision",
      `version: 1\nhosts:\n  - host: a\n    decision: maybe\n${ENTRY}`,
      'Line 4: hosts, entry 1, decision must be "internal" or "public".',
    ],
    [
      "a false positive with a rule but no path",
      `version: 1\nfalse_positives:\n  - rule: r\n${ENTRY}`,
      "Line 3: false_positives, entry 1 needs either a finding fingerprint, or both a rule and a path glob, but not both.",
    ],
    [
      "a false positive with a fingerprint and a rule",
      `version: 1\nfalse_positives:\n  - finding: f\n    rule: r\n    path: p\n${ENTRY}`,
      "Line 3: false_positives, entry 1 needs either",
    ],
    [
      "an unknown field",
      `version: 1\nhosts:\n  - host: a\n    decision: public\n    note: x\n${ENTRY}`,
      "Line 3: hosts, entry 1 has a field outbounder doesn't know: note.",
    ],
    [
      "two entries for one host",
      `version: 1\nhosts:\n  - host: a\n    decision: public\n${ENTRY}  - host: A\n    decision: internal\n${ENTRY}`,
      "Line 8: hosts, entry 2 repeats an earlier entry for a.",
    ],
  ])("rejects %s, naming the line", (_name, text, message) => {
    expect(() => parse(text)).toThrow(DecisionsError);
    expect(() => parse(text)).toThrow(`decisions.yaml is invalid. ${message}`);
  });
});

describe("loadDecisions", () => {
  const dirs: string[] = [];
  afterAll(async () => {
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  });

  it("treats a missing default file as no decisions, but not a named one", async () => {
    const dir = await mkdtemp(join(tmpdir(), "outbounder-decisions-"));
    dirs.push(dir);
    const path = join(dir, "decisions.yaml");
    await expect(loadDecisions(path, false)).resolves.toBeNull();
    await expect(loadDecisions(path, true)).rejects.toThrow(
      "doesn't exist. Check the path given with --decisions.",
    );
  });
});
