import type { CheckInput } from "../core/report.ts";
import { formatCount } from "../core/format.ts";
import { FETCH_PULL_REQUESTS } from "../git/repo.ts";
import { HISTORY_CHECKS, historyBase } from "./checks.ts";

export interface CoverageInput {
  fullHistory: boolean;
  pullRequestRefs: number;
}

function pullRequests(count: number): string {
  return `${formatCount(count)} old pull ${count === 1 ? "request" : "requests"}`;
}

function fullHistoryCheck(fullHistory: boolean): CheckInput {
  const base = historyBase(HISTORY_CHECKS.fullHistory);
  if (fullHistory) return { ...base, status: "pass", message: null, fix: null };
  return {
    ...base,
    status: "couldnt_check",
    message:
      "The local copy is a shallow or partial clone, so part of the history is missing and couldn't be scanned.",
    fix: {
      summary: "Get the full history, then run outbounder again.",
      steps: [
        "For a shallow clone, run `git fetch --unshallow` in the repo.",
        "For a partial clone, clone the repo again without `--filter`.",
      ],
      file: null,
      snippet: null,
    },
  };
}

function pullRequestRefsCheck(pullRequestRefs: number): CheckInput {
  const base = historyBase(HISTORY_CHECKS.pullRequestRefs);
  if (pullRequestRefs > 0) {
    return {
      ...base,
      status: "pass",
      message: `Scanned ${pullRequests(pullRequestRefs)}.`,
      fix: null,
    };
  }
  // A local copy can't tell "never had one" from "never fetched them".
  return {
    ...base,
    status: "couldnt_check",
    message:
      "The local copy has no old pull requests, so they weren't scanned. outbounder can't tell from a local copy whether the repo ever had any.",
    fix: {
      summary: "Fetch the old pull requests, then run outbounder again.",
      steps: [
        `In the repo, run \`${FETCH_PULL_REQUESTS}\`.`,
        "If the repo has never had a pull request, a person overrides this check to Pass in the decisions file, with that as the reason.",
      ],
      file: null,
      snippet: null,
    },
  };
}

/** `history.full-history` and `history.pull-request-refs` (BUILD_PLAN §5.2). */
export function coverageChecks(input: CoverageInput): CheckInput[] {
  return [
    fullHistoryCheck(input.fullHistory),
    pullRequestRefsCheck(input.pullRequestRefs),
  ];
}
