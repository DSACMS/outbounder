import type { CheckInput } from "../core/report.ts";
import { formatCount } from "../core/format.ts";
import type { PlatformSnapshot } from "../core/types.ts";
import { HISTORY_CHECKS, historyBase } from "./checks.ts";

export interface CoverageInput {
  /** GitHub mode clones every ref from GitHub, old pull requests included. */
  mode: "github" | "local";
  fullHistory: boolean;
  pullRequestRefs: number;
  platform: PlatformSnapshot;
}

const FETCH_PULL_REQUESTS =
  "git fetch origin '+refs/pull/*/head:refs/remotes/origin/pull/*'";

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

function pullRequestRefsCheck(input: CoverageInput): CheckInput {
  const base = historyBase(HISTORY_CHECKS.pullRequestRefs);
  const { platform, pullRequestRefs } = input;
  const apiCount = platform.available ? platform.pullRequests : null;
  if (pullRequestRefs > 0 || input.mode === "github") {
    const notes = [`Scanned ${pullRequests(pullRequestRefs)}.`];
    if (apiCount !== null && apiCount !== pullRequestRefs) {
      notes.push(`GitHub reports ${pullRequests(apiCount)}.`);
    }
    return { ...base, status: "pass", message: notes.join(" "), fix: null };
  }
  if (apiCount === 0) {
    return {
      ...base,
      status: "pass",
      message: "GitHub says the repo has never had a pull request.",
      fix: null,
    };
  }
  const why =
    apiCount === null
      ? `outbounder couldn't ask GitHub whether the repo has any: ${platform.reason ?? "GitHub was unavailable."}`
      : `GitHub says the repo has ${pullRequests(apiCount)}.`;
  return {
    ...base,
    status: "couldnt_check",
    message: `The local copy has no old pull requests, so they weren't scanned. ${why}`,
    fix: {
      summary: "Fetch the old pull requests, then run outbounder again.",
      steps: [
        `In the repo, run \`${FETCH_PULL_REQUESTS}\`.`,
        "Or check the repo on GitHub instead: `outbounder check ORG/REPO --tier 1`.",
      ],
      file: null,
      snippet: null,
    },
  };
}

/** `history.full-history` and `history.pull-request-refs` (BUILD_PLAN chunk 09). */
export function coverageChecks(input: CoverageInput): CheckInput[] {
  return [fullHistoryCheck(input.fullHistory), pullRequestRefsCheck(input)];
}
