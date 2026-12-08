import { readFileSync } from "node:fs";
import { RULES_DIR } from "../rules/load.ts";

/**
 * One of outbounder's own detection rules. The same pattern runs in gitleaks
 * (Go RE2) and in JavaScript, so it must use only syntax both accept: no
 * lookarounds, no named groups, and no inline flags.
 */
export interface ToolRule {
  id: string;
  description: string;
  pattern: string;
  caseInsensitive: boolean;
  /** The capture group holding the value to report. */
  secretGroup: number;
  /** gitleaks only looks at text that contains one of these, when given. */
  keywords?: readonly string[];
}

/** The rule as a JavaScript RegExp, for passes that don't go through gitleaks. */
export function toolRuleRegExp(rule: ToolRule): RegExp {
  return new RegExp(rule.pattern, rule.caseInsensitive ? "gi" : "g");
}

/**
 * The CMS rules with each ID prefixed `cms-`. Two of them share IDs with
 * gitleaks' built-in rules (`private-key`, `github-pat`), and a custom rule
 * with a built-in ID replaces the stronger built-in one instead of adding to
 * it (BUILD_PLAN D5).
 */
export function prefixCmsRules(toml: string): string {
  // Top-level keys (title, version) would land inside outbounder's [extend].
  const rules = toml.slice(Math.max(0, toml.indexOf("[[rules]]")));
  let renamed = 0;
  const prefixed = rules.replace(/^id = "([^"]+)"$/gm, (_line, id: string) => {
    renamed++;
    return `id = "cms-${id}"`;
  });
  // A rule written another way would keep its ID and quietly replace a
  // built-in rule, so a changed layout has to fail loudly.
  const count = rules.match(/^\[\[rules\]\]$/gm)?.length ?? 0;
  if (renamed !== count) {
    throw new Error(
      `Internal error: rules/cms-gitleaks.toml has ${count} rules, but outbounder could rename only ${renamed} of them.`,
    );
  }
  return prefixed;
}

function emitToolRule(rule: ToolRule): string {
  if (rule.pattern.includes("'''")) {
    throw new Error(
      `Internal error: the pattern of ${rule.id} can't be written as TOML.`,
    );
  }
  const lines = [
    "[[rules]]",
    `id = ${JSON.stringify(rule.id)}`,
    `description = ${JSON.stringify(rule.description)}`,
    `regex = '''${rule.caseInsensitive ? "(?i)" : ""}${rule.pattern}'''`,
    `secretGroup = ${rule.secretGroup}`,
  ];
  if (rule.keywords !== undefined) {
    lines.push(
      `keywords = [${rule.keywords.map((k) => JSON.stringify(k)).join(", ")}]`,
    );
  }
  return lines.join("\n");
}

/** The gitleaks config: every built-in rule, the CMS rules, and outbounder's own. */
export function gitleaksConfig(
  cmsToml: string,
  toolRules: readonly ToolRule[],
): string {
  return (
    [
      'title = "outbounder"',
      "[extend]\nuseDefault = true",
      prefixCmsRules(cmsToml).trim(),
      ...toolRules.map(emitToolRule),
    ].join("\n\n") + "\n"
  );
}

export function readCmsGitleaksRules(): string {
  return readFileSync(new URL("cms-gitleaks.toml", RULES_DIR), "utf8");
}
