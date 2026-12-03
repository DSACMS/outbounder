import { describe, expect, it } from "vitest";
import { canonicalJson, fingerprintReport } from "../../src/core/canonical.ts";
import type {
  CheckInput,
  FindingInput,
  ReportInput,
} from "../../src/core/report.ts";
import { buildReport, reportSchema } from "../../src/core/report.ts";

const COMMIT_A = "a".repeat(40);
const COMMIT_B = "b".repeat(40);

function check(overrides: Partial<CheckInput> & { id: string }): CheckInput {
  return {
    section: "hygiene",
    title: overrides.id,
    level: "blocking",
    status: "pass",
    message: null,
    fix: null,
    legacy: null,
    override: null,
    ...overrides,
  };
}

function finding(
  overrides: Partial<FindingInput> & { check: string; path: string },
): FindingInput {
  const base = {
    rule: "test-rule",
    line: 1,
    commit: COMMIT_A,
    location: "head" as const,
    preview: null,
    sensitiveContent: false,
    host: null,
    dismissed: null,
    ...overrides,
  };
  return {
    ...base,
    fingerprint:
      overrides.fingerprint ??
      `${base.check}:${base.rule}:${base.path}:${base.commit.slice(0, 12)}:${base.line ?? 0}`,
  };
}

function sampleInput(): ReportInput {
  return {
    tool: { name: "outbounder", version: "0.0.0" },
    versions: {
      rules: "repo-scaffolder@123456789abc",
      gitleaks: "8.30.1",
      gitleaksPinned: true,
      codejsonCore: null,
      linguist: null,
      publicSuffixList: null,
      impoliteWords: null,
    },
    subject: {
      repo: "github.com/DSACMS/example",
      head: COMMIT_A,
      branch: "main",
      tier: 1,
    },
    coverage: {
      commits: 12,
      branches: 2,
      tags: 1,
      pullRequestRefs: 0,
      fullHistory: true,
    },
    platform: {
      available: true,
      reason: null,
      topics: ["zeta", "cms", "Alpha"],
      pullRequests: 3,
    },
    inputs: { decisions: null },
    checks: [
      check({ id: "codejson.valid", section: "metadata" }),
      check({
        id: "hygiene.readme-contains-core-team",
        status: "fail",
        message: "The Core Team section is inside a comment.",
        legacy: { verdict: "pass" },
      }),
      check({
        id: "history.secrets",
        section: "commit-history",
        status: "fail",
      }),
      check({
        id: "history.impolite",
        section: "commit-history",
        level: "warning",
        status: "needs_person",
      }),
      check({ id: "hygiene.license-file-exists" }),
    ],
    findings: [
      finding({ check: "history.secrets", path: "src/b.ts", line: 9 }),
      finding({ check: "history.impolite", path: "README.md" }),
      finding({ check: "history.secrets", path: "src/a.ts", line: 12 }),
      finding({
        check: "history.secrets",
        path: "src/a.ts",
        line: 3,
        commit: COMMIT_B,
      }),
      finding({
        check: "history.secrets",
        path: "src/a.ts",
        line: null,
        rule: "z-rule",
      }),
    ],
    hosts: {
      flagged: [
        {
          host: "db01.prod.internal",
          occurrences: 2,
          reason: "non-public ending",
        },
        { host: "buildserver", occurrences: 1, reason: "single-word hostname" },
      ],
      skim: [
        { host: "jenkins.io", occurrences: 1 },
        { host: "data.cms.gov", occurrences: 4 },
      ],
      ignored: 7,
    },
    remediation: null,
    decisions: {
      applied: [
        {
          kind: "override",
          check: "codejson.valid",
          status: "pass",
          reason: "r",
          by: "A Person",
        },
        {
          kind: "host",
          host: "buildserver",
          decision: "internal",
          reason: "r",
          by: "A Person",
        },
      ],
      suggested: [],
      stale: [],
    },
    notCovered: ["sign-off", "benefits", "flipping-the-switch", "benefits"],
  };
}

/** Reverses every list in the input, to prove the output doesn't care. */
function reversedInput(): ReportInput {
  const input = sampleInput();
  return {
    ...input,
    checks: [...input.checks].reverse(),
    findings: [...input.findings].reverse(),
    platform: {
      ...input.platform,
      topics: [...(input.platform.topics ?? [])].reverse(),
    },
    hosts: input.hosts && {
      ...input.hosts,
      flagged: [...input.hosts.flagged].reverse(),
      skim: [...input.hosts.skim].reverse(),
    },
    decisions: {
      ...input.decisions,
      applied: [...input.decisions.applied].reverse(),
    },
    notCovered: [...input.notCovered].reverse(),
  };
}

describe("buildReport", () => {
  it("sorts checks by section order, then ID", () => {
    const report = buildReport(sampleInput());
    expect(report.checks.map((c) => c.id)).toEqual([
      "history.impolite",
      "history.secrets",
      "hygiene.license-file-exists",
      "hygiene.readme-contains-core-team",
      "codejson.valid",
    ]);
  });

  it("sorts findings by check, path, line, commit, rule and assigns IDs", () => {
    const report = buildReport(sampleInput());
    expect(report.findings.map((f) => [f.id, f.check, f.path, f.line])).toEqual(
      [
        ["F0001", "history.impolite", "README.md", 1],
        ["F0002", "history.secrets", "src/a.ts", null],
        ["F0003", "history.secrets", "src/a.ts", 3],
        ["F0004", "history.secrets", "src/a.ts", 12],
        ["F0005", "history.secrets", "src/b.ts", 9],
      ],
    );
  });

  it("links each check to its finding IDs", () => {
    const report = buildReport(sampleInput());
    const byId = new Map(report.checks.map((c) => [c.id, c.findings]));
    expect(byId.get("history.impolite")).toEqual(["F0001"]);
    expect(byId.get("history.secrets")).toEqual([
      "F0002",
      "F0003",
      "F0004",
      "F0005",
    ]);
    expect(byId.get("codejson.valid")).toEqual([]);
  });

  it("sorts topics, hosts and decisions, and orders notCovered by the checklist", () => {
    const report = buildReport(sampleInput());
    expect(report.platform.topics).toEqual(["Alpha", "cms", "zeta"]);
    expect(report.hosts?.flagged.map((h) => h.host)).toEqual([
      "buildserver",
      "db01.prod.internal",
    ]);
    expect(report.hosts?.skim.map((h) => h.host)).toEqual([
      "data.cms.gov",
      "jenkins.io",
    ]);
    expect(report.decisions.applied.map((d) => d.kind)).toEqual([
      "host",
      "override",
    ]);
    expect(report.notCovered).toEqual([
      "benefits",
      "sign-off",
      "flipping-the-switch",
    ]);
  });

  it("adds the summary", () => {
    expect(buildReport(sampleInput()).summary).toEqual({
      result: "blocked",
      blocking: 2,
      pass: 2,
      fail: 2,
      needsPerson: 1,
      couldntCheck: 0,
    });
  });

  it("gives identical output whatever order the input lists are in", () => {
    expect(canonicalJson(buildReport(reversedInput()))).toBe(
      canonicalJson(buildReport(sampleInput())),
    );
  });

  it("adds a fingerprint that matches fingerprintReport", () => {
    const report = buildReport(sampleInput());
    expect(report.schema).toBe("outbounder-report/v1");
    expect(report.fingerprint).toBe(fingerprintReport(report));
  });

  it("produces a report that passes the schema", () => {
    expect(() => reportSchema.parse(buildReport(sampleInput()))).not.toThrow();
  });

  it("changes the fingerprint when a status changes", () => {
    const input = sampleInput();
    const changed: ReportInput = {
      ...input,
      checks: input.checks.map((c) =>
        c.id === "history.impolite" ? { ...c, status: "pass" } : c,
      ),
    };
    expect(buildReport(changed).fingerprint).not.toBe(
      buildReport(input).fingerprint,
    );
  });

  it("rejects a check that appears twice", () => {
    const input = sampleInput();
    const duplicate: ReportInput = {
      ...input,
      checks: [...input.checks, check({ id: "codejson.valid" })],
    };
    expect(() => buildReport(duplicate)).toThrow(
      /codejson\.valid appears twice/,
    );
  });

  it("rejects a finding whose check isn't in the report", () => {
    const input = sampleInput();
    const orphan: ReportInput = {
      ...input,
      findings: [finding({ check: "history.pii", path: "x.txt" })],
    };
    expect(() => buildReport(orphan)).toThrow(/history\.pii/);
  });

  it("rejects values that break the contract", () => {
    const input = sampleInput();
    const badHead: ReportInput = {
      ...input,
      subject: { ...input.subject, head: "not-a-sha" },
    };
    expect(() => buildReport(badHead)).toThrow();
  });

  it("rejects unknown keys", () => {
    const input = sampleInput();
    const extra = {
      ...input,
      coverage: { ...input.coverage, extra: 1 },
    } as ReportInput;
    expect(() => buildReport(extra)).toThrow();
  });
});
