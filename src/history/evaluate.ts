import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { CheckInput, FindingInput } from "../core/report.ts";
import { counted, formatCount } from "../core/format.ts";
import type { Fix, Hosts } from "../core/types.ts";
import { GitleaksError } from "../git/exec.ts";
import type { Repo } from "../git/repo.ts";
import { readFileAt } from "../git/repo.ts";
import type { RunDir } from "../run/tempdir.ts";
import type { GitleaksLookup } from "../tools/gitleaks.ts";
import { INSTALL_GITLEAKS } from "../tools/gitleaks.ts";
import type { HistoryCheckMeta } from "./checks.ts";
import { HISTORY_CHECKS, historyBase } from "./checks.ts";
import { coverageChecks } from "./coverage.ts";
import type { FindingSource } from "./finding.ts";
import { makeFinding, redactLine } from "./finding.ts";
import type { ToolRule } from "./gitleaks-config.ts";
import { gitleaksConfig, readCmsGitleaksRules } from "./gitleaks-config.ts";
import type { Leak } from "./gitleaks-run.ts";
import {
  checkForRule,
  dedupeLeaks,
  dedupeSecretLeaks,
  scanWithGitleaks,
} from "./gitleaks-run.ts";
import { dedupeHostLeaks, groupHosts, HOST_RULES } from "./hosts.ts";
import type { HistoryIndex } from "./index.ts";
import { buildHistoryIndex } from "./index.ts";
import type { Inventory } from "./inventory.ts";
import {
  listFileVersions,
  readSensitiveFiles,
  scanInventory,
} from "./inventory.ts";
import { scanCommitMessages, writeCommitMessages } from "./messages.ts";
import { scanSuppressions } from "./metadata.ts";
import { PII_KINDS, piiType, screenPii } from "./pii.ts";

/** A content check's scan, before its status is worked out. */
export interface ContentScan {
  meta: HistoryCheckMeta;
  findings: readonly FindingInput[];
  /** Why part of the scan couldn't run, or null when all of it ran. */
  unavailable: { message: string; fix: Fix | null } | null;
  /** The message and fix when there are findings. */
  problem: (findings: readonly FindingInput[]) => {
    message: string;
    fix: Fix | null;
  };
  /** Added to the message, for example how many known test values were ignored. */
  note: string | null;
}

function incomplete(gaps: readonly string[]): string {
  const see = gaps.map((id) => `\`${id}\``).join(" and ");
  return `Nothing turned up in the history that was scanned, but the scan didn't cover everything (see ${see}), so this can't pass yet.`;
}

/**
 * Works out a content check's status (BUILD_PLAN §5.1, §5.2): findings
 * decide it; otherwise a scan that couldn't run, or incomplete
 * coverage, means Couldn't check.
 */
export function contentCheck(
  scan: ContentScan,
  /** The ids of coverage checks that didn't pass. */
  gaps: readonly string[],
): CheckInput {
  const base = historyBase(scan.meta);
  const withNote = (message: string | null): string | null =>
    [message, scan.note].filter((m) => m !== null).join(" ") || null;
  if (scan.findings.length > 0) {
    const { message, fix } = scan.problem(scan.findings);
    return {
      ...base,
      status: scan.meta.findingStatus,
      message: withNote(message),
      fix,
    };
  }
  if (scan.unavailable !== null) {
    return {
      ...base,
      status: "couldnt_check",
      message: withNote(scan.unavailable.message),
      fix: scan.unavailable.fix,
    };
  }
  if (gaps.length > 0) {
    return {
      ...base,
      status: "couldnt_check",
      message: withNote(incomplete(gaps)),
      fix: null,
    };
  }
  return { ...base, status: "pass", message: withNote(null), fix: null };
}

/** The history checks: a content check can't pass unless coverage is complete. */
export function finalizeHistory(
  coverage: readonly CheckInput[],
  scans: readonly ContentScan[],
): CheckInput[] {
  const gaps = coverage
    .filter((check) => check.status !== "pass")
    .map((check) => check.id);
  return [...coverage, ...scans.map((scan) => contentCheck(scan, gaps))];
}

export interface HistoryContext {
  repo: Repo;
  runDir: RunDir;
  gitleaks: GitleaksLookup;
}

export interface HistoryResult {
  /** Every history check. When the module crashed, all of them, marked Couldn't check. */
  checks: CheckInput[];
  findings: FindingInput[];
  /** Every host found, grouped; null when the history scan didn't get that far. */
  hosts: Hosts | null;
}

interface GitleaksPass {
  leaks: Map<string, Leak[]>;
  unavailable: ContentScan["unavailable"];
}

/** Use the same rules for diffs and commit messages. Keep any findings
 * from a completed pass, but never pass a check if either scan failed. */
async function gitleaksPass(
  context: HistoryContext,
  toolRules: readonly ToolRule[],
): Promise<GitleaksPass> {
  const { repo, runDir, gitleaks } = context;
  const leaks = new Map<string, Leak[]>();
  const add = (matches: Leak[]) => {
    for (const leak of matches) {
      const check = checkForRule(leak.rule);
      const group = leaks.get(check) ?? [];
      group.push(leak);
      leaks.set(check, group);
    }
  };
  if (!gitleaks.found) {
    add(await scanCommitMessages(repo, HOST_RULES));
    return {
      leaks,
      unavailable: {
        message: `${gitleaks.reason} So this part of the history scan didn't run.`,
        fix: INSTALL_GITLEAKS,
      },
    };
  }

  const config = gitleaksConfig(readCmsGitleaksRules(), toolRules);
  const messageDir = join(runDir.path, "messages");
  try {
    add(await scanWithGitleaks(gitleaks.tool, { repo }, runDir, config));
    await writeCommitMessages(repo, messageDir);
    add(await scanWithGitleaks(gitleaks.tool, { messageDir }, runDir, config));
    return { leaks, unavailable: null };
  } catch (error) {
    if (!(error instanceof GitleaksError)) throw error;
    add(await scanCommitMessages(repo, HOST_RULES));
    return {
      leaks,
      unavailable: {
        message:
          "gitleaks couldn't finish scanning file changes and commit messages. Check the installation and rerun the scan.",
        fix: null,
      },
    };
  } finally {
    await rm(messageDir, { recursive: true, force: true });
  }
}

function findingsFrom(
  index: HistoryIndex,
  sources: readonly FindingSource[],
): Promise<FindingInput[]> {
  return Promise.all(sources.map((source) => makeFinding(index, source)));
}

function sourceOf(check: string, leak: Leak, shown?: string): FindingSource {
  return {
    check,
    rule: leak.rule,
    path: leak.path,
    line: leak.line,
    commit: leak.commit,
    value: leak.secret,
    ...(shown === undefined ? {} : { shown }),
  };
}

/** ", and N still in the current files", or nothing when none are. */
function stillAtHead(findings: readonly FindingInput[]): string {
  const atHead = findings.filter((f) => f.location === "head").length;
  return atHead > 0
    ? `, and ${formatCount(atHead)} still in the current files`
    : "";
}

const REWRITE_STEP =
  "Remove them from the history with `git filter-repo`, or start the repo with fresh history.";

/** Reads the line a leak is on, reading each file version once. */
function lineReader(repo: Repo): (leak: Leak) => Promise<string> {
  const files = new Map<string, Promise<string[]>>();
  return async (leak) => {
    const key = `${leak.commit}:${leak.path}`;
    let lines = files.get(key);
    if (lines === undefined) {
      const text =
        leak.path === ""
          ? repo.git.run(["show", "-s", "--format=%B", leak.commit], {
              cwd: repo.gitDir,
            })
          : readFileAt(repo, leak.commit, leak.path).then((b) =>
              b.toString("utf8"),
            );
      lines = text.then((s) => s.split("\n"));
      files.set(key, lines);
    }
    return (await lines)[leak.line - 1] ?? "";
  };
}

function lineKey(leak: Leak): string {
  return [leak.commit, leak.path, leak.line].join("\0");
}

async function secretsScan(
  repo: Repo,
  index: HistoryIndex,
  pass: GitleaksPass,
): Promise<ContentScan> {
  const meta = HISTORY_CHECKS.secrets;
  const leaks = dedupeSecretLeaks(dedupeLeaks(pass.leaks.get(meta.id) ?? []));
  // Everything any rule matched, so a redacted line hides PII and hosts too.
  // `match` holds the whole secret even when `secret` holds only part of it.
  const valuesByLine = new Map<string, string[]>();
  for (const leak of [...pass.leaks.values()].flat()) {
    const key = lineKey(leak);
    valuesByLine.set(key, [
      ...(valuesByLine.get(key) ?? []),
      leak.secret,
      leak.match,
    ]);
  }
  const lineOf = lineReader(repo);
  const sources = await Promise.all(
    leaks.map(async (leak) => ({
      ...sourceOf(meta.id, leak),
      // Free-form messages and metadata can contain unrelated sensitive
      // values on the same line. Never include their surrounding text.
      redactedLine:
        leak.path === "" || leak.path === "code.json"
          ? null
          : redactLine(
              await lineOf(leak),
              leak.secret,
              valuesByLine.get(lineKey(leak)) ?? [],
            ),
    })),
  );
  return {
    meta,
    findings: await findingsFrom(index, sources),
    unavailable: pass.unavailable,
    problem: (findings) => ({
      message: `Found ${counted(findings.length, "secret", "secrets")} in the history${stillAtHead(findings)}. Treat every one as exposed, even if it was deleted later.`,
      fix: {
        summary: "Rotate the secrets first, then remove them.",
        steps: [
          "Rotate every secret listed here: revoke it and issue a new one. Anything that was ever committed has to be treated as exposed.",
          "Remove the secrets that are still in the current files.",
          REWRITE_STEP,
        ],
        file: null,
        snippet: null,
      },
    }),
    note: null,
  };
}

async function piiScan(
  repo: Repo,
  index: HistoryIndex,
  pass: GitleaksPass,
): Promise<ContentScan> {
  const meta = HISTORY_CHECKS.pii;
  const { found, testValues } = await screenPii(
    pass.leaks.get(meta.id) ?? [],
    lineReader(repo),
  );
  return {
    meta,
    findings: await findingsFrom(
      index,
      found.map((leak) => sourceOf(meta.id, leak, piiType(leak.rule))),
    ),
    unavailable: pass.unavailable,
    problem: (findings) => ({
      message: `Found ${counted(findings.length, "number that looks like PII", "numbers that look like PII")} in the history${stillAtHead(findings)}. Each one passed its number's format or checksum rules, so a person has to check it.`,
      fix: {
        summary: "A person checks each number, then removes any real ones.",
        steps: [
          "Look at each number listed here yourself and decide whether it's real. Don't give these files to an AI tool.",
          "Remove real numbers from the current files.",
          REWRITE_STEP,
        ],
        file: null,
        snippet: null,
      },
    }),
    note:
      testValues > 0
        ? `${counted(testValues, "known test value", "known test values")} ignored.`
        : null,
  };
}

async function hostsScan(
  index: HistoryIndex,
  pass: GitleaksPass,
): Promise<{ scan: ContentScan; hosts: Hosts }> {
  const meta = HISTORY_CHECKS.internalHosts;
  const { flagged, hosts } = groupHosts(
    dedupeHostLeaks(pass.leaks.get(meta.id) ?? []),
  );
  const scan: ContentScan = {
    meta,
    findings: await findingsFrom(
      index,
      flagged.map(({ leak, host }) => ({ ...sourceOf(meta.id, leak), host })),
    ),
    unavailable: pass.unavailable,
    problem: (findings) => ({
      message: `Found ${counted(new Set(findings.map((f) => f.host)).size, "host that looks internal", "hosts that look internal")}, ${counted(findings.length, "time", "times")} in files or commit messages${stillAtHead(findings)}. A person decides whether each one really is.`,
      fix: {
        summary: "Decide on each host, then remove the internal ones.",
        steps: [
          "Look at each host listed here and decide whether it's internal. Hostnames and private addresses tell outsiders how your network is laid out.",
          "Remove internal hosts and addresses from the current files, for example by reading them from configuration.",
          REWRITE_STEP,
        ],
        file: null,
        snippet: null,
      },
    }),
    note:
      hosts.skim.length > 0
        ? `${counted(hosts.skim.length, "other host is", "other hosts are")} listed below for a quick skim.`
        : null,
  };
  return { scan, hosts };
}

/** A scan that only uses git, so it always runs in full. */
async function gitScan(
  meta: HistoryCheckMeta,
  index: HistoryIndex,
  sources: readonly FindingSource[],
  problem: ContentScan["problem"],
): Promise<ContentScan> {
  return {
    meta,
    findings: await findingsFrom(index, sources),
    unavailable: null,
    problem,
    note: null,
  };
}

/** How many distinct files a set of findings is in. */
function fileCount(findings: readonly FindingInput[]): number {
  return new Set(findings.map((f) => f.path)).size;
}

function sensitiveFilesScan(
  index: HistoryIndex,
  inventory: Inventory,
): Promise<ContentScan> {
  return gitScan(
    HISTORY_CHECKS.sensitiveFiles,
    index,
    inventory.credentialFiles,
    (findings) => ({
      message: `Found ${counted(fileCount(findings), "credential file", "credential files")} in the history, such as .env files, keys or Terraform state${stillAtHead(findings)}. Treat anything in them as exposed, even if the file was deleted later.`,
      fix: {
        summary: "Rotate what the files held, then remove them.",
        steps: [
          "Rotate every key, password and token these files ever held: revoke it and issue a new one.",
          "Delete the files that are still in the current files, and add their names to .gitignore.",
          REWRITE_STEP,
        ],
        file: null,
        snippet: null,
      },
    }),
  );
}

function dataFilesScan(
  index: HistoryIndex,
  inventory: Inventory,
): Promise<ContentScan> {
  return gitScan(
    HISTORY_CHECKS.dataFiles,
    index,
    inventory.dataFiles,
    (findings) => ({
      message: `Found ${counted(fileCount(findings), "data file", "data files")} in the history, such as databases, spreadsheets, large tables or tables with personal-data columns${stillAtHead(findings)}. A person has to check whether they hold real data.`,
      fix: {
        summary: "A person checks each file, then removes any with real data.",
        steps: [
          "Open each file listed here yourself and check whether it holds real data. Don't give these files to an AI tool.",
          "Replace real data with made-up test data, or delete the file.",
          REWRITE_STEP,
        ],
        file: null,
        snippet: null,
      },
    }),
  );
}

function suppressionsScan(
  index: HistoryIndex,
  sources: readonly FindingSource[],
): Promise<ContentScan> {
  return gitScan(HISTORY_CHECKS.suppressions, index, sources, (findings) => ({
    message: `Found ${counted(findings.length, "gitleaks suppression", "gitleaks suppressions")} in the history: \`gitleaks:allow\` comments or \`.gitleaksignore\` files that tell gitleaks to skip something. They don't hide anything from this tool's scan. This is for your information and doesn't block.`,
    fix: {
      summary: "Check that nothing skipped was a real secret.",
      steps: [
        "Look at what each one skipped. If it's a real secret, outbounder lists it under the secrets check: rotate it and remove it.",
      ],
      file: null,
      snippet: null,
    },
  }));
}

/**
 * Drops the redacted line of a secret found in a file that may hold real
 * data: the rest of that line could be personal data no rule matched.
 */
function withoutSensitiveLines(findings: FindingInput[]): FindingInput[] {
  const sensitive = new Set(
    findings.filter((f) => f.sensitiveContent).map((f) => f.path),
  );
  return findings.map((f) =>
    f.redactedLine !== null && sensitive.has(f.path)
      ? { ...f, redactedLine: null }
      : f,
  );
}

/** Runs every history pass and works out the history checks. */
export async function evaluateHistory(
  context: HistoryContext,
): Promise<HistoryResult> {
  const { repo } = context;
  const coverage = coverageChecks({
    fullHistory: repo.fullHistory,
    pullRequestRefs: repo.facts.pullRequestRefs,
  });
  const [index, pass, versions] = await Promise.all([
    buildHistoryIndex(repo),
    gitleaksPass(context, [
      ...PII_KINDS.map((kind) => kind.rule),
      ...HOST_RULES,
    ]),
    listFileVersions(repo),
  ]);
  const [inventory, suppressions] = await Promise.all([
    scanInventory(repo, versions, readSensitiveFiles()),
    scanSuppressions(repo, versions),
  ]);
  const [hosts, ...scans] = await Promise.all([
    hostsScan(index, pass),
    secretsScan(repo, index, pass),
    piiScan(repo, index, pass),
    sensitiveFilesScan(index, inventory),
    dataFilesScan(index, inventory),
    suppressionsScan(index, suppressions),
  ]);
  scans.push(hosts.scan);
  return {
    checks: finalizeHistory(coverage, scans),
    findings: withoutSensitiveLines(scans.flatMap((scan) => scan.findings)),
    hosts: hosts.hosts,
  };
}
