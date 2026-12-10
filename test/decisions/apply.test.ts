import { describe, expect, it } from "vitest";
import type { CheckInput, FindingInput } from "../../src/core/report.ts";
import type { DecisionEntry, Hosts } from "../../src/core/types.ts";
import type { ApplyInput } from "../../src/decisions/apply.ts";
import { applyDecisions } from "../../src/decisions/apply.ts";
import type { HistoryCheckMeta } from "../../src/history/checks.ts";
import { HISTORY_CHECKS, historyBase } from "../../src/history/checks.ts";
import type { ContentScan } from "../../src/history/evaluate.ts";

const COMMIT = "a".repeat(40);

function finding(
  check: string,
  path: string,
  extra: Partial<FindingInput> = {},
): FindingInput {
  const rule = extra.rule ?? "generic-api-key";
  return {
    check,
    rule,
    path,
    line: 1,
    commit: COMMIT,
    location: "head",
    preview: null,
    sensitiveContent: false,
    host: null,
    fingerprint: `${check}:${rule}:${path}:${COMMIT.slice(0, 12)}:1`,
    dismissed: null,
    ...extra,
  };
}

function scan(meta: HistoryCheckMeta, findings: FindingInput[]): ContentScan {
  return {
    meta,
    findings,
    unavailable: null,
    problem: () => ({ message: "Found some.", fix: null }),
    note: null,
  };
}

function coverage(status: CheckInput["status"]): CheckInput[] {
  return [HISTORY_CHECKS.fullHistory, HISTORY_CHECKS.pullRequestRefs].map(
    (meta) => ({ ...historyBase(meta), status, message: null, fix: null }),
  );
}

const HYGIENE: CheckInput = {
  id: "hygiene.readme-file-exists",
  section: "hygiene",
  title: "README.md exists",
  level: "blocking",
  status: "fail",
  message: "README.md is missing.",
  fix: null,
  legacy: null,
  override: null,
};

const SECRET_IN_FIXTURE = finding("history.secrets", "test/fixtures/a.ts");
const SECRET_IN_SRC = finding("history.secrets", "src/config.ts");
const HOST_FINDING = finding("history.internal-hosts", "deploy.sh", {
  rule: "outbounder-host",
  host: "buildserver",
});

function input(
  decisions: (DecisionEntry & { confirmed?: boolean })[],
  overrides: Partial<ApplyInput> = {},
): ApplyInput {
  return {
    checks: [HYGIENE],
    coverage: coverage("pass"),
    scans: [
      scan(HISTORY_CHECKS.secrets, [SECRET_IN_FIXTURE, SECRET_IN_SRC]),
      scan(HISTORY_CHECKS.internalHosts, [HOST_FINDING]),
    ],
    hosts: null,
    decisions: decisions.map(({ confirmed = true, ...entry }) => ({
      entry,
      confirmed,
    })),
    ...overrides,
  };
}

const shared = { reason: "Checked by hand", by: "Jane Doe" };
const fpByFingerprint = (fingerprint: string): DecisionEntry => ({
  kind: "false_positive",
  finding: fingerprint,
  rule: null,
  path: null,
  ...shared,
});
const fpByRule = (rule: string, path: string): DecisionEntry => ({
  kind: "false_positive",
  finding: null,
  rule,
  path,
  ...shared,
});
const host = (
  name: string,
  decision: "internal" | "public",
): DecisionEntry => ({
  kind: "host",
  host: name,
  decision,
  ...shared,
});
const override = (check: string, status: "pass" | "fail"): DecisionEntry => ({
  kind: "override",
  check,
  status,
  ...shared,
});

function statusOf(result: ReturnType<typeof applyDecisions>, id: string) {
  return result.checks.find((c) => c.id === id)?.status;
}

describe("applyDecisions", () => {
  it("changes nothing without decisions", () => {
    const result = applyDecisions(input([]));
    expect(statusOf(result, "history.secrets")).toBe("fail");
    expect(statusOf(result, "history.internal-hosts")).toBe("needs_person");
    expect(result.findings.every((f) => f.dismissed === null)).toBe(true);
    expect(result.decisions).toEqual({ applied: [], suggested: [], stale: [] });
  });

  it.each([
    [
      "a fingerprint dismisses only that finding",
      [fpByFingerprint(SECRET_IN_FIXTURE.fingerprint)],
      ["test/fixtures/a.ts"],
      "fail",
    ],
    [
      "a rule + path glob dismisses every matching finding",
      [fpByRule("generic-api-key", "test/fixtures/**")],
      ["test/fixtures/a.ts"],
      "fail",
    ],
    [
      "a glob that matches everything dismisses every finding, and the check passes",
      [fpByRule("generic-api-key", "**")],
      ["src/config.ts", "test/fixtures/a.ts"],
      "pass",
    ],
    [
      "a rule + path glob for another rule dismisses nothing",
      [fpByRule("aws-access-token", "**")],
      [],
      "fail",
    ],
  ])("false positives: %s", (_name, decisions, dismissedPaths, status) => {
    const result = applyDecisions(input(decisions));
    expect(
      result.findings
        .filter((f) => f.check === "history.secrets" && f.dismissed !== null)
        .map((f) => f.path)
        .sort(),
    ).toEqual(dismissedPaths);
    expect(statusOf(result, "history.secrets")).toBe(status);
  });

  it("dismisses a public host's findings, and the check passes", () => {
    const result = applyDecisions(input([host("buildserver", "public")]));
    expect(
      result.findings.find((f) => f.host === "buildserver")?.dismissed,
    ).toEqual({ kind: "host", ...shared });
    expect(statusOf(result, "history.internal-hosts")).toBe("pass");
  });

  it("fails the hosts check for a host a person marked internal", () => {
    const result = applyDecisions(input([host("buildserver", "internal")]));
    const check = result.checks.find((c) => c.id === "history.internal-hosts");
    expect(check?.status).toBe("fail");
    expect(check?.message).toContain("`buildserver`");
    expect(result.decisions.applied).toHaveLength(1);
  });

  it("fails the hosts check for a skim-list host marked internal", () => {
    const hosts: Hosts = {
      flagged: [],
      skim: [{ host: "data.example.gov", occurrences: 2 }],
      ignored: 0,
    };
    const result = applyDecisions(
      input([host("data.example.gov", "internal")], {
        hosts,
        scans: [scan(HISTORY_CHECKS.internalHosts, [])],
      }),
    );
    expect(statusOf(result, "history.internal-hosts")).toBe("fail");
    expect(result.decisions.stale).toEqual([]);
  });

  it("overrides a check and records what it was", () => {
    const result = applyDecisions(
      input([override("hygiene.readme-file-exists", "pass")]),
    );
    expect(
      result.checks.find((c) => c.id === "hygiene.readme-file-exists"),
    ).toMatchObject({
      status: "pass",
      message: "README.md is missing.",
      override: { status: "pass", originalStatus: "fail", ...shared },
    });
  });

  it("lets clean content checks pass when a person overrides incomplete coverage", () => {
    const clean = {
      coverage: coverage("couldnt_check"),
      scans: [scan(HISTORY_CHECKS.secrets, [])],
    };
    expect(statusOf(applyDecisions(input([], clean)), "history.secrets")).toBe(
      "couldnt_check",
    );
    const result = applyDecisions(
      input(
        [
          override("history.full-history", "pass"),
          override("history.pull-request-refs", "pass"),
        ],
        clean,
      ),
    );
    expect(statusOf(result, "history.secrets")).toBe("pass");
    expect(
      result.checks.find((c) => c.id === "history.full-history")?.override
        ?.originalStatus,
    ).toBe("couldnt_check");
  });

  it("ignores unconfirmed entries but lists them as suggested", () => {
    const suggested = override("hygiene.readme-file-exists", "pass");
    const result = applyDecisions(input([{ ...suggested, confirmed: false }]));
    expect(statusOf(result, "hygiene.readme-file-exists")).toBe("fail");
    expect(result.decisions).toEqual({
      applied: [],
      suggested: [suggested],
      stale: [],
    });
  });

  it("reports confirmed decisions that match nothing as stale", () => {
    const stale = [
      fpByFingerprint("history.secrets:x:nowhere.ts:000000000000:1"),
      fpByRule("generic-api-key", "docs/**"),
      host("nowhere.corp", "public"),
      override("hygiene.no-such-check", "pass"),
    ];
    const applied = override("hygiene.readme-file-exists", "pass");
    const result = applyDecisions(input([...stale, applied]));
    expect(result.decisions.stale).toEqual(stale);
    expect(result.decisions.applied).toEqual([applied]);
  });
});
