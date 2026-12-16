import type { z } from "zod";
import type {
  checkResultSchema,
  coverageSchema,
  decisionEntrySchema,
  dismissalSchema,
  findingSchema,
  fixSchema,
  hostsSchema,
  overrideSchema,
  platformSnapshotSchema,
  remediationSchema,
  remediationStepSchema,
  reportSchema,
  summarySchema,
  versionsSchema,
} from "./report.ts";

/** Check statuses (BUILD_PLAN §5.1). */
export const STATUSES = [
  "pass",
  "fail",
  "needs_person",
  "couldnt_check",
] as const;
export type Status = (typeof STATUSES)[number];

/** Check levels (BUILD_PLAN §5.1). */
export const LEVELS = ["blocking", "warning", "info"] as const;
export type Level = (typeof LEVELS)[number];

/**
 * Checklist sections the tool fills in (BUILD_PLAN §4), in checklist order.
 * A check belongs to one of these.
 */
export const SECTION_IDS = [
  "prerequisites",
  "questions",
  "code-analysis",
  "licensing",
  "commit-history",
  "hygiene",
  "metadata",
  "tracking",
] as const;
export type SectionId = (typeof SECTION_IDS)[number];

/**
 * Every checklist section the report can name, in the order they appear in
 * the checklists. The ones not in SECTION_IDS are left for a person. Only
 * Tier 4's checklist has `openssf-scorecard`.
 * `tracking` is a subsection of `flipping-the-switch`, so it comes last.
 */
export const CHECKLIST_SECTION_IDS = [
  "prerequisites",
  "benefits",
  "risks",
  "questions",
  "code-review",
  "code-analysis",
  "licensing",
  "commit-history",
  "hygiene",
  "metadata",
  "repository-details",
  "openssf-scorecard",
  "additional-notes",
  "sign-off",
  "flipping-the-switch",
  "tracking",
] as const;
export type ChecklistSectionId = (typeof CHECKLIST_SECTION_IDS)[number];

/** Where a finding lives (BUILD_PLAN §5.3). */
export const FINDING_LOCATIONS = [
  "head",
  "history_only",
  "pr_ref_only",
] as const;
export type FindingLocation = (typeof FINDING_LOCATIONS)[number];

/** The report's overall result (BUILD_PLAN §5.1). */
export const RESULTS = ["clear", "blocked"] as const;
export type Result = (typeof RESULTS)[number];

// Object types come from the zod schemas in report.ts, which are the
// source of truth for the report contract (BUILD_PLAN §5.5).
export type Fix = z.infer<typeof fixSchema>;
export type Override = z.infer<typeof overrideSchema>;
export type Dismissal = z.infer<typeof dismissalSchema>;
export type CheckResult = z.infer<typeof checkResultSchema>;
export type Finding = z.infer<typeof findingSchema>;
export type Coverage = z.infer<typeof coverageSchema>;
export type PlatformSnapshot = z.infer<typeof platformSnapshotSchema>;
export type Versions = z.infer<typeof versionsSchema>;
export type Hosts = z.infer<typeof hostsSchema>;
export type DecisionEntry = z.infer<typeof decisionEntrySchema>;
export type Remediation = z.infer<typeof remediationSchema>;
export type RemediationStep = z.infer<typeof remediationStepSchema>;
export type Summary = z.infer<typeof summarySchema>;
export type Report = z.infer<typeof reportSchema>;
