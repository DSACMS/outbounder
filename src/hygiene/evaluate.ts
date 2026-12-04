import picomatch from "picomatch";
import type { CheckInput } from "../core/report.ts";
import type { Fix, Level } from "../core/types.ts";
import type { Repo } from "../git/repo.ts";
import { listHeadFiles, readHeadFile } from "../git/repo.ts";
import type { Ruleset } from "../rules/load.ts";
import type { SectionResult } from "./markdown.ts";
import { analyzeSection, legacyMatch } from "./markdown.ts";

export type Rule = Ruleset["rules"][string]["rule"];
export type ContentsRule = Extract<Rule, { type: "file-contents" }>;
type ExistenceRule = Extract<Rule, { type: "file-existence" }>;

const LEVELS: Record<"error" | "warning", Level> = {
  error: "blocking",
  warning: "warning",
};

export interface ActiveRule {
  /** `hygiene.<rule-id>` */
  checkId: string;
  title: string;
  level: Level;
  rule: Rule;
}

/** The rules that aren't off, each with the check it becomes. */
export function activeRules(rules: Ruleset["rules"]): ActiveRule[] {
  return Object.entries(rules).flatMap(([id, { level, rule }]) =>
    level === "off"
      ? []
      : [
          {
            checkId: `hygiene.${id}`,
            title: titleOf(rule),
            level: LEVELS[level],
            rule,
          },
        ],
  );
}

/** The section pattern of a file-contents rule. */
export function rulePattern(rule: ContentsRule): RegExp {
  // Rules are vendored and synced, so a g or y flag would only creep in
  // upstream. Either one makes RegExp.test stateful.
  return new RegExp(
    rule.options.content,
    (rule.options.flags ?? "").replace(/[gy]/g, ""),
  );
}

type Outcome = Pick<CheckInput, "status" | "message" | "fix" | "legacy">;

function passed(legacyPass: boolean): Outcome {
  return {
    status: "pass",
    message: null,
    fix: null,
    legacy: { verdict: legacyPass ? "pass" : "fail" },
  };
}

function failed(message: string, fix: Fix, legacyPass: boolean): Outcome {
  return {
    status: "fail",
    message,
    fix,
    legacy: { verdict: legacyPass ? "pass" : "fail" },
  };
}

/** The template text a fix offers, or null when the rule has none. */
function snippetOf(rule: Rule): string | null {
  const text = rule.options["file-content"].trim();
  return text === "" ? null : `${text}\n`;
}

/**
 * The heading the rule's template adds, like `### Open Source Policy`.
 * Falls back to `## <content>` when the template has no heading.
 */
function templateHeading(rule: ContentsRule): { line: string; text: string } {
  const match = /^(#{1,6})[ \t]+(.+?)[ \t]*$/m.exec(
    rule.options["file-content"],
  );
  const text = match?.[2] ?? rule.options.content;
  return { line: `${match?.[1] ?? "##"} ${text}`, text };
}

function isMarkdown(path: string): boolean {
  return path.toLowerCase().endsWith(".md");
}

function titleOf(rule: Rule): string {
  const name = rule.options["file-name"];
  if (rule.type === "file-existence") return `${name} exists`;
  if (isMarkdown(name)) {
    const { text } = templateHeading(rule);
    return `${name} has ${/^[aeiou]/i.test(text) ? "an" : "a"} ${text} section`;
  }
  return `${name} includes "${rule.options.content}"`;
}

function checkExistence(
  rule: ExistenceRule,
  files: readonly string[],
): Outcome {
  const match = picomatch(rule.options.globsAny, {
    nocase: rule.options.nocase ?? false,
  });
  if (files.some((path) => match(path))) return passed(true);
  const name = rule.options["file-name"];
  const snippet = snippetOf(rule);
  return failed(
    `${name} is missing.`,
    {
      summary: `Create ${name}.`,
      steps: [
        `Create ${name} at the top of the repo.`,
        ...(snippet
          ? [
              "Start from the template below, and replace the template text with details about this project.",
            ]
          : []),
      ],
      file: name,
      snippet,
    },
    false,
  );
}

/** Turns a section verdict that isn't ok into a message and fix. */
function describeSection(
  rule: ContentsRule,
  path: string,
  section: SectionResult,
): { message: string; fix: Fix } {
  const name = section.heading ?? templateHeading(rule).text;
  const at = section.line === undefined ? "" : ` (line ${section.line})`;
  const unclosed = section.warnings[0];
  const note = unclosed
    ? ` ${path} has a comment that starts on line ${unclosed.line} and never ends, so readers can't see anything after it.`
    : "";
  const closeStep = unclosed
    ? [`Close the comment that starts on line ${unclosed.line} with \`-->\`.`]
    : [];
  const fix = (
    summary: string,
    steps: string[],
    snippet: string | null,
  ): Fix => ({
    summary,
    steps: [...closeStep, ...steps],
    file: path,
    snippet,
  });

  switch (section.verdict) {
    case "missing": {
      const heading = templateHeading(rule).line;
      return {
        message: `Add a \`${heading}\` section to ${path}.${note}`,
        fix: fix(
          `Add a \`${heading}\` section to ${path}.`,
          [
            `Add the section below to ${path}, and replace any template text with details about this project.`,
          ],
          snippetOf(rule),
        ),
      };
    }
    case "commented_out":
      return {
        message: `The ${name} section is inside a comment, so readers can't see it. Move it out of the comment and fill it in.${note}`,
        fix: fix(
          `Move the ${name} section out of the comment in ${path}.`,
          [
            `In ${path}, move the ${name} section${at} out of the comment it's in.`,
            "Fill it in with details about this project.",
          ],
          null,
        ),
      };
    case "empty":
      return {
        message: `The ${name} section has a heading but nothing under it.${note}`,
        fix: fix(
          `Fill in the ${name} section in ${path}.`,
          [
            `In ${path}, write the ${name} section under its heading${at}. The template below says what belongs there.`,
          ],
          snippetOf(rule),
        ),
      };
    case "placeholder": {
      const tokens = (section.tokens ?? []).map((t) => `\`${t}\``).join(", ");
      return {
        message: `Replace the template text in the ${name} section: ${tokens}.${note}`,
        fix: fix(
          `Replace the template text in the ${name} section of ${path}.`,
          [
            `In ${path}, replace ${tokens} in the ${name} section${at} with details about this project.`,
          ],
          null,
        ),
      };
    }
    case "ok":
      throw new Error("Internal error: an ok section has nothing to fix.");
  }
}

interface Doc {
  path: string;
  text: string;
}

function checkContents(rule: ContentsRule, docs: readonly Doc[]): Outcome {
  const name = rule.options["file-name"];
  if (docs.length === 0) {
    // repolinter passed this case, so the legacy verdict is pass.
    return failed(
      `${name} is missing.`,
      {
        summary: `Create ${name}.`,
        steps: [
          `Create ${name} at the top of the repo, with the section below.`,
        ],
        file: name,
        snippet: snippetOf(rule),
      },
      true,
    );
  }

  const pattern = rulePattern(rule);
  const legacyPass = docs.every(({ text }) => legacyMatch(text, pattern));
  for (const { path, text } of docs) {
    if (!isMarkdown(path)) {
      if (pattern.test(text)) continue;
      return failed(
        `${path} doesn't include the text "${rule.options.content}".`,
        {
          summary: `Add the expected text to ${path}.`,
          steps: [
            `Make sure ${path} has the text below, with the template text replaced.`,
          ],
          file: path,
          snippet: snippetOf(rule),
        },
        legacyPass,
      );
    }
    const section = analyzeSection(text, pattern);
    if (section.verdict === "ok") continue;
    const { message, fix } = describeSection(rule, path, section);
    return failed(message, fix, legacyPass);
  }
  return passed(legacyPass);
}

/**
 * Evaluates every tier rule that isn't off against the files at HEAD and
 * returns one `hygiene.<rule-id>` check per rule.
 */
export async function evaluateHygiene(
  repo: Repo,
  rules: Ruleset["rules"],
): Promise<CheckInput[]> {
  const files = await listHeadFiles(repo);
  // TextDecoder drops a leading BOM, so it can't hide the first heading.
  const decoder = new TextDecoder("utf-8");
  const texts = new Map<string, string>();
  const read = async (path: string): Promise<Doc> => {
    let text = texts.get(path);
    if (text === undefined) {
      text = decoder.decode(await readHeadFile(repo, path));
      texts.set(path, text);
    }
    return { path, text };
  };

  const checks: CheckInput[] = [];
  for (const { checkId, title, level, rule } of activeRules(rules)) {
    let outcome: Outcome;
    if (rule.type === "file-existence") {
      outcome = checkExistence(rule, files);
    } else {
      const match = picomatch(rule.options.globsAll);
      const docs: Doc[] = [];
      for (const path of files.filter((p) => match(p)))
        docs.push(await read(path));
      outcome = checkContents(rule, docs);
    }
    checks.push({
      id: checkId,
      section: "hygiene",
      title,
      level,
      ...outcome,
      override: null,
    });
  }
  return checks;
}
