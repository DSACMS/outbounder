import type { CheckInput, FindingInput } from "../../src/core/report.ts";
import type {
  HistoryContext,
  HistoryResult,
} from "../../src/history/evaluate.ts";
import {
  evaluateHistory,
  finalizeHistory,
} from "../../src/history/evaluate.ts";

export type FinalHistory = Omit<HistoryResult, "coverage" | "scans"> & {
  checks: CheckInput[];
  findings: FindingInput[];
};

/** Runs the history module and works out its checks with no decisions applied. */
export async function evaluateFinal(
  context: HistoryContext,
): Promise<FinalHistory> {
  const { coverage, scans, ...rest } = await evaluateHistory(context);
  return {
    ...rest,
    checks: finalizeHistory(coverage, scans),
    findings: scans.flatMap((scan) => scan.findings),
  };
}
