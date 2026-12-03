import type { Level, Result, Status, Summary } from "./types.ts";

/** Exit codes (BUILD_PLAN §5.8). */
export const EXIT_CODES = {
  clear: 0,
  blocked: 1,
  couldntRun: 2,
  invalidDecisions: 3,
} as const;

type Counted = { level: Level; status: Status };

/** A check blocks the outbound when it's blocking and not passing. */
function isBlockingProblem(check: Counted): boolean {
  return check.level === "blocking" && check.status !== "pass";
}

/** "Clear" means every blocking check passes (BUILD_PLAN §5.1). */
export function isClear(checks: readonly Counted[]): boolean {
  return !checks.some(isBlockingProblem);
}

/** Counts checks by status and works out the overall result. */
export function summarize(checks: readonly Counted[]): Summary {
  const count = (status: Status): number =>
    checks.filter((check) => check.status === status).length;
  return {
    result: isClear(checks) ? "clear" : "blocked",
    blocking: checks.filter(isBlockingProblem).length,
    pass: count("pass"),
    fail: count("fail"),
    needsPerson: count("needs_person"),
    couldntCheck: count("couldnt_check"),
  };
}

/** The exit code for a finished check run. */
export function exitCodeFor(result: Result): number {
  return result === "clear" ? EXIT_CODES.clear : EXIT_CODES.blocked;
}
