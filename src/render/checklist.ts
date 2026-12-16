import { counted, formatCount } from "../core/format.ts";
import type {
  CheckResult,
  ChecklistSectionId,
  DecisionEntry,
  Finding,
  FindingLocation,
  Report,
  SectionId,
  Status,
} from "../core/types.ts";
import { SECTION_IDS } from "../core/types.ts";
import { HISTORY_CHECKS } from "../history/checks.ts";
import type { Rule } from "../hygiene/evaluate.ts";
import { activeRules, rulePattern } from "../hygiene/evaluate.ts";
import type { Ruleset } from "../rules/load.ts";
import { PINNED_GITLEAKS_VERSION } from "../tools/gitleaks.ts";
import { hasMarkers, replaceBlocks, wrapBlock } from "./markers.ts";

/** Checklist headings, as written in the tier templates. */
const SECTION_HEADINGS: Record<ChecklistSectionId, string> = {
  prerequisites: "Prerequisites",
  benefits: "State the Benefits of Open Sourcing the Project",
  risks: "State the Risks of Open Sourcing the Project",
  questions: "Questions",
  "code-review": "Code Review",
  "code-analysis": "Code Analysis",
  licensing: "Review Licensing",
  "commit-history": "Review Commit History",
  hygiene: "Review Repository Hygiene",
  metadata: "Review Project Metadata",
  "repository-details": "Review Repository Details",
  "openssf-scorecard": "Review OpenSSF Scorecard",
  "additional-notes": "Additional Notes & Questions",
  "sign-off":
    "Sign off on risk acceptance of open-sourcing the software product",
  "flipping-the-switch": "Flipping the Switch: Making the Repository Public",
  tracking: "Tracking (under Flipping the Switch)",
};

export const STATUS_LABELS: Record<Status, string> = {
  pass: "Pass",
  fail: "Fail",
  needs_person: "Needs a person",
  couldnt_check: "Couldn't check",
};

export const STATUS_ICONS: Record<Status, string> = {
  pass: "✅",
  fail: "❌",
  needs_person: "🔎",
  couldnt_check: "⚠️",
};

const TIER_HEADING = /^## Tier \d+:/;
const PLACEHOLDER = "_Insert Review Here_";
const TRACKING_ITEM = "**Add a completed code.json file to the repository**";

/** Where the tool's blocks go in the template, by line index. */
interface Layout {
  lines: string[];
  summaryAfter: number;
  reviewContent: { from: number; to: number };
  results: Map<SectionId, number>;
  /** The Tracking checkbox line, when `tracking` is covered. */
  tracking: number | null;
}

/** Whether the template has this section's `###` heading. */
export function hasSection(template: string, id: ChecklistSectionId): boolean {
  return template.split("\n").includes(`### ${SECTION_HEADINGS[id]}`);
}

function findLine(
  lines: readonly string[],
  test: (line: string) => boolean,
  from: number,
  to: number,
  what: string,
): number {
  for (let i = from; i < to; i++) {
    if (test(lines[i] ?? "")) return i;
  }
  // The template is vendored, so this only happens after a rules sync
  // changed its shape.
  throw new Error(`Internal error: the checklist template has no ${what}.`);
}

function layoutOf(template: string, sections: readonly SectionId[]): Layout {
  const lines = template.split("\n");
  const sectionRange = (
    id: ChecklistSectionId,
  ): { start: number; end: number } => {
    const heading = `### ${SECTION_HEADINGS[id]}`;
    const start = findLine(
      lines,
      (l) => l === heading,
      0,
      lines.length,
      `"${heading}" heading`,
    );
    let end = start + 1;
    while (end < lines.length && !/^#{1,3} /.test(lines[end] ?? "")) end++;
    return { start, end };
  };
  const subsection = (
    start: number,
    end: number,
    name: string,
  ): { from: number; to: number } => {
    const heading = findLine(
      lines,
      (l) => l.trim() === `#### ${name}`,
      start,
      end,
      `"#### ${name}" heading`,
    );
    let to = heading + 1;
    while (to < end && !(lines[to] ?? "").startsWith("#### ")) to++;
    return { from: heading + 1, to };
  };

  const results = new Map<SectionId, number>();
  // Tracking is a checkbox, not a Results block.
  for (const id of sections.filter((s) => s !== "tracking")) {
    const { start, end } = sectionRange(id);
    const { from, to } = subsection(start, end, "Results");
    results.set(
      id,
      findLine(
        lines,
        (l) => l.trim() === PLACEHOLDER,
        from,
        to,
        `${PLACEHOLDER} line in ${id}`,
      ),
    );
  }
  const hygiene = sectionRange("hygiene");
  const flipping = sectionRange("flipping-the-switch");
  return {
    lines,
    summaryAfter: findLine(
      lines,
      (l) => TIER_HEADING.test(l),
      0,
      lines.length,
      "tier heading",
    ),
    reviewContent: subsection(hygiene.start, hygiene.end, "Review Content"),
    results,
    tracking: sections.includes("tracking")
      ? findLine(
          lines,
          (l) => l.trim() === `- [ ] ${TRACKING_ITEM}`,
          flipping.start,
          flipping.end,
          "Tracking code.json item",
        )
      : null,
  };
}

function codeFence(snippet: string): string {
  const longest = Math.max(
    0,
    ...[...snippet.matchAll(/`+/g)].map((m) => m[0].length),
  );
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}markdown\n${snippet.trimEnd()}\n${fence}`;
}

/** Inline code that stays intact whatever backticks or line breaks the text has. */
function inlineCode(text: string): string {
  const flat = text.replace(/\s+/g, " ");
  const longest = Math.max(
    0,
    ...[...flat.matchAll(/`+/g)].map((m) => m[0].length),
  );
  const fence = "`".repeat(longest + 1);
  const pad = flat.startsWith("`") || flat.endsWith("`") ? " " : "";
  return `${fence}${pad}${flat}${pad}${fence}`;
}

const LOCATION_LABELS: Record<FindingLocation, string> = {
  head: "still in the current files",
  history_only: "in the history only",
  pr_ref_only: "only in an old pull request",
};

/** The most findings listed under one check; report.json has them all. */
const MAX_FINDINGS = 25;

function findingLine(finding: Finding): string {
  let where = `${inlineCode(finding.path)}${finding.line === null ? "" : ` line ${formatCount(finding.line)}`}`;
  if (finding.path === "") {
    where =
      finding.check === "history.emails"
        ? "commit author or committer"
        : "commit message";
  }
  const parts = [
    `\`${finding.id}\` ${where}, commit \`${finding.commit.slice(0, 12)}\` (${LOCATION_LABELS[finding.location]})`,
  ];
  if (finding.host !== null) parts.push(`host ${inlineCode(finding.host)}`);
  if (finding.preview !== null) parts.push(inlineCode(finding.preview));
  return parts.join(" · ");
}

/** A bullet list of at most MAX_FINDINGS items; report.json has them all. */
function cappedList(items: readonly string[]): string {
  const lines = items.slice(0, MAX_FINDINGS).map((item) => `- ${item}`);
  if (items.length > MAX_FINDINGS) {
    lines.push(
      `- …and ${formatCount(items.length - MAX_FINDINGS)} more. report.json lists them all.`,
    );
  }
  return lines.join("\n");
}

function legacyNote(check: CheckResult): string | null {
  if (check.legacy === null) return null;
  return `repolinter said: ${check.legacy.verdict === "pass" ? "Pass" : "Fail"}`;
}

/** A person's text on one line, so it can't break the list it's in. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ");
}

/** For example "Pass (overridden by Jane Doe: Repo moves at outbound)". */
function statusText(check: CheckResult): string {
  const label = STATUS_LABELS[check.status];
  if (check.override === null) return label;
  return `${label} (overridden by ${oneLine(check.override.by)}: ${oneLine(check.override.reason)})`;
}

function checkLine(check: CheckResult): string {
  return `${STATUS_ICONS[check.status]} **${check.title}**: ${statusText(check)} (\`${check.id}\`)`;
}

function renderProblem(
  check: CheckResult,
  findingsById: ReadonlyMap<string, Finding>,
): string {
  const parts = [checkLine(check)];
  if (check.message !== null) parts.push(check.message);
  const findings = check.findings
    .flatMap((id) => findingsById.get(id) ?? [])
    .filter((f) => f.dismissed === null);
  if (findings.length > 0) parts.push(cappedList(findings.map(findingLine)));
  if (check.fix !== null) {
    if (check.fix.steps.length > 0) {
      parts.push(
        check.fix.steps.map((step, i) => `${i + 1}. ${step}`).join("\n"),
      );
    }
    if (check.fix.snippet !== null) parts.push(codeFence(check.fix.snippet));
  }
  const legacy = legacyNote(check);
  if (legacy !== null) parts.push(`_${legacy}_`);
  return parts.join("\n\n");
}

function renderPassed(check: CheckResult): string {
  const notes = [
    check.override && statusText(check),
    check.message,
    legacyNote(check),
  ].filter((n) => n !== null);
  return `- ${STATUS_ICONS.pass} ${check.title} (\`${check.id}\`)${notes.map((n) => ` · ${n}`).join("")}`;
}

const PROBLEM_GROUPS = [
  ["Blocking", "blocking"],
  ["Warnings", "warning"],
  ["For your information", "info"],
] as const;

function renderResults(
  checks: readonly CheckResult[],
  findingsById: ReadonlyMap<string, Finding>,
): string {
  const parts: string[] = [];
  for (const [label, level] of PROBLEM_GROUPS) {
    const group = checks.filter(
      (c) => c.level === level && c.status !== "pass",
    );
    if (group.length === 0) continue;
    parts.push(
      `**${label} (${formatCount(group.length)})**`,
      ...group.map((check) => renderProblem(check, findingsById)),
    );
  }
  const passed = checks.filter((c) => c.status === "pass");
  if (passed.length > 0) {
    parts.push(
      `**Passed (${formatCount(passed.length)})**`,
      passed.map(renderPassed).join("\n"),
    );
  }
  return parts.join("\n\n");
}

/** For example "Scanned 1,284 commits across 24 branches, 3 tags and 12 old pull requests." */
function coverageLine({ coverage }: Report): string {
  return `Scanned ${counted(coverage.commits, "commit", "commits")} across ${counted(coverage.branches, "branch", "branches")}, ${counted(coverage.tags, "tag", "tags")} and ${counted(coverage.pullRequestRefs, "old pull request", "old pull requests")}.`;
}

/** Every host the history scan found, grouped, below the commit-history checks. */
function hostsList({ hosts }: Report): string | null {
  if (hosts === null) return null;
  const times = (n: number) => counted(n, "time", "times");
  const parts = ["**Hosts found in the history**"];
  if (hosts.flagged.length > 0) {
    parts.push(
      "Flagged for a person to decide:",
      cappedList(
        hosts.flagged.map(
          (h) =>
            `${inlineCode(h.host)} · ${h.reason} · ${times(h.occurrences)}`,
        ),
      ),
    );
  }
  if (hosts.skim.length > 0) {
    parts.push(
      "Not flagged, but worth a quick skim in case any of them is internal:",
      cappedList(
        hosts.skim.map(
          (h) => `${inlineCode(h.host)} · ${times(h.occurrences)}`,
        ),
      ),
    );
  }
  parts.push(
    `${counted(hosts.ignored, "well-known public, local or example host was", "well-known public, local or example hosts were")} ignored.`,
  );
  return parts.join("\n\n");
}

/** The fix plan, as numbered steps with what each one covers. */
function fixPlan({ remediation }: Report): string | null {
  if (remediation === null) return null;
  const steps = remediation.steps.map((step, i) => {
    const details = step.details.slice(0, MAX_FINDINGS).map((d) => `   - ${d}`);
    if (step.details.length > MAX_FINDINGS) {
      details.push(
        `   - …and ${formatCount(step.details.length - MAX_FINDINGS)} more. report.json lists them all.`,
      );
    }
    return [`${i + 1}. ${step.summary}`, ...details].join("\n");
  });
  return [
    "**How to fix the history findings**",
    remediation.headline,
    steps.join("\n"),
  ].join("\n\n");
}

/** The Questions section's questions, and the checks that are evidence for each. */
const QUESTIONS = [
  {
    title: "Private information (PII or PHI)",
    checks: [HISTORY_CHECKS.pii.id, HISTORY_CHECKS.dataFiles.id],
    note: null,
  },
  {
    title: "CMS internal-only systems",
    checks: [HISTORY_CHECKS.internalHosts.id],
    note: "Hosts are only part of the answer: code can reach an internal system without naming its host.",
  },
  {
    title: "Keys or credentials",
    checks: [HISTORY_CHECKS.secrets.id, HISTORY_CHECKS.sensitiveFiles.id],
    note: null,
  },
] as const;

function questionsBlock(report: Report): string {
  const byId = new Map(report.checks.map((c) => [c.id, c]));
  const unresolved = new Set(
    report.findings.filter((f) => f.dismissed === null).map((f) => f.id),
  );
  const parts = [
    "outbounder can't answer these questions, but the history checks below are evidence for each one. Details are under Review Commit History.",
  ];
  for (const question of QUESTIONS) {
    const evidence = question.checks.flatMap((id) => {
      const check = byId.get(id);
      if (check === undefined) return [];
      const open = check.findings.filter((f) => unresolved.has(f)).length;
      const found =
        open > 0
          ? ` · ${counted(open, "unresolved finding", "unresolved findings")}`
          : "";
      return [`- ${checkLine(check)}${found}`];
    });
    parts.push(
      `**${question.title}**`,
      evidence.join("\n"),
      ...(question.note === null ? [] : [question.note]),
      "Answer: _to be filled in by a person._",
    );
  }
  return parts.join("\n\n");
}

function codeAnalysisIntro({ versions }: Report): string {
  const scanning =
    versions.gitleaks === null
      ? "Secret scanning didn't run, because gitleaks wasn't found."
      : `Secret scanning used gitleaks ${versions.gitleaks} with its built-in rules plus the CMS rules, over the history listed under Review Commit History.`;
  return `${scanning} This version doesn't run static analysis (such as CodeQL), so a person needs to do that part.`;
}

function versionsLine({ tool, versions }: Report): string {
  const gitleaks =
    versions.gitleaks &&
    `gitleaks ${versions.gitleaks}${versions.gitleaksPinned === false ? ` (tested with ${PINNED_GITLEAKS_VERSION})` : ""}`;
  return [
    `outbounder ${tool.version}`,
    `rules ${versions.rules}`,
    gitleaks,
    versions.codejsonCore && `codejson-core ${versions.codejsonCore}`,
    versions.linguist && `linguist-js ${versions.linguist}`,
    versions.publicSuffixList,
    versions.impoliteWords && `rude-word list ${versions.impoliteWords}`,
  ]
    .filter((part) => part !== null)
    .join(", ");
}

function byLine(entry: { by: string; reason: string }): string {
  return `by ${oneLine(entry.by)}: ${oneLine(entry.reason)}`;
}

function describeDecision(entry: DecisionEntry): string {
  switch (entry.kind) {
    case "false_positive":
      return entry.finding === null
        ? `False positive for rule ${inlineCode(entry.rule ?? "")} in ${inlineCode(entry.path ?? "")}, ${byLine(entry)}`
        : `False positive ${inlineCode(entry.finding)}, ${byLine(entry)}`;
    case "host":
      return `Host ${inlineCode(entry.host)} is ${entry.decision}, ${byLine(entry)}`;
    case "override":
      return `Override ${inlineCode(entry.check)} to ${STATUS_LABELS[entry.status]}, ${byLine(entry)}`;
  }
}

/** Overrides, dismissed findings, and decisions that weren't applied. */
function decisionsParts(report: Report): string[] {
  const parts: string[] = [];
  const overrides = report.checks.flatMap(({ override, ...check }) =>
    override === null
      ? []
      : [
          `**${check.title}** (\`${check.id}\`): ${STATUS_LABELS[override.status]}, was ${STATUS_LABELS[override.originalStatus]}. Overridden ${byLine(override)}`,
        ],
  );
  if (overrides.length > 0) {
    parts.push(
      `**Overrides (${formatCount(overrides.length)})**`,
      cappedList(overrides),
    );
  }
  const dismissed = report.findings.flatMap((finding) => {
    const { dismissed: by } = finding;
    if (by === null) return [];
    const how = by.kind === "host" ? "host marked public" : "false positive";
    return [`${findingLine(finding)}: ${how}, ${byLine(by)}`];
  });
  if (dismissed.length > 0) {
    parts.push(
      `**Dismissed findings (${formatCount(dismissed.length)})**`,
      cappedList(dismissed),
    );
  }
  const { suggested, stale } = report.decisions;
  if (suggested.length > 0) {
    parts.push(
      `**Suggested, waiting for a person to confirm (${formatCount(suggested.length)})**`,
      "These aren't applied. To confirm one, a person runs the same `outbounder decide` command without `--suggest`, or sets `confirmed: true` in the decisions file.",
      cappedList(suggested.map(describeDecision)),
    );
  }
  if (stale.length > 0) {
    parts.push(
      `**Stale decisions (${formatCount(stale.length)})**`,
      "These confirmed decisions don't match anything in this run, so they changed nothing. Remove them, or check them for typos.",
      cappedList(stale.map(describeDecision)),
    );
  }
  return parts;
}

function renderSummary(report: Report): string {
  const { summary, subject } = report;
  const headline =
    summary.result === "clear"
      ? "**outbounder result: Clear.** Every blocking check passes."
      : `**outbounder result: Blocked.** ${formatCount(summary.blocking)} blocking ${summary.blocking === 1 ? "check isn't" : "checks aren't"} passing.`;
  const facts = [
    `- **Repo:** ${subject.repo ?? "a local repo with no GitHub origin"}`,
    `- **Commit:** \`${subject.head.slice(0, 12)}\` ${subject.branch === null ? "(detached HEAD)" : `on ${subject.branch}`}`,
    `- **Tier:** ${subject.tier}`,
    `- **Checks:** ${formatCount(summary.pass)} pass, ${formatCount(summary.fail)} fail, ${formatCount(summary.needsPerson)} need a person, ${formatCount(summary.couldntCheck)} couldn't check`,
    `- **Versions:** ${versionsLine(report)}`,
    `- **Fingerprint:** \`${report.fingerprint}\``,
  ].join("\n");
  const parts = [
    headline,
    "outbounder fills in the parts of this checklist between its markers and replaces them each time it runs. Edit anywhere else.",
    facts,
  ];
  const blocking = report.checks.filter(
    (c) => c.level === "blocking" && c.status !== "pass",
  );
  if (blocking.length > 0) {
    parts.push(
      "**Blocking items**",
      blocking.map((c) => `- ${checkLine(c)}`).join("\n"),
    );
  }
  parts.push(...decisionsParts(report));
  if (report.notCovered.length > 0) {
    parts.push(
      "**Not checked by this version.** A person needs to fill these in:",
      report.notCovered.map((id) => `- ${SECTION_HEADINGS[id]}`).join("\n"),
    );
  }
  return parts.join("\n\n");
}

/**
 * The template's Review Content text with each file's box ticked when its
 * existence rule passes, and each table row's last cell set to ✅ or ❌
 * from that file's section rules ("—" when no rule matches the row).
 */
function renderReviewContent(
  body: string,
  report: Report,
  rules: Ruleset["rules"],
): string {
  const statusOf = new Map(report.checks.map((c) => [c.id, c.status]));
  const active = activeRules(rules);
  const statusesFor = (
    file: string | null,
    test: (rule: Rule) => boolean,
  ): Status[] =>
    active
      .filter(({ rule }) => rule.options["file-name"] === file && test(rule))
      .flatMap(({ checkId }) => statusOf.get(checkId) ?? []);
  const isSeparator = (line: string | undefined): boolean =>
    /^\|[\s:|-]+$/.test((line ?? "").trim());

  const lines = body.split("\n");
  let file: string | null = null;
  return lines
    .map((line, i) => {
      const item = /^- \[ \] \*\*(.+?)\*\*\s*$/.exec(line);
      if (item) {
        file = item[1] ?? null;
        const statuses = statusesFor(
          file,
          (rule) => rule.type === "file-existence",
        );
        return statuses.length > 0 && statuses.every((s) => s === "pass")
          ? line.replace("- [ ]", "- [x]")
          : line;
      }
      // Leave non-table lines, header rows and separator rows as they are.
      if (
        !line.startsWith("|") ||
        isSeparator(line) ||
        isSeparator(lines[i + 1])
      )
        return line;
      const cells = line.split("|");
      const label = (cells[1] ?? "").trim();
      const statuses = statusesFor(
        file,
        (rule) =>
          rule.type === "file-contents" && rulePattern(rule).test(label),
      );
      let mark = "—";
      if (statuses.length > 0 && statuses.every((s) => s === "pass"))
        mark = "✅";
      else if (statuses.includes("fail")) mark = "❌";
      const last = line.trimEnd().endsWith("|")
        ? cells.length - 2
        : cells.length - 1;
      cells[last] = ` ${mark} `;
      return cells.join("|");
    })
    .join("\n");
}

function renderBlocks(
  report: Report,
  rules: Ruleset["rules"],
  layout: Layout,
): Map<string, string> {
  const { from, to } = layout.reviewContent;
  const blocks = new Map<string, string>([
    ["summary", renderSummary(report)],
    [
      "review-content",
      renderReviewContent(
        layout.lines.slice(from, to).join("\n"),
        report,
        rules,
      ),
    ],
  ]);
  const licenseChecks = new Set([
    "codejson.license",
    ...activeRules(rules)
      .filter(({ rule }) => rule.options["file-name"] === "LICENSE")
      .map(({ checkId }) => checkId),
  ]);
  // Some checks are also shown in another section's Results (BUILD_PLAN §4).
  const shownIn: Partial<Record<SectionId, (check: CheckResult) => boolean>> = {
    prerequisites: (c) => c.id === "codejson.tier",
    "code-analysis": (c) => c.id === "history.secrets",
    licensing: (c) => licenseChecks.has(c.id),
  };
  // Facts shown above a section's checks.
  const intros: Partial<Record<SectionId, string>> = {
    questions: questionsBlock(report),
    "code-analysis": codeAnalysisIntro(report),
    "commit-history": coverageLine(report),
  };
  // Facts shown below a section's checks.
  const outros: Partial<Record<SectionId, string>> = {
    "commit-history": [fixPlan(report), hostsList(report)]
      .filter((part) => part !== null)
      .join("\n\n"),
  };
  const findingsById = new Map(report.findings.map((f) => [f.id, f]));
  for (const id of layout.results.keys()) {
    const alsoShown = shownIn[id];
    const results = renderResults(
      report.checks.filter((c) => c.section === id || alsoShown?.(c) === true),
      findingsById,
    );
    blocks.set(
      id,
      [intros[id], results, outros[id]].filter(Boolean).join("\n\n"),
    );
  }
  if (layout.tracking !== null) {
    const valid = report.checks.find((c) => c.id === "codejson.valid");
    blocks.set(
      "tracking",
      `- [${valid?.status === "pass" ? "x" : " "}] ${TRACKING_ITEM}`,
    );
  }
  return blocks;
}

function freshChecklist(
  layout: Layout,
  blocks: ReadonlyMap<string, string>,
): string {
  const block = (id: string): string => wrapBlock(id, blocks.get(id) ?? "");
  const edits = [
    {
      from: layout.summaryAfter + 1,
      to: layout.summaryAfter + 1,
      lines: ["", block("summary")],
    },
    { ...layout.reviewContent, lines: ["", block("review-content"), ""] },
    ...[...layout.results].map(([id, line]) => ({
      from: line,
      to: line + 1,
      lines: [block(id)],
    })),
    ...(layout.tracking === null
      ? []
      : [
          {
            from: layout.tracking,
            to: layout.tracking + 1,
            lines: [block("tracking")],
          },
        ]),
  ].sort((a, b) => b.from - a.from);
  const lines = [...layout.lines];
  for (const edit of edits)
    lines.splice(edit.from, edit.to - edit.from, ...edit.lines);
  return lines.join("\n");
}

export interface RenderedChecklist {
  /** `checklist.md`, or `checklist.outbounder.md` when the existing file has no markers. */
  name: string;
  text: string;
  /** Plain-language problems to show in the terminal. */
  warnings: string[];
}

/**
 * Renders checklist.md (BUILD_PLAN §5.7). With an existing copy, only the
 * marked blocks are replaced and everything a person wrote is kept.
 */
export function renderChecklist(
  report: Report,
  rules: Ruleset["rules"],
  template: string,
  existing: string | null,
): RenderedChecklist {
  const covered = SECTION_IDS.filter((id) => !report.notCovered.includes(id));
  const layout = layoutOf(template, covered);
  const blocks = renderBlocks(report, rules, layout);
  if (existing === null) {
    return {
      name: "checklist.md",
      text: freshChecklist(layout, blocks),
      warnings: [],
    };
  }
  if (!hasMarkers(existing)) {
    return {
      name: "checklist.outbounder.md",
      text: freshChecklist(layout, blocks),
      warnings: [
        "checklist.md has no outbounder markers, so outbounder left it as it is and wrote checklist.outbounder.md instead.",
      ],
    };
  }
  const { text, missing } = replaceBlocks(existing, blocks);
  return {
    name: "checklist.md",
    text,
    warnings: missing.map(
      (id) =>
        `checklist.md is missing the outbounder markers for "${id}", so outbounder didn't update that part.`,
    ),
  };
}
