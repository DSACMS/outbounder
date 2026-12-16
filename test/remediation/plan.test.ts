import { describe, expect, it } from "vitest";
import type { CheckInput, FindingInput } from "../../src/core/report.ts";
import type { HistoryCheckMeta } from "../../src/history/checks.ts";
import { HISTORY_CHECKS, historyBase } from "../../src/history/checks.ts";
import type { PlanInput } from "../../src/remediation/plan.ts";
import {
  FRESH_HISTORY_THRESHOLDS,
  planRemediation,
} from "../../src/remediation/plan.ts";

function check(
  meta: HistoryCheckMeta,
  status: CheckInput["status"] = meta.findingStatus,
): CheckInput {
  return { ...historyBase(meta), status, message: null, fix: null };
}

const CHECKS = [
  HISTORY_CHECKS.secrets,
  HISTORY_CHECKS.pii,
  HISTORY_CHECKS.internalHosts,
  HISTORY_CHECKS.sensitiveFiles,
  HISTORY_CHECKS.dataFiles,
  HISTORY_CHECKS.suppressions,
].map((meta) => check(meta));

let commitNumber = 0;
function finding(
  check: string,
  path: string,
  extra: Partial<FindingInput> = {},
): FindingInput {
  const commit = (extra.commit ?? String(++commitNumber)).padStart(40, "0");
  return {
    check,
    rule: "r",
    path,
    line: 1,
    location: "history_only",
    preview: null,
    sensitiveContent: false,
    host: null,
    fingerprint: `${check}:${path}:${commit}`,
    dismissed: null,
    ...extra,
    commit,
  };
}

function plan(findings: FindingInput[], extra: Partial<PlanInput> = {}) {
  return planRemediation({
    checks: CHECKS,
    findings,
    pullRequests: 0,
    ...extra,
  });
}

/** `files` PII findings in different files, spread over `commits` commits. */
function spread(files: number, commits: number): FindingInput[] {
  return Array.from({ length: Math.max(files, commits) }, (_, i) =>
    finding(HISTORY_CHECKS.pii.id, `f${i % files}.txt`, {
      commit: `c${i % commits}`,
    }),
  );
}

describe("planRemediation", () => {
  it("keeps the thresholds from the spec", () => {
    expect(FRESH_HISTORY_THRESHOLDS).toEqual({ files: 5, commits: 20 });
  });

  it.each([
    [5, 1, "clean_up"],
    [6, 1, "fresh_history"],
    [1, 20, "clean_up"],
    [1, 21, "fresh_history"],
  ] as const)("%i files and %i commits give %s", (files, commits, history) => {
    const result = plan(spread(files, commits));
    expect(result?.affected).toEqual({ files, commits });
    expect(result?.history).toBe(history);
    expect(result?.steps.map((s) => s.kind)).toEqual([history]);
  });

  it("orders the steps: rotate, remove, history, old pull requests", () => {
    const result = plan(
      [
        finding(HISTORY_CHECKS.dataFiles.id, "data/people.xlsx", {
          line: null,
        }),
        finding(HISTORY_CHECKS.secrets.id, "config.ts", { location: "head" }),
      ],
      { pullRequests: 3 },
    );
    expect(result?.steps.map((s) => s.kind)).toEqual([
      "rotate",
      "remove",
      "clean_up",
      "pull_requests",
    ]);
    expect(result?.headline).toBe(
      "Rotate the exposed secrets in 1 place, then remove the problems from 1 current file, then clean up the history (2 files and 2 commits affected), then ask GitHub Support to remove the old pull requests.",
    );
  });

  it("rotates what credential files held as well as secrets", () => {
    const result = plan([
      finding(HISTORY_CHECKS.sensitiveFiles.id, ".env", { line: null }),
    ]);
    expect(result?.steps[0]).toMatchObject({
      kind: "rotate",
      details: [expect.stringContaining("`.env`")],
    });
  });

  it("gives filter-repo commands for files, values and commit messages", () => {
    const result = plan([
      finding(HISTORY_CHECKS.sensitiveFiles.id, "keys/my key.pem", {
        line: null,
      }),
      finding(HISTORY_CHECKS.dataFiles.id, "data.db", { line: null }),
      finding(HISTORY_CHECKS.internalHosts.id, "deploy.sh", {
        host: "build01",
      }),
      finding(HISTORY_CHECKS.internalHosts.id, "", { host: "build01" }),
    ]);
    const [, cleanUp] = result?.steps ?? [];
    expect(cleanUp?.details).toEqual([
      "Remove these files from every commit: `git filter-repo --invert-paths --path data.db --path 'keys/my key.pem'`",
      expect.stringMatching(
        /^Replace the values in `deploy\.sh`: .*--replace-text/,
      ),
      expect.stringContaining("--replace-message"),
    ]);
  });

  it("asks GitHub Support about findings that are only in old pull requests, without a rewrite", () => {
    const result = plan([
      finding(HISTORY_CHECKS.pii.id, "pr.txt", { location: "pr_ref_only" }),
    ]);
    expect(result?.history).toBe("none");
    expect(result?.steps.map((s) => s.kind)).toEqual(["pull_requests"]);
  });

  it("skips the pull request step when a rewrite is needed but there are none", () => {
    expect(
      plan([finding(HISTORY_CHECKS.pii.id, "a.txt")])?.steps.map((s) => s.kind),
    ).toEqual(["clean_up"]);
  });

  it.each([
    ["no findings", [], CHECKS],
    [
      "only dismissed findings",
      [
        finding(HISTORY_CHECKS.secrets.id, "a.ts", {
          dismissed: { kind: "false_positive", reason: "r", by: "b" },
        }),
      ],
      CHECKS,
    ],
    [
      "findings of a check a person overrode to pass",
      [finding(HISTORY_CHECKS.secrets.id, "a.ts")],
      [check(HISTORY_CHECKS.secrets, "pass")],
    ],
    [
      "findings of an info check",
      [finding(HISTORY_CHECKS.suppressions.id, "a.ts")],
      CHECKS,
    ],
  ])("is null with %s", (_name, findings, checks) => {
    expect(plan(findings, { checks })).toBeNull();
  });
});
