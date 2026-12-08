import { describe, expect, it } from "vitest";
import type { PlatformSnapshot } from "../../src/core/types.ts";
import type { CoverageInput } from "../../src/history/coverage.ts";
import { coverageChecks } from "../../src/history/coverage.ts";

function platform(pullRequests: number | null): PlatformSnapshot {
  if (pullRequests === null) {
    return {
      available: false,
      reason: "GitHub was down.",
      topics: null,
      pullRequests: null,
    };
  }
  return { available: true, reason: null, topics: [], pullRequests };
}

function statuses(input: Partial<CoverageInput>): string[] {
  return coverageChecks({
    mode: "local",
    fullHistory: true,
    pullRequestRefs: 0,
    platform: platform(0),
    ...input,
  }).map((c) => `${c.id}=${c.status}`);
}

describe("coverageChecks", () => {
  it.each([
    ["github", 0, 0, "pass"],
    ["github", 5, null, "pass"],
    ["local", 2, 4, "pass"],
    ["local", 2, null, "pass"],
    ["local", 0, 0, "pass"],
    ["local", 0, 3, "couldnt_check"],
    ["local", 0, null, "couldnt_check"],
  ] as const)(
    "pull request refs in %s mode with %i refs and an API count of %s: %s",
    (mode, pullRequestRefs, apiCount, status) => {
      expect(
        statuses({ mode, pullRequestRefs, platform: platform(apiCount) }),
      ).toContain(`history.pull-request-refs=${status}`);
    },
  );

  it("notes when GitHub's count differs from the refs scanned", () => {
    const [, refs] = coverageChecks({
      mode: "github",
      fullHistory: true,
      pullRequestRefs: 2,
      platform: platform(3),
    });
    expect(refs?.message).toBe(
      "Scanned 2 old pull requests. GitHub reports 3 old pull requests.",
    );
  });

  it("gives the fetch command when old pull requests are missing", () => {
    const [, refs] = coverageChecks({
      mode: "local",
      fullHistory: true,
      pullRequestRefs: 0,
      platform: platform(1),
    });
    expect(refs?.message).toContain(
      "GitHub says the repo has 1 old pull request.",
    );
    expect(refs?.fix?.steps[0]).toContain(
      "git fetch origin '+refs/pull/*/head:refs/remotes/origin/pull/*'",
    );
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
