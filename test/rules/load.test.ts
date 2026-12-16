import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../../src/core/canonical.ts";
import {
  loadTierRules,
  RULES_DIR,
  rulesetSchema,
  TIERS,
} from "../../src/rules/load.ts";

const contents = {
  type: "file-contents",
  options: {
    globsAll: ["README.md"],
    content: "Core Team",
    flags: "i",
    "file-name": "README.md",
    "file-content": "## Core Team\n",
  },
};

const withRule = (rule: unknown) => ({
  rules: { "some-rule": { level: "error", rule } },
});

describe("rulesetSchema", () => {
  it("accepts a file-contents rule", () => {
    expect(rulesetSchema.safeParse(withRule(contents)).success).toBe(true);
  });

  it.each([
    ["an unknown rule type", { type: "license-detectable-by-licensee" }],
    [
      "an unknown option",
      {
        ...contents,
        options: { ...contents.options, "fail-on-non-existent": true },
      },
    ],
  ])("rejects %s", (_, rule) => {
    expect(rulesetSchema.safeParse(withRule(rule)).success).toBe(false);
  });
});

describe("loadTierRules", () => {
  it.each(TIERS)("loads Tier %i with its own checklist", (tier) => {
    const { checklist, rulesVersion } = loadTierRules(tier);
    expect(checklist).toContain(`## Tier ${tier}:`);
    expect(rulesVersion).toMatch(/^repo-scaffolder@[0-9a-f]{12}$/);
  });

  it.each([
    [1, "readme-contains-core-team", "error"],
    [1, "readme-contains-project-vision", "off"],
    [1, "security-file-exists", "error"],
    [2, "code-of-conduct-file-exists", "error"],
    [3, "governance-file-exists", "warning"],
    [4, "governance-file-exists", "error"],
    [4, "readme-contains-agency-mission", "off"],
  ] as const)("Tier %i has %s at level %s", (tier, id, level) => {
    expect(loadTierRules(tier).rules[id]?.level).toBe(level);
  });

  it("matches the hashes in rules/SOURCE.json (rerun `npm run sync-rules` instead of editing rules/)", () => {
    const source = JSON.parse(
      readFileSync(new URL("SOURCE.json", RULES_DIR), "utf8"),
    ) as { files: Record<string, string> };
    for (const [path, hash] of Object.entries(source.files)) {
      expect(sha256Hex(readFileSync(new URL(path, RULES_DIR))), path).toBe(
        hash,
      );
    }
  });
});
