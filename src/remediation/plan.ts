import { counted } from "../core/format.ts";
import type { CheckInput, FindingInput } from "../core/report.ts";
import { compareFindings } from "../core/report.ts";
import { compareCodePoints } from "../core/sort.ts";
import type { Remediation, RemediationStep } from "../core/types.ts";
import { HISTORY_CHECKS } from "../history/checks.ts";

/**
 * Past either of these, the plan recommends fresh history instead of a
 * clean-up (SPEC §5). Tune them using past outbounds.
 */
export const FRESH_HISTORY_THRESHOLDS = { files: 5, commits: 20 } as const;

/** Findings that mean a key or password was exposed and has to be rotated. */
const ROTATE_CHECKS: ReadonlySet<string> = new Set([
  HISTORY_CHECKS.secrets.id,
  HISTORY_CHECKS.sensitiveFiles.id,
]);

/** Findings about a whole file, which the clean-up removes from every commit. */
const FILE_CHECKS: ReadonlySet<string> = new Set([
  HISTORY_CHECKS.sensitiveFiles.id,
  HISTORY_CHECKS.dataFiles.id,
]);

const WHAT: Record<string, string> = {
  [HISTORY_CHECKS.secrets.id]: "secrets",
  [HISTORY_CHECKS.pii.id]: "possible PII numbers",
  [HISTORY_CHECKS.internalHosts.id]: "possible internal hosts",
  [HISTORY_CHECKS.sensitiveFiles.id]: "a credential file",
  [HISTORY_CHECKS.dataFiles.id]: "a possible data file",
};

export interface PlanInput {
  /** Every check, after decisions are applied. */
  checks: readonly CheckInput[];
  findings: readonly FindingInput[];
  /** How many old pull requests the repo has, from the clone or GitHub. */
  pullRequests: number;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)].sort(compareCodePoints);
}

/** A path as one shell word, quoted only when it needs to be. */
function shellWord(path: string): string {
  return /^[\w./-]+$/.test(path) ? path : `'${path.replaceAll("'", `'\\''`)}'`;
}

function where(finding: FindingInput): string {
  const line = finding.line === null ? "" : ` line ${finding.line}`;
  const place =
    finding.path === "" ? "a commit message" : `\`${finding.path}\`${line}`;
  return `${place}, commit \`${finding.commit.slice(0, 12)}\``;
}

function rotateStep(findings: readonly FindingInput[]): RemediationStep {
  return {
    kind: "rotate",
    summary:
      "Rotate every exposed key, password and token first: revoke it and issue a new one. Anything that was ever committed has to be treated as exposed, even if it was deleted later.",
    details: [...rotatePlaces(findings)].map(
      ([place, rules]) => `${place} (${unique(rules).join(", ")})`,
    ),
  };
}

/**
 * Each place to rotate, with the rules that matched there. A CMS rule and a
 * built-in rule often match the same secret, and it only needs rotating once.
 */
function rotatePlaces(
  findings: readonly FindingInput[],
): Map<string, string[]> {
  const places = new Map<string, string[]>();
  for (const f of findings) {
    const place =
      f.check === HISTORY_CHECKS.sensitiveFiles.id
        ? `Everything ${where(f)} ever held`
        : `The secret in ${where(f)}`;
    places.set(place, [...(places.get(place) ?? []), f.rule]);
  }
  return places;
}

function removeStep(findings: readonly FindingInput[]): RemediationStep {
  const byPath = new Map<string, Set<string>>();
  for (const f of findings) {
    byPath.set(
      f.path,
      (byPath.get(f.path) ?? new Set()).add(WHAT[f.check] ?? f.check),
    );
  }
  return {
    kind: "remove",
    summary:
      "Remove the problems from the current files. Where a person has to check a finding, remove only what they confirm is real, and record the rest as false positives with `outbounder decide`.",
    details: unique([...byPath.keys()]).map(
      (path) =>
        `\`${path}\`: ${[...(byPath.get(path) ?? [])].sort(compareCodePoints).join(", ")}`,
    ),
  };
}

function cleanUpStep(
  findings: readonly FindingInput[],
  affected: string,
): RemediationStep {
  const files = unique(
    findings.filter((f) => FILE_CHECKS.has(f.check)).map((f) => f.path),
  );
  const values = findings.filter((f) => !FILE_CHECKS.has(f.check));
  const valueFiles = unique(
    values
      .filter((f) => f.path !== "" && !files.includes(f.path))
      .map((f) => f.path),
  );
  const details: string[] = [];
  if (files.length > 0) {
    details.push(
      `Remove these files from every commit: \`git filter-repo --invert-paths ${files.map((p) => `--path ${shellWord(p)}`).join(" ")}\``,
    );
  }
  if (valueFiles.length > 0) {
    details.push(
      `Replace the values in ${valueFiles.map((p) => `\`${p}\``).join(", ")}: list each value to remove in a file outside the repo, one per line, then run \`git filter-repo --replace-text <that file>\`. outbounder never writes the values out, so you make that file yourself, and delete it afterwards.`,
    );
  }
  if (values.some((f) => f.path === "")) {
    details.push(
      "Some values are in commit messages. Clean those with `git filter-repo --replace-message <that file>`.",
    );
  }
  return {
    kind: "clean_up",
    summary: `Clean up the history: ${affected} affected, so cleaning up just those is enough. Do it on a fresh mirror clone, check the result with outbounder, and then a person pushes it.`,
    details,
  };
}

function freshHistoryStep(affected: string): RemediationStep {
  const { files, commits } = FRESH_HISTORY_THRESHOLDS;
  return {
    kind: "fresh_history",
    summary: `Start the repo with fresh history: ${affected} affected, more than the ${files} files or ${commits} commits a clean-up handles well.`,
    details: [
      "Once the current files are clean, make them the first commit of a new history, without the old commits.",
      "Check the result with outbounder before a person pushes it.",
    ],
  };
}

function pullRequestStep(
  rewrite: boolean,
  prOnly: readonly FindingInput[],
): RemediationStep {
  return {
    kind: "pull_requests",
    summary: rewrite
      ? "After rewriting, ask GitHub Support to remove the old pull request refs. GitHub keeps a copy of every old pull request, so the old commits stay reachable until then."
      : "Ask GitHub Support to remove the old pull request refs that hold these findings. GitHub keeps a copy of every old pull request, and these findings are only there.",
    details: unique(prOnly.map(where)),
  };
}

function headlineOf(
  steps: readonly RemediationStep[],
  counts: {
    rotate: number;
    remove: number;
    affected: string;
  },
): string {
  const parts = steps.map((step) => {
    switch (step.kind) {
      case "rotate":
        return `rotate the exposed secrets in ${counted(counts.rotate, "place", "places")}`;
      case "remove":
        return `remove the problems from ${counted(counts.remove, "current file", "current files")}`;
      case "clean_up":
        return `clean up the history (${counts.affected} affected)`;
      case "fresh_history":
        return `start with fresh history (${counts.affected} affected)`;
      case "pull_requests":
        return "ask GitHub Support to remove the old pull requests";
    }
  });
  const text = parts.join(", then ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/**
 * The ordered fix plan for unresolved findings of blocking history checks
 * that aren't passing (SPEC §5, "The fix, in order"). Null when there are none.
 */
export function planRemediation(input: PlanInput): Remediation | null {
  const failing = new Set(
    input.checks
      .filter(
        (c) =>
          c.section === "commit-history" &&
          c.level === "blocking" &&
          c.status !== "pass",
      )
      .map((c) => c.id),
  );
  // Sorted, so the details never depend on the order the scans found things in.
  const open = [...input.findings]
    .sort(compareFindings)
    .filter((f) => f.dismissed === null && failing.has(f.check));
  if (open.length === 0) return null;

  const rotate = open.filter((f) => ROTATE_CHECKS.has(f.check));
  const atHead = open.filter((f) => f.location === "head");
  const inHistory = open.filter((f) => f.location !== "pr_ref_only");
  const prOnly = open.filter((f) => f.location === "pr_ref_only");
  const files = unique(inHistory.map((f) => f.path).filter((p) => p !== ""));
  const commits = unique(inHistory.map((f) => f.commit));
  const affected = `${counted(files.length, "file", "files")} and ${counted(commits.length, "commit", "commits")}`;

  let history: Remediation["history"] = "none";
  if (inHistory.length > 0) {
    const { files: maxFiles, commits: maxCommits } = FRESH_HISTORY_THRESHOLDS;
    history =
      files.length > maxFiles || commits.length > maxCommits
        ? "fresh_history"
        : "clean_up";
  }

  const steps: RemediationStep[] = [];
  if (rotate.length > 0) steps.push(rotateStep(rotate));
  if (atHead.length > 0) steps.push(removeStep(atHead));
  if (history === "clean_up") steps.push(cleanUpStep(inHistory, affected));
  if (history === "fresh_history") steps.push(freshHistoryStep(affected));
  const rewrite = history !== "none";
  if ((rewrite && input.pullRequests > 0) || prOnly.length > 0) {
    steps.push(pullRequestStep(rewrite, prOnly));
  }

  return {
    headline: headlineOf(steps, {
      rotate: rotatePlaces(rotate).size,
      remove: unique(atHead.map((f) => f.path)).length,
      affected,
    }),
    history,
    affected: { files: files.length, commits: commits.length },
    steps,
  };
}
