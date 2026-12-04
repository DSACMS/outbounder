import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { toString } from "mdast-util-to-string";
import { gfm } from "micromark-extension-gfm";
import { compareCodePoints } from "../core/sort.ts";

/** The parts of an mdast node this file reads. mdast nodes fit this shape. */
interface Node {
  type: string;
  value?: string;
  url?: string;
  alt?: string | null;
  depth?: number;
  children?: Node[];
  position?: { start: { line: number } };
}

export type SectionVerdict =
  "ok" | "missing" | "commented_out" | "empty" | "placeholder";

/** A problem with the whole file that a reader would notice. */
export interface FileWarning {
  kind: "unclosed_comment";
  line: number;
}

export interface SectionResult {
  verdict: SectionVerdict;
  /** The matching heading's text, or the commented-out heading line's text. */
  heading?: string;
  line?: number;
  /** Template text found in the section, deduplicated and sorted. */
  tokens?: string[];
  warnings: FileWarning[];
}

const PLACEHOLDERS = [
  // BUILD_PLAN's pattern plus parentheses, which the Codeowners template
  // uses in `{responsible organization(s)}`.
  /\{[A-Za-z][A-Za-z0-9_ .()-]*\}/g,
  /\{\{\s*cookiecutter\.[^}]*\}\}/g,
  /\bTODO\b/g,
];

/** A heading line inside a comment, like `## Core Team` or `<!-- ## Core Team -->`. */
const COMMENTED_HEADING =
  /^\s*(?:<!--+\s*)?#{1,6}\s+(.*?)(?:\s+#+)?\s*(?:-->)?\s*$/;

function parse(markdown: string): Node[] {
  return fromMarkdown(markdown, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  }).children;
}

function isComment(node: Node): boolean {
  return node.type === "html" && (node.value ?? "").startsWith("<!--");
}

function lineOf(node: Node): number {
  return node.position?.start.line ?? 1;
}

/**
 * The text a reader sees (`all`) and the part of it that's prose (`prose`):
 * not code and not a URL, which is where template text counts.
 */
function visibleText(nodes: readonly Node[]): {
  all: string[];
  prose: string[];
} {
  const all: string[] = [];
  const prose: string[] = [];
  const walk = (node: Node): void => {
    if (isComment(node)) return;
    if (node.type === "text") {
      all.push(node.value ?? "");
      prose.push(node.value ?? "");
      return;
    }
    if (node.type === "link" && node.url !== undefined) {
      // An autolink's text is its URL, so it doesn't count as prose.
      const text = toString(node);
      if ([text, `http://${text}`, `mailto:${text}`].includes(node.url)) {
        all.push(text);
        return;
      }
    }
    if (node.children) {
      node.children.forEach(walk);
      return;
    }
    if (node.type === "image") all.push(node.alt ?? "");
    else if (node.value !== undefined) all.push(node.value);
  };
  nodes.forEach(walk);
  return { all, prose };
}

function placeholderTokens(prose: readonly string[]): string[] {
  const tokens = new Set<string>();
  for (const text of prose) {
    for (const pattern of PLACEHOLDERS) {
      for (const match of text.matchAll(pattern)) tokens.add(match[0]);
    }
  }
  return [...tokens].sort(compareCodePoints);
}

function unclosedComments(nodes: readonly Node[]): FileWarning[] {
  const warnings: FileWarning[] = [];
  const walk = (node: Node): void => {
    // A comment block runs to the line with `-->`, or to the end of the file
    // when there isn't one, which hides everything after it from readers.
    if (isComment(node) && !(node.value ?? "").includes("-->")) {
      warnings.push({ kind: "unclosed_comment", line: lineOf(node) });
    }
    node.children?.forEach(walk);
  };
  nodes.forEach(walk);
  return warnings;
}

/** The nodes under heading `index`, up to the next heading of the same or higher level. */
function sectionBody(children: readonly Node[], heading: Node): Node[] {
  const body: Node[] = [];
  for (const node of children.slice(children.indexOf(heading) + 1)) {
    if (node.type === "heading" && (node.depth ?? 0) <= (heading.depth ?? 0)) {
      break;
    }
    body.push(node);
  }
  return body;
}

type Judgement = Omit<SectionResult, "warnings">;

function judgeSection(children: readonly Node[], heading: Node): Judgement {
  const base = { heading: toString(heading), line: lineOf(heading) };
  const { all, prose } = visibleText(sectionBody(children, heading));
  if (all.join("").trim() === "") return { verdict: "empty", ...base };
  const tokens = placeholderTokens(prose);
  if (tokens.length > 0) return { verdict: "placeholder", ...base, tokens };
  return { verdict: "ok", ...base };
}

function findCommentedHeading(
  children: readonly Node[],
  pattern: RegExp,
): Judgement | null {
  for (const node of children) {
    if (!isComment(node)) continue;
    const lines = (node.value ?? "").split("\n");
    for (const [offset, line] of lines.entries()) {
      const text = COMMENTED_HEADING.exec(line)?.[1];
      if (text !== undefined && pattern.test(text)) {
        return {
          verdict: "commented_out",
          heading: text,
          line: lineOf(node) + offset,
        };
      }
    }
  }
  return null;
}

/**
 * Decides whether a section is really there and really filled in
 * (SPEC §4). Only top-level headings count, so a heading in a code block,
 * list or quote doesn't. `pattern` must not have the g or y flag.
 */
export function analyzeSection(
  markdown: string,
  pattern: RegExp,
): SectionResult {
  const children = parse(markdown);
  const warnings = unclosedComments(children);
  const judged = children
    .filter((node) => node.type === "heading" && pattern.test(toString(node)))
    .map((heading) => judgeSection(children, heading));
  const [first] = judged;
  if (first === undefined) {
    const commented = findCommentedHeading(children, pattern);
    return { ...(commented ?? { verdict: "missing" }), warnings };
  }
  const result = judged.find((r) => r.verdict === "ok") ?? first;
  return { ...result, warnings };
}

/** What repolinter did: the pattern appears anywhere in the file. */
export function legacyMatch(raw: string, pattern: RegExp): boolean {
  return pattern.test(raw);
}
