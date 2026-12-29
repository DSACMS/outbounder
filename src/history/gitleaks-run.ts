import { readFile, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { z } from "zod";
import { compareCodePoints } from "../core/sort.ts";
import { GitleaksError, runGitleaks } from "../git/exec.ts";
import type { Repo } from "../git/repo.ts";
import type { RunDir } from "../run/tempdir.ts";
import type { GitleaksTool } from "../tools/gitleaks.ts";

/** One gitleaks match. `secret` and `match` are raw values: keep them in memory only. */
export interface Leak {
  rule: string;
  path: string;
  commit: string;
  line: number;
  /**
   * What gitleaks reports as the secret. For a rule with a capture group
   * and no `secretGroup`, that's only the first group, such as an AWS key's
   * prefix, so it can be part of the secret or not the secret at all.
   */
  secret: string;
  /** All the text the rule matched, which holds the whole secret. */
  match: string;
}

const reportSchema = z.array(
  z.object({
    RuleID: z.string(),
    File: z.string(),
    Commit: z.string(),
    StartLine: z.int().positive(),
    Secret: z.string(),
    Match: z.string(),
  }),
);

/** The parsed report, or null when it's missing or isn't JSON. */
async function readReport(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    // Both errors would put a temp path or the report's text in the message.
    return null;
  }
}

/**
 * Scans either the mirror's diffs or the exported commit messages. The report file
 * sits in the run's private folder and is deleted as soon as it's read.
 */
export async function scanWithGitleaks(
  tool: GitleaksTool,
  source: { repo: Repo } | { messageDir: string },
  runDir: RunDir,
  config: string,
): Promise<Leak[]> {
  const configPath = join(runDir.path, "gitleaks.toml");
  const reportPath = join(runDir.path, "gitleaks.json");
  // An empty ignore file, so a .gitleaksignore in the repo can't hide anything.
  const ignorePath = join(runDir.path, "gitleaks-ignore");
  await writeFile(configPath, config);
  await writeFile(ignorePath, "");
  const messages = "messageDir" in source;
  const args = messages
    ? ["dir", source.messageDir]
    : ["git", source.repo.gitDir, "--log-opts=--all"];
  try {
    await runGitleaks(
      runDir,
      tool.binary,
      [
        ...args,
        "--config",
        configPath,
        "--report-format",
        "json",
        "--report-path",
        reportPath,
        "--no-banner",
        "--no-color",
        "--exit-code",
        "0",
        "--ignore-gitleaks-allow",
        "--gitleaks-ignore-path",
        ignorePath,
        "--log-level",
        "error",
      ],
      { cwd: runDir.path },
    );
    const parsed = reportSchema.safeParse(await readReport(reportPath));
    // zod's error would quote the report, which holds raw secrets.
    if (!parsed.success) {
      throw new GitleaksError(
        "gitleaks wrote a report outbounder couldn't read.",
      );
    }
    return parsed.data.map((leak) => {
      const commit = messages ? basename(leak.File, ".txt") : leak.Commit;
      if (!/^[0-9a-f]{40}$/.test(commit)) {
        throw new GitleaksError(
          "gitleaks returned an invalid commit reference.",
        );
      }
      return {
        rule: leak.RuleID,
        path: messages ? "" : leak.File,
        commit,
        line: leak.StartLine,
        secret: leak.Secret,
        match: leak.Match,
      };
    });
  } finally {
    await rm(reportPath, { force: true });
  }
}

/** Which check a gitleaks rule's matches belong to (BUILD_PLAN §5.2). */
export function checkForRule(rule: string): string {
  if (rule.startsWith("outbounder-pii-")) return "history.pii";
  if (rule.startsWith("outbounder-host-")) return "history.internal-hosts";
  return "history.secrets";
}

/**
 * Drops repeated matches of one rule on one line, keeping the first by
 * value, then by matched text, so the result never depends on gitleaks'
 * output order. Host matches are deduplicated per host instead
 * (`dedupeHostLeaks`).
 */
export function dedupeLeaks(leaks: readonly Leak[]): Leak[] {
  const seen = new Set<string>();
  return [...leaks]
    .sort(
      (a, b) =>
        compareCodePoints(a.secret, b.secret) ||
        compareCodePoints(a.match, b.match),
    )
    .filter((leak) => {
      const key = [leak.rule, leak.path, leak.commit, leak.line].join("\0");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Built-in rules sort before the CMS rules, then by code point. */
function compareSecretRules(a: string, b: string): number {
  const cms = Number(a.startsWith("cms-")) - Number(b.startsWith("cms-"));
  return cms || compareCodePoints(a, b);
}

/**
 * Keeps one leak per matched text on a line. Some CMS rules match the same
 * text as built-in ones (BUILD_PLAN D5), and one secret should be one
 * finding; the built-in rule's leak is kept. It compares `match`, not
 * `secret`, which differs between rules for the same text. Run it after
 * `dedupeLeaks`, which keeps fingerprints unique.
 */
export function dedupeSecretLeaks(leaks: readonly Leak[]): Leak[] {
  const kept = new Map<string, Leak>();
  for (const leak of leaks) {
    const key = [leak.path, leak.commit, leak.line, leak.match].join("\0");
    const current = kept.get(key);
    if (
      current === undefined ||
      compareSecretRules(leak.rule, current.rule) < 0
    ) {
      kept.set(key, leak);
    }
  }
  return [...kept.values()];
}
