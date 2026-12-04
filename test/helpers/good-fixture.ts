import { activeRules } from "../../src/hygiene/evaluate.ts";
import { loadTierRules } from "../../src/rules/load.ts";
import type { FixtureRepo } from "./fixture-repo.ts";
import { createFixtureRepo } from "./fixture-repo.ts";

const FILLER = "This part is filled in with details about the project.";

/** A rule's template text with comments removed and template text filled in. */
function filledIn(template: string, fallbackHeading: string | null): string {
  const text = template
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\{\{\s*cookiecutter\.[^}]*\}\}/g, "example")
    .replace(/\{[A-Za-z][A-Za-z0-9_ .()-]*\}/g, "Example")
    .trim();
  const heading =
    /^#{1,6} /m.test(text) || fallbackHeading === null
      ? ""
      : `## ${fallbackHeading}\n`;
  return `${heading}${text}\n\n${FILLER}\n`;
}

/**
 * The files of a fully compliant Tier 1 repo, built from the rules' own
 * templates so it keeps up when the rules change. Later chunks add to it so
 * it always stays clear.
 */
export function goodFixtureFiles(): Record<string, string> {
  const files: Record<string, string> = {};
  // Existence templates (the file's title) come first, so sections follow them.
  const rules = activeRules(loadTierRules(1).rules).sort(
    (a, b) =>
      Number(a.rule.type === "file-contents") -
      Number(b.rule.type === "file-contents"),
  );
  for (const { rule } of rules) {
    const name = rule.options["file-name"];
    const template = rule.options["file-content"];
    const heading = rule.type === "file-contents" ? rule.options.content : null;
    files[name] ??= "";
    if (heading === null && template.trim() === "") continue;
    files[name] += `${filledIn(template, heading)}\n`;
  }
  return files;
}

export function createGoodFixture(): Promise<FixtureRepo> {
  return createFixtureRepo({
    commits: [
      { id: "a", message: "Add the project files", files: goodFixtureFiles() },
    ],
    branches: { main: "a" },
    checkout: { branch: "main" },
  });
}
