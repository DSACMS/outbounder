import { readFileSync } from "node:fs";
import { z } from "zod";

// Options are strict: an option this version doesn't know could change what
// a rule means, so an upstream change has to fail loudly, not be ignored.
const fileExistenceSchema = z.strictObject({
  type: z.literal("file-existence"),
  options: z.strictObject({
    globsAny: z.array(z.string()).nonempty(),
    nocase: z.boolean().optional(),
    "file-name": z.string(),
    "file-content": z.string(),
  }),
});

const fileContentsSchema = z.strictObject({
  type: z.literal("file-contents"),
  options: z.strictObject({
    globsAll: z.array(z.string()).nonempty(),
    content: z.string(),
    flags: z.string().optional(),
    "file-name": z.string(),
    "file-content": z.string(),
  }),
});

/** A fully resolved repolinter ruleset (no `extends`), as vendored in rules/. */
export const rulesetSchema = z.object({
  rules: z.record(
    z.string(),
    z.strictObject({
      level: z.enum(["error", "warning", "off"]),
      rule: z.discriminatedUnion("type", [
        fileExistenceSchema,
        fileContentsSchema,
      ]),
    }),
  ),
});

const sourceSchema = z.object({ sha: z.string().regex(/^[0-9a-f]{40}$/) });

export type Ruleset = z.infer<typeof rulesetSchema>;

/** The tiers with an outbound checklist. Tier 0 repos stay private. */
export const TIERS = [1, 2, 3, 4] as const;
export type Tier = (typeof TIERS)[number];

export interface TierRules {
  rules: Ruleset["rules"];
  /** The official checklist template, byte for byte. */
  checklist: string;
  /** `repo-scaffolder@<first 12 of the synced commit>` */
  rulesVersion: string;
}

// The same relative path works from src/rules/ and dist/rules/, and so from
// an npm install too.
export const RULES_DIR = new URL("../../rules/", import.meta.url);

function readRulesFile(path: string): string {
  return readFileSync(new URL(path, RULES_DIR), "utf8");
}

function parseRulesFile<T>(path: string, schema: z.ZodType<T>): T {
  const result = schema.safeParse(JSON.parse(readRulesFile(path)));
  if (!result.success) {
    throw new Error(
      `rules/${path} isn't valid for this version of outbounder:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}

export function loadTierRules(tier: Tier): TierRules {
  const { rules } = parseRulesFile(`tier${tier}/repolinter.json`, rulesetSchema);
  const { sha } = parseRulesFile("SOURCE.json", sourceSchema);
  return {
    rules,
    checklist: readRulesFile(`tier${tier}/checklist.md`),
    rulesVersion: `repo-scaffolder@${sha.slice(0, 12)}`,
  };
}
