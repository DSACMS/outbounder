import { describe, expect, it } from "vitest";
import { analyzeSection, legacyMatch } from "../../src/hygiene/markdown.ts";
import { SPEC_README } from "../helpers/spec-example.ts";

describe("analyzeSection on the SPEC §4 example", () => {
  it.each([
    [
      "About the Project",
      { verdict: "empty", heading: "About the Project", line: 4 },
    ],
    ["Core Team", { verdict: "commented_out", heading: "Core Team", line: 8 }],
    [
      "Feedback",
      {
        verdict: "placeholder",
        heading: "Feedback",
        line: 12,
        tokens: ["{contact_email}"],
      },
    ],
    ["Community", { verdict: "missing" }],
  ])("%s", (section, expected) => {
    const pattern = new RegExp(section, "i");
    expect(analyzeSection(SPEC_README, pattern)).toEqual({
      ...expected,
      warnings: [],
    });
    expect(legacyMatch(SPEC_README, pattern)).toBe(true);
  });
});

describe("analyzeSection", () => {
  const verdictOf = (markdown: string, section: string): string =>
    analyzeSection(markdown, new RegExp(section, "i")).verdict;

  it.each([
    [
      "a setext heading",
      "Core Team",
      "Core Team\n---------\nAlice and Bob.\n",
      "ok",
    ],
    [
      "a heading inside a code block",
      "Core Team",
      "```\n## Core Team\n```\n",
      "missing",
    ],
    [
      "a section with only subsections",
      "Policies",
      "## Policies\n### Open Source Policy\nWe follow it.\n",
      "ok",
    ],
    [
      "a section that ends at the next heading of the same level",
      "Core Team",
      "## Core Team\n## Feedback\nWrite to us.\n",
      "empty",
    ],
    [
      "TODO in inline code",
      "Core Team",
      "## Core Team\nRun `make TODO` first.\n",
      "ok",
    ],
    [
      "TODO in a code block",
      "Core Team",
      "## Core Team\n```\n# TODO\n```\n",
      "ok",
    ],
    [
      "TODO in prose",
      "Core Team",
      "## Core Team\nTODO: add names.\n",
      "placeholder",
    ],
    [
      "the word todo in lowercase",
      "Core Team",
      "## Core Team\nOur todo list.\n",
      "ok",
    ],
    [
      "a placeholder in link text",
      "Feedback",
      "## Feedback\n[{contact}](https://a.gov)\n",
      "placeholder",
    ],
    [
      "a placeholder in a link URL",
      "Feedback",
      "## Feedback\n[Email](https://a.gov/{x})\n",
      "ok",
    ],
    [
      "a placeholder in an autolink",
      "SBOM",
      "## SBOM\nSee https://github.com/{org}/{repo}.\n",
      "ok",
    ],
    [
      "a placeholder with parentheses",
      "Feedback",
      "## Feedback\nManaged by {responsible organization(s)}.\n",
      "placeholder",
    ],
    [
      "a cookiecutter variable",
      "Feedback",
      "## Feedback\nAsk {{ cookiecutter.project_org }}.\n",
      "placeholder",
    ],
    [
      "an image-only section",
      "Core Team",
      "## Core Team\n![Team photo](team.png)\n",
      "ok",
    ],
    [
      "a commented-out heading on one line",
      "Core Team",
      "<!-- ## Core Team -->\n",
      "commented_out",
    ],
  ])("%s", (_, section, markdown, verdict) => {
    expect(verdictOf(markdown, section)).toBe(verdict);
  });

  it("names a heading commented out on one line without the comment's end", () => {
    expect(analyzeSection("<!-- ## Core Team -->\n", /Core Team/)).toEqual({
      verdict: "commented_out",
      heading: "Core Team",
      line: 1,
      warnings: [],
    });
  });

  it("is ok when any one of several matching headings is ok", () => {
    const markdown = "## Core Team\n\n## Core Team\nAlice.\n";
    expect(verdictOf(markdown, "Core Team")).toBe("ok");
  });

  it("returns every distinct token, sorted", () => {
    const markdown = "## Feedback\nTODO {b} and {a} and {b}.\n";
    expect(analyzeSection(markdown, /Feedback/).tokens).toEqual([
      "TODO",
      "{a}",
      "{b}",
    ]);
  });

  it("warns about an unclosed comment, which hides the rest of the file", () => {
    const markdown = "# Title\n\n<!-- draft\n\n## Core Team\nAlice.\n";
    expect(analyzeSection(markdown, /Core Team/)).toEqual({
      verdict: "commented_out",
      heading: "Core Team",
      line: 5,
      warnings: [{ kind: "unclosed_comment", line: 3 }],
    });
  });

  // The DSACMS README template opens a second comment inside the first
  // (docs/LESSONS_LEARNED.md). The first `-->` closes both.
  it("closes a comment at its first --> even when a second <!-- is inside", () => {
    const markdown = [
      "<!--",
      "## Governance",
      "Text.",
      "<!--",
      "## Feedback",
      "Text.",
      "-->",
      "## Glossary",
      "Terms are in GLOSSARY.md.",
      "-->",
      "",
    ].join("\n");
    expect(analyzeSection(markdown, /Feedback/)).toMatchObject({
      verdict: "commented_out",
      warnings: [],
    });
    expect(analyzeSection(markdown, /Glossary/).verdict).toBe("ok");
  });
});
