import picomatch from "picomatch";
import type { CheckInput, FindingInput } from "../core/report.ts";
import { compareCodePoints } from "../core/sort.ts";
import type {
  DecisionEntry,
  Dismissal,
  Fix,
  Hosts,
  Report,
} from "../core/types.ts";
import { HISTORY_CHECKS } from "../history/checks.ts";
import type { ContentScan } from "../history/evaluate.ts";
import { finalizeHistory } from "../history/evaluate.ts";
import type { FileDecision } from "./schema.ts";

type FalsePositive = Extract<DecisionEntry, { kind: "false_positive" }>;
type HostDecision = Extract<DecisionEntry, { kind: "host" }>;
type OverrideDecision = Extract<DecisionEntry, { kind: "override" }>;

export interface ApplyInput {
  /** Every check that isn't from the history module. */
  checks: readonly CheckInput[];
  /** The history coverage checks, before overrides. */
  coverage: readonly CheckInput[];
  /** The history content scans, before their statuses are worked out. */
  scans: readonly ContentScan[];
  hosts: Hosts | null;
  decisions: readonly FileDecision[];
}

export interface Applied {
  checks: CheckInput[];
  findings: FindingInput[];
  decisions: Report["decisions"];
}

const INTERNAL_HOSTS_FIX: Fix = {
  summary: "Remove the hosts a person marked internal.",
  steps: [
    "Remove these hosts from the current files, for example by reading them from configuration.",
    "Remove them from the history with `git filter-repo`, or start the repo with fresh history.",
  ],
  file: null,
  snippet: null,
};

function fpMatcher(fp: FalsePositive): (finding: FindingInput) => boolean {
  if (fp.finding !== null) return (f) => f.fingerprint === fp.finding;
  // dot: paths like .github/ and .env must match `**`.
  const path = picomatch(fp.path ?? "", { dot: true });
  return (f) => f.rule === fp.rule && path(f.path);
}

function withOverride(
  check: CheckInput,
  decision: OverrideDecision | undefined,
): CheckInput {
  if (decision === undefined) return check;
  return {
    ...check,
    status: decision.status,
    override: {
      status: decision.status,
      originalStatus: check.status,
      reason: decision.reason,
      by: decision.by,
    },
  };
}

function quotedList(items: readonly string[]): string {
  return items.map((item) => `\`${item}\``).join(", ");
}

/**
 * Applies confirmed decisions in the order of BUILD_PLAN §5.6 and works out
 * the history content statuses. Dismissals come before the content statuses
 * are worked out, because a status depends on which findings are unresolved.
 */
export function applyDecisions(input: ApplyInput): Applied {
  const confirmed = input.decisions
    .filter((d) => d.confirmed)
    .map((d) => d.entry);
  const matched = new Set<DecisionEntry>();
  const overrides = new Map<string, OverrideDecision>();
  for (const entry of confirmed) {
    if (entry.kind === "override") overrides.set(entry.check, entry);
  }
  const override = (check: CheckInput): CheckInput => {
    const decision = overrides.get(check.id);
    if (decision !== undefined) matched.add(decision);
    return withOverride(check, decision);
  };

  // 1. Coverage overrides, so content checks see the final coverage.
  const coverage = input.coverage.map(override);

  // 3–4. False positives, then host decisions.
  const falsePositives = confirmed
    .filter((e): e is FalsePositive => e.kind === "false_positive")
    .map((fp) => ({ fp, matches: fpMatcher(fp) }));
  const hostDecisions = new Map<string, HostDecision>();
  for (const entry of confirmed) {
    if (entry.kind === "host") hostDecisions.set(entry.host, entry);
  }
  const dismiss = (finding: FindingInput): Dismissal | null => {
    const fp = falsePositives.find(({ matches }) => matches(finding))?.fp;
    if (fp !== undefined) {
      matched.add(fp);
      return { kind: "false_positive", reason: fp.reason, by: fp.by };
    }
    const host =
      finding.host === null ? undefined : hostDecisions.get(finding.host);
    if (host === undefined) return null;
    matched.add(host);
    return host.decision === "public"
      ? { kind: "host", reason: host.reason, by: host.by }
      : null;
  };
  const scans = input.scans.map((scan) => ({
    ...scan,
    findings: scan.findings.map((f) => ({ ...f, dismissed: dismiss(f) })),
  }));

  // A host on the skim list has no findings, but a person can still mark it.
  for (const { host } of input.hosts?.skim ?? []) {
    const decision = hostDecisions.get(host);
    if (decision !== undefined) matched.add(decision);
  }
  const internal = [...hostDecisions.values()]
    .filter((d) => d.decision === "internal" && matched.has(d))
    .map((d) => d.host)
    .sort(compareCodePoints);

  // 2. Content statuses, from what's still unresolved.
  const history = finalizeHistory(coverage, scans).map((check) => {
    if (check.id !== HISTORY_CHECKS.internalHosts.id || internal.length === 0) {
      return check;
    }
    const marked = `A person marked ${internal.length === 1 ? "this host" : "these hosts"} as internal: ${quotedList(internal)}.`;
    return {
      ...check,
      status: "fail" as const,
      message: [marked, check.status === "needs_person" ? check.message : null]
        .filter((m) => m !== null)
        .join(" "),
      fix: check.fix ?? INTERNAL_HOSTS_FIX,
    };
  });

  // 5. Every other override.
  const coverageIds = new Set(coverage.map((c) => c.id));
  const checks = [
    ...history.map((c) => (coverageIds.has(c.id) ? c : override(c))),
    ...input.checks.map(override),
  ];

  return {
    checks,
    findings: scans.flatMap((scan) => scan.findings),
    decisions: {
      applied: confirmed.filter((e) => matched.has(e)),
      suggested: input.decisions
        .filter((d) => !d.confirmed)
        .map((d) => d.entry),
      stale: confirmed.filter((e) => !matched.has(e)),
    },
  };
}
