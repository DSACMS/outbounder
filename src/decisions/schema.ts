import { z } from "zod";
import type { DecisionEntry } from "../core/types.ts";

// The decisions file (BUILD_PLAN §5.6). Messages are written for the person
// editing the file; load.ts adds the line and field they're about.

const text = z
  .string({
    error: (issue) =>
      issue.input === undefined ? "is missing" : "must be text",
  })
  .trim()
  .min(1, "can't be empty");

const optionalText = text.optional();

const shared = {
  reason: text,
  by: text,
  confirmed: z.boolean({
    error: (issue) =>
      issue.input === undefined ? "is missing" : "must be true or false",
  }),
};

function entry<T extends z.ZodRawShape>(shape: T) {
  return z.strictObject(shape, {
    error: (issue) =>
      issue.code === "unrecognized_keys"
        ? `has a field outbounder doesn't know: ${issue.keys.join(", ")}`
        : "must be an entry with fields like reason, by and confirmed",
  });
}

const falsePositive = entry({
  finding: optionalText,
  rule: optionalText,
  path: optionalText,
  ...shared,
}).refine(
  (fp) =>
    fp.finding === undefined
      ? fp.rule !== undefined && fp.path !== undefined
      : fp.rule === undefined && fp.path === undefined,
  "needs either a finding fingerprint, or both a rule and a path glob, but not both",
);

const host = entry({
  // Hosts are matched in lowercase, the way the history scan reports them.
  host: text.toLowerCase(),
  decision: z.enum(["internal", "public"], {
    error: 'must be "internal" or "public"',
  }),
  ...shared,
});

const override = entry({
  check: text,
  status: z.enum(["pass", "fail"], { error: 'must be "pass" or "fail"' }),
  ...shared,
});

const list = <T extends z.ZodType>(item: T) =>
  z.array(item, { error: "must be a list" }).default([]);

export const decisionsFileSchema = z.strictObject(
  {
    version: z.literal(1, { error: "must be 1" }),
    false_positives: list(falsePositive),
    hosts: list(host),
    overrides: list(override),
  },
  {
    error: (issue) =>
      issue.code === "unrecognized_keys"
        ? `has a section outbounder doesn't know: ${issue.keys.join(", ")}`
        : "must start with version: 1",
  },
);

export type DecisionsFile = z.output<typeof decisionsFileSchema>;

/** The sections of the file, and the decision kind each one holds. */
export const SECTIONS = {
  false_positive: "false_positives",
  host: "hosts",
  override: "overrides",
} as const satisfies Record<DecisionEntry["kind"], keyof DecisionsFile>;

export interface FileDecision {
  entry: DecisionEntry;
  confirmed: boolean;
}

/**
 * What makes two entries the same decision. `decide` replaces an entry with
 * the same key, and a file with two entries for one key is invalid.
 */
export function decisionKey(entry: DecisionEntry): string {
  switch (entry.kind) {
    case "false_positive":
      return entry.finding === null
        ? `rule ${entry.rule ?? ""} at ${entry.path ?? ""}`
        : entry.finding;
    case "host":
      return entry.host;
    case "override":
      return entry.check;
  }
}

/** Every entry in the file, in file order, in the report's shape. */
export function fileDecisions(file: DecisionsFile): FileDecision[] {
  return [
    ...file.false_positives.map(({ confirmed, ...fp }) => ({
      confirmed,
      entry: {
        kind: "false_positive" as const,
        finding: fp.finding ?? null,
        rule: fp.rule ?? null,
        path: fp.path ?? null,
        reason: fp.reason,
        by: fp.by,
      },
    })),
    ...file.hosts.map(({ confirmed, ...rest }) => ({
      confirmed,
      entry: { kind: "host" as const, ...rest },
    })),
    ...file.overrides.map(({ confirmed, ...rest }) => ({
      confirmed,
      entry: { kind: "override" as const, ...rest },
    })),
  ];
}
