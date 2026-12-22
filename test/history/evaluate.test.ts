import { describe, expect, it } from "vitest";
import type { CheckInput, FindingInput } from "../../src/core/report.ts";
import { HISTORY_CHECKS, historyBase } from "../../src/history/checks.ts";
import type { ContentScan } from "../../src/history/evaluate.ts";
import { finalizeHistory } from "../../src/history/evaluate.ts";

function coverage(status: CheckInput["status"]): CheckInput[] {
  return [HISTORY_CHECKS.fullHistory, HISTORY_CHECKS.pullRequestRefs].map(
    (meta) => ({ ...historyBase(meta), status, message: null, fix: null }),
  );
}

const FINDING: FindingInput = {
  check: "history.secrets",
  rule: "r",
  path: "p",
  line: 1,
  commit: "a".repeat(40),
  location: "head",
  preview: "…",
  sensitiveContent: false,
  host: null,
  redactedLine: null,
  fingerprint: "f",
};

function scan(overrides: Partial<ContentScan>): ContentScan {
  return {
    meta: HISTORY_CHECKS.secrets,
    findings: [],
    unavailable: null,
    problem: () => ({ message: "Found some.", fix: null }),
    note: null,
    ...overrides,
  };
}

const GITLEAKS_MISSING = { message: "gitleaks is missing.", fix: null };

describe("finalizeHistory", () => {
  it.each([
    ["an unresolved finding", "pass", { findings: [FINDING] }, "fail"],
    [
      "an unresolved finding with partial coverage",
      "couldnt_check",
      { findings: [FINDING] },
      "fail",
    ],
    [
      "a finding even when gitleaks is missing",
      "pass",
      { findings: [FINDING], unavailable: GITLEAKS_MISSING },
      "fail",
    ],
    ["nothing, with full coverage", "pass", {}, "pass"],
    ["nothing, with partial coverage", "couldnt_check", {}, "couldnt_check"],
    [
      "nothing, with gitleaks missing",
      "pass",
      { unavailable: GITLEAKS_MISSING },
      "couldnt_check",
    ],
  ] as const)(
    "%s (coverage %s) gives %s",
    (_name, coverageStatus, overrides, status) => {
      const checks = finalizeHistory(coverage(coverageStatus), [
        scan(overrides),
      ]);
      expect(checks.at(-1)?.status).toBe(status);
    },
  );

  it("names only the coverage checks that didn't pass", () => {
    const [fullHistory, pullRequestRefs] = coverage("pass");
    const gap = { ...pullRequestRefs!, status: "couldnt_check" } as const;
    const check = finalizeHistory([fullHistory!, gap], [scan({})]).at(-1);
    expect(check?.message).toContain("(see `history.pull-request-refs`)");
  });

  it("gives needs_person for checks whose findings go to a person", () => {
    const [check] = finalizeHistory(
      [],
      [scan({ meta: HISTORY_CHECKS.pii, findings: [FINDING] })],
    );
    expect(check?.status).toBe("needs_person");
  });
});
