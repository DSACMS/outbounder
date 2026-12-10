import { z } from "zod";
import { canonicalJson, fingerprintReport } from "./canonical.ts";
import {
  compareChecks,
  compareCodePoints,
  compareNullableNumbers,
  sectionRank,
} from "./sort.ts";
import { summarize } from "./summary.ts";
import type { CheckResult, DecisionEntry, Finding, Report } from "./types.ts";
import {
  CHECKLIST_SECTION_IDS,
  FINDING_LOCATIONS,
  LEVELS,
  RESULTS,
  SECTION_IDS,
  STATUSES,
} from "./types.ts";

// The report contract (BUILD_PLAN §5.5). These schemas are the source of
// truth: schema/report.schema.json is generated from them with
// `npm run gen-schema`, and a test fails if the committed copy drifts.
// Every object is strict, and absent values are null, never omitted.

export const REPORT_SCHEMA_ID = "outbounder-report/v1";

const commitSha = z.string().regex(/^[0-9a-f]{40}$/);
const sha256Ref = z.string().regex(/^sha256:[0-9a-f]{64}$/);
const findingId = z.string().regex(/^F[0-9]{4,}$/);
const count = z.int().nonnegative();

export const fixSchema = z.strictObject({
  summary: z.string(),
  steps: z.array(z.string()),
  file: z.string().nullable(),
  snippet: z.string().nullable(),
});

export const overrideSchema = z.strictObject({
  status: z.enum(["pass", "fail"]),
  originalStatus: z.enum(STATUSES),
  reason: z.string(),
  by: z.string(),
});

/** What repolinter would have said, shown during rollout (SPEC §4). */
export const legacySchema = z.strictObject({
  verdict: z.enum(["pass", "fail"]),
});

export const checkResultSchema = z.strictObject({
  id: z.string().min(1),
  section: z.enum(SECTION_IDS),
  title: z.string(),
  level: z.enum(LEVELS),
  status: z.enum(STATUSES),
  message: z.string().nullable(),
  /** IDs of this check's findings, in report order. */
  findings: z.array(findingId),
  fix: fixSchema.nullable(),
  legacy: legacySchema.nullable(),
  override: overrideSchema.nullable(),
});

/** The decision that dismissed a finding. */
export const dismissalSchema = z.strictObject({
  kind: z.enum(["false_positive", "host"]),
  reason: z.string(),
  by: z.string(),
});

export const findingSchema = z.strictObject({
  id: findingId,
  check: z.string().min(1),
  rule: z.string().min(1),
  path: z.string(),
  line: z.int().positive().nullable(),
  commit: commitSha,
  location: z.enum(FINDING_LOCATIONS),
  preview: z.string().nullable(),
  sensitiveContent: z.boolean(),
  host: z.string().nullable(),
  fingerprint: z.string().min(1),
  dismissed: dismissalSchema.nullable(),
});

export const versionsSchema = z.strictObject({
  rules: z.string(),
  gitleaks: z.string().nullable(),
  gitleaksPinned: z.boolean().nullable(),
  codejsonCore: z.string().nullable(),
  linguist: z.string().nullable(),
  publicSuffixList: z.string().nullable(),
  impoliteWords: z.string().nullable(),
});

export const subjectSchema = z.strictObject({
  /** `github.com/org/repo`, or null when there's no GitHub origin. */
  repo: z.string().nullable(),
  head: commitSha,
  branch: z.string().nullable(),
  tier: z.int().positive(),
});

export const coverageSchema = z.strictObject({
  commits: count,
  branches: count,
  tags: count,
  pullRequestRefs: count,
  fullHistory: z.boolean(),
});

export const platformSnapshotSchema = z.strictObject({
  available: z.boolean(),
  reason: z.string().nullable(),
  topics: z.array(z.string()).nullable(),
  pullRequests: count.nullable(),
});

export const inputsSchema = z.strictObject({
  decisions: sha256Ref.nullable(),
});

export const summarySchema = z.strictObject({
  result: z.enum(RESULTS),
  blocking: count,
  pass: count,
  fail: count,
  needsPerson: count,
  couldntCheck: count,
});

export const hostsSchema = z.strictObject({
  flagged: z.array(
    z.strictObject({
      host: z.string(),
      occurrences: z.int().positive(),
      reason: z.string(),
    }),
  ),
  skim: z.array(
    z.strictObject({ host: z.string(), occurrences: z.int().positive() }),
  ),
  ignored: count,
});

/** One entry from the decisions file (BUILD_PLAN §5.6). */
export const decisionEntrySchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("false_positive"),
    /** A finding fingerprint, or null when matching by rule and path. */
    finding: z.string().nullable(),
    rule: z.string().nullable(),
    path: z.string().nullable(),
    reason: z.string(),
    by: z.string(),
  }),
  z.strictObject({
    kind: z.literal("host"),
    host: z.string(),
    decision: z.enum(["internal", "public"]),
    reason: z.string(),
    by: z.string(),
  }),
  z.strictObject({
    kind: z.literal("override"),
    check: z.string(),
    status: z.enum(["pass", "fail"]),
    reason: z.string(),
    by: z.string(),
  }),
]);

/** One step of the fix plan (SPEC §5, "The fix, in order"). */
export const remediationStepSchema = z.strictObject({
  kind: z.enum([
    "rotate",
    "remove",
    "clean_up",
    "fresh_history",
    "pull_requests",
  ]),
  summary: z.string(),
  /** What the step covers, one item per line, such as files or commands. */
  details: z.array(z.string()),
});

export const remediationSchema = z.strictObject({
  headline: z.string(),
  /** What the plan recommends for the history. */
  history: z.enum(["none", "clean_up", "fresh_history"]),
  /** Files and introducing commits in the history with unresolved blocking findings. */
  affected: z.strictObject({ files: count, commits: count }),
  steps: z.array(remediationStepSchema),
});

export const decisionsSchema = z.strictObject({
  applied: z.array(decisionEntrySchema),
  suggested: z.array(decisionEntrySchema),
  stale: z.array(decisionEntrySchema),
});

export const reportSchema = z
  .strictObject({
    schema: z.literal(REPORT_SCHEMA_ID),
    tool: z.strictObject({
      name: z.literal("outbounder"),
      version: z.string(),
    }),
    versions: versionsSchema,
    subject: subjectSchema,
    coverage: coverageSchema,
    platform: platformSnapshotSchema,
    inputs: inputsSchema,
    summary: summarySchema,
    checks: z.array(checkResultSchema),
    findings: z.array(findingSchema),
    /** Null when host scanning didn't run. */
    hosts: hostsSchema.nullable(),
    /** Null when no blocking history finding is unresolved. */
    remediation: remediationSchema.nullable(),
    decisions: decisionsSchema,
    /** Checklist sections this version leaves for a person. */
    notCovered: z.array(z.enum(CHECKLIST_SECTION_IDS)),
    /** sha256 of the canonical JSON of everything except this field. */
    fingerprint: sha256Ref,
  })
  .meta({
    title: "outbounder report",
    description:
      "The results of one outbounder check run (schema outbounder-report/v1).",
  });

/** A check before buildReport links its findings. */
export type CheckInput = Omit<CheckResult, "findings">;

/** A finding before buildReport assigns its ID. */
export type FindingInput = Omit<Finding, "id">;

/** Everything buildReport needs; it adds the rest. */
export type ReportInput = Omit<
  Report,
  "schema" | "summary" | "checks" | "findings" | "fingerprint"
> & {
  checks: readonly CheckInput[];
  findings: readonly FindingInput[];
};

/**
 * Finding order (BUILD_PLAN §5.3): check, path, line, commit, rule. The
 * canonical JSON breaks any remaining tie, so the order never depends on
 * the order findings were produced in.
 */
export function compareFindings(a: FindingInput, b: FindingInput): number {
  return (
    compareCodePoints(a.check, b.check) ||
    compareCodePoints(a.path, b.path) ||
    compareNullableNumbers(a.line, b.line) ||
    compareCodePoints(a.commit, b.commit) ||
    compareCodePoints(a.rule, b.rule) ||
    compareCodePoints(canonicalJson(a), canonicalJson(b))
  );
}

function compareDecisionEntries(a: DecisionEntry, b: DecisionEntry): number {
  return (
    compareCodePoints(a.kind, b.kind) ||
    compareCodePoints(canonicalJson(a), canonicalJson(b))
  );
}

function byHost(a: { host: string }, b: { host: string }): number {
  return compareCodePoints(a.host, b.host);
}

/** Formats a finding ID: F0001, F0002, … */
export function findingIdFor(index: number): string {
  return `F${String(index + 1).padStart(4, "0")}`;
}

/**
 * Builds the final report: sorts every list, assigns finding IDs, links
 * findings to their checks, adds the summary and fingerprint, and validates
 * the result against the schema. Throws if the input breaks the contract,
 * which is always a bug in the tool.
 */
export function buildReport(input: ReportInput): Report {
  const checkIds = new Set<string>();
  for (const check of input.checks) {
    if (checkIds.has(check.id)) {
      throw new Error(`Internal error: the check ${check.id} appears twice.`);
    }
    checkIds.add(check.id);
  }

  const findings: Finding[] = [...input.findings]
    .sort(compareFindings)
    .map((finding, index) => ({ ...finding, id: findingIdFor(index) }));

  const findingIdsByCheck = new Map<string, string[]>();
  for (const finding of findings) {
    if (!checkIds.has(finding.check)) {
      throw new Error(
        `Internal error: finding ${finding.fingerprint} belongs to the check ${finding.check}, which isn't in the report.`,
      );
    }
    const ids = findingIdsByCheck.get(finding.check) ?? [];
    ids.push(finding.id);
    findingIdsByCheck.set(finding.check, ids);
  }

  const checks: CheckResult[] = [...input.checks]
    .sort(compareChecks)
    .map((check) => ({
      ...check,
      findings: findingIdsByCheck.get(check.id) ?? [],
    }));

  const unsigned: Omit<Report, "fingerprint"> = {
    schema: REPORT_SCHEMA_ID,
    tool: input.tool,
    versions: input.versions,
    subject: input.subject,
    coverage: input.coverage,
    platform: {
      ...input.platform,
      topics:
        input.platform.topics === null
          ? null
          : [...input.platform.topics].sort(compareCodePoints),
    },
    inputs: input.inputs,
    summary: summarize(checks),
    checks,
    findings,
    hosts:
      input.hosts === null
        ? null
        : {
            flagged: [...input.hosts.flagged].sort(byHost),
            skim: [...input.hosts.skim].sort(byHost),
            ignored: input.hosts.ignored,
          },
    remediation: input.remediation,
    decisions: {
      applied: [...input.decisions.applied].sort(compareDecisionEntries),
      suggested: [...input.decisions.suggested].sort(compareDecisionEntries),
      stale: [...input.decisions.stale].sort(compareDecisionEntries),
    },
    notCovered: [...new Set(input.notCovered)].sort(
      (a, b) => sectionRank(a) - sectionRank(b),
    ),
  };

  return reportSchema.parse({
    ...unsigned,
    fingerprint: fingerprintReport(unsigned),
  });
}
