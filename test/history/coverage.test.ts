import { describe, expect, it } from "vitest";
import type { CoverageInput } from "../../src/history/coverage.ts";
import { coverageChecks } from "../../src/history/coverage.ts";

function statuses(input: Partial<CoverageInput>): string[] {
  return coverageChecks({
    fullHistory: true,
    pullRequestRefs: 0,
    ...input,
  }).map((c) => `${c.id}=${c.status}`);
}

describe("coverageChecks", () => {
  it.each([
    [2, "pass"],
    [0, "couldnt_check"],
  ] as const)(
    "pull request refs with %i refs: %s",
    (pullRequestRefs, status) => {
      expect(statuses({ pullRequestRefs })).toContain(
        `history.pull-request-refs=${status}`,
      );
    },
  );

  it("gives the fetch command, and the override, when there are no old pull requests", () => {
    const [, refs] = coverageChecks({ fullHistory: true, pullRequestRefs: 0 });
    expect(refs?.fix?.steps[0]).toContain(
      "git fetch origin '+refs/pull/*/head:refs/remotes/origin/pull/*'",
    );
    expect(refs?.fix?.steps[1]).toContain("overrides this check to Pass");
  });

  it.each([
    [true, "pass"],
    [false, "couldnt_check"],
  ])("full history %s: %s", (fullHistory, status) => {
    expect(statuses({ fullHistory })).toContain(
      `history.full-history=${status}`,
    );
  });
});
