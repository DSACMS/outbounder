import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../../src/core/canonical.ts";
import {
  loadTierRules,
  RULES_DIR,
  rulesetSchema,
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

describe("loadTierRules(1)", () => {
  const tier1 = loadTierRules(1);

  it.each([
    ["readme-contains-core-team", "error"],
    ["readme-contains-project-vision", "off"],
    ["security-file-exists", "error"],
  ])("has %s at level %s", (id, level) => {
    expect(tier1.rules[id]?.level).toBe(level);
  });

  it("includes the checklist template and the rules version", () => {
    expect(tier1.checklist).toContain("## Tier 1: One-Time Release");
    expect(tier1.rulesVersion).toMatch(/^repo-scaffolder@[0-9a-f]{12}$/);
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
