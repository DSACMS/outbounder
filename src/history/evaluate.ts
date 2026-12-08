import type { CheckInput, FindingInput } from "../core/report.ts";
import { formatCount } from "../core/format.ts";
import type { Fix, PlatformSnapshot } from "../core/types.ts";
import { GitleaksError } from "../git/exec.ts";
import type { Repo } from "../git/repo.ts";
import type { RunDir } from "../run/tempdir.ts";
import type { GitleaksLookup } from "../tools/gitleaks.ts";
import { INSTALL_GITLEAKS } from "../tools/gitleaks.ts";
import type { HistoryCheckMeta } from "./checks.ts";
import { HISTORY_CHECKS, historyBase } from "./checks.ts";
import { coverageChecks } from "./coverage.ts";
import type { FindingSource } from "./finding.ts";
import { makeFinding } from "./finding.ts";
import type { ToolRule } from "./gitleaks-config.ts";
import { gitleaksConfig, readCmsGitleaksRules } from "./gitleaks-config.ts";
import type { Leak } from "./gitleaks-run.ts";
import { checkForRule, dedupeLeaks, scanWithGitleaks } from "./gitleaks-run.ts";
import type { HistoryIndex } from "./index.ts";
import { buildHistoryIndex } from "./index.ts";

/** A content check's scan, before its status is worked out. */
export interface ContentScan {
  meta: HistoryCheckMeta;
  findings: readonly FindingInput[];
  /** Why part of the scan couldn't run, or null when all of it ran. */
  unavailable: { message: string; fix: Fix | null } | null;
  /** The message and fix while unresolved findings remain. */
  problem: (unresolved: readonly FindingInput[]) => {
    message: string;
    fix: Fix | null;
  };
  /** Added to the message, for example how many known test values were ignored. */
  note: string | null;
}

const INCOMPLETE =
  "Nothing turned up in the history that was scanned, but the scan didn't cover everything (see the scan coverage checks), so this can't pass yet.";

/**
 * Works out a content check's status (BUILD_PLAN §5.1, §5.2): unresolved
 * findings decide it; otherwise a scan that couldn't run, or incomplete
 * coverage, means Couldn't check.
 */
export function contentCheck(
  scan: ContentScan,
  coverageComplete: boolean,
): CheckInput {
  const base = historyBase(scan.meta);
  const withNote = (message: string | null): string | null =>
    [message, scan.note].filter((m) => m !== null).join(" ") || null;
  const unresolved = scan.findings.filter((f) => f.dismissed === null);
  if (unresolved.length > 0) {
    const { message, fix } = scan.problem(unresolved);
    return {
      ...base,
      status: scan.meta.findingStatus,
      message: withNote(message),
      fix,
    };
  }
  if (scan.unavailable !== null) {
    return {
      ...base,
      status: "couldnt_check",
      message: withNote(scan.unavailable.message),
      fix: scan.unavailable.fix,
    };
  }
  if (!coverageComplete) {
    return {
      ...base,
      status: "couldnt_check",
      message: withNote(INCOMPLETE),
      fix: null,
    };
  }
  return { ...base, status: "pass", message: withNote(null), fix: null };
}

/**
 * The history checks. The coverage checks are final before any content
 * check's status is worked out; chunk 14 applies coverage overrides to
 * `coverage` before calling this.
 */
export function finalizeHistory(
  coverage: readonly CheckInput[],
  scans: readonly ContentScan[],
): CheckInput[] {
  const complete = coverage.every((check) => check.status === "pass");
  return [...coverage, ...scans.map((scan) => contentCheck(scan, complete))];
}

export interface HistoryContext {
  repo: Repo;
  runDir: RunDir;
  mode: "github" | "local";
  platform: PlatformSnapshot;
  gitleaks: GitleaksLookup;
}

export interface HistoryResult {
  checks: CheckInput[];
  findings: FindingInput[];
}

function counted(count: number, one: string, many: string): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

/** outbounder's own gitleaks rules. Chunks 11 and 12 add theirs. */
const TOOL_RULES: readonly ToolRule[] = [];

type GitleaksPass =
  | { leaks: Map<string, Leak[]>; unavailable: null }
  | { leaks: null; unavailable: NonNullable<ContentScan["unavailable"]> };

/** Runs gitleaks once, and sorts its matches by the check they belong to. */
async function gitleaksPass(context: HistoryContext): Promise<GitleaksPass> {
  if (!context.gitleaks.found) {
    return {
      leaks: null,
      unavailable: {
        message: `${context.gitleaks.reason} So this part of the history scan didn't run.`,
        fix: INSTALL_GITLEAKS,
      },
    };
  }
  let leaks: Leak[];
  try {
    leaks = await scanWithGitleaks(
      context.gitleaks.tool,
      context.repo,
      context.runDir,
      gitleaksConfig(readCmsGitleaksRules(), TOOL_RULES),
    );
  } catch (error) {
    if (!(error instanceof GitleaksError)) throw error;
    return {
      leaks: null,
      unavailable: {
        message: `gitleaks couldn't finish the scan, so this part of the history scan didn't run. ${error.message}`,
        fix: null,
      },
    };
  }
  const byCheck = new Map<string, Leak[]>();
  for (const leak of dedupeLeaks(leaks)) {
    const check = checkForRule(leak.rule);
    byCheck.set(check, [...(byCheck.get(check) ?? []), leak]);
  }
  return { leaks: byCheck, unavailable: null };
}

function findingsFrom(
  index: HistoryIndex,
  sources: readonly FindingSource[],
): Promise<FindingInput[]> {
  return Promise.all(sources.map((source) => makeFinding(index, source)));
}

async function secretsScan(
  index: HistoryIndex,
  pass: GitleaksPass,
): Promise<ContentScan> {
  const meta = HISTORY_CHECKS.secrets;
  const leaks = pass.leaks?.get(meta.id) ?? [];
  return {
    meta,
    findings: await findingsFrom(
      index,
      leaks.map((leak) => ({
        check: meta.id,
        rule: leak.rule,
        path: leak.path,
        line: leak.line,
        commit: leak.commit,
        value: leak.secret,
      })),
    ),
    unavailable: pass.unavailable,
    problem: (unresolved) => {
      const atHead = unresolved.filter((f) => f.location === "head").length;
      const still =
        atHead > 0
          ? `, and ${formatCount(atHead)} still in the current files`
          : "";
      return {
        message: `Found ${counted(unresolved.length, "secret", "secrets")} in the history${still}. Treat every one as exposed, even if it was deleted later.`,
        fix: {
          summary: "Rotate the secrets first, then remove them.",
          steps: [
            "Rotate every secret listed here: revoke it and issue a new one. Anything that was ever committed has to be treated as exposed.",
            "Remove the secrets that are still in the current files.",
            "Remove them from the history with `git filter-repo`, or start the repo with fresh history.",
          ],
          file: null,
          snippet: null,
        },
      };
    },
    note: null,
  };
}

/** Runs every history pass and works out the history checks. */
export async function evaluateHistory(
  context: HistoryContext,
): Promise<HistoryResult> {
  const { repo } = context;
  const coverage = coverageChecks({
    mode: context.mode,
    fullHistory: repo.fullHistory,
    pullRequestRefs: repo.facts.pullRequestRefs,
    platform: context.platform,
  });
  const [index, pass] = await Promise.all([
    buildHistoryIndex(repo),
    gitleaksPass(context),
  ]);
  const scans = await Promise.all([secretsScan(index, pass)]);
  return {
    checks: finalizeHistory(coverage, scans),
    findings: scans.flatMap((scan) => scan.findings),
  };
}
