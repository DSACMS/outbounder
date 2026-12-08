import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { compareCodePoints } from "../core/sort.ts";
import { GitleaksError, runGitleaks } from "../git/exec.ts";
import type { Repo } from "../git/repo.ts";
import type { RunDir } from "../run/tempdir.ts";
import type { GitleaksTool } from "../tools/gitleaks.ts";

/** One gitleaks match. `secret` is a raw value: keep it in memory only. */
export interface Leak {
  rule: string;
  path: string;
  commit: string;
  line: number;
  secret: string;
}

const reportSchema = z.array(
  z.object({
    RuleID: z.string(),
    File: z.string(),
    Commit: z.string().regex(/^[0-9a-f]{40}$/),
    StartLine: z.int().positive(),
    Secret: z.string(),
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
 * Scans every commit in the mirror (BUILD_PLAN chunk 10). The report file
 * sits in the run's private folder and is deleted as soon as it's read.
 */
export async function scanWithGitleaks(
  tool: GitleaksTool,
  repo: Repo,
  runDir: RunDir,
  config: string,
): Promise<Leak[]> {
  const configPath = join(runDir.path, "gitleaks.toml");
  const reportPath = join(runDir.path, "gitleaks.json");
  // An empty ignore file, so a .gitleaksignore in the repo can't hide anything.
  const ignorePath = join(runDir.path, "gitleaks-ignore");
  await writeFile(configPath, config);
  await writeFile(ignorePath, "");
  try {
    await runGitleaks(
      runDir,
      tool.binary,
      [
        "git",
        repo.gitDir,
        "--config",
        configPath,
        "--report-format",
        "json",
        "--report-path",
        reportPath,
        "--log-opts=--all",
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
    return parsed.data.map((leak) => ({
      rule: leak.RuleID,
      path: leak.File,
      commit: leak.Commit,
      line: leak.StartLine,
      secret: leak.Secret,
    }));
  } finally {
    await rm(reportPath, { force: true });
  }
}

/** Which check a gitleaks rule's matches belong to (BUILD_PLAN chunk 10). */
export function checkForRule(rule: string): string {
  if (rule.startsWith("outbounder-pii-")) return "history.pii";
  if (rule.startsWith("outbounder-host-")) return "history.internal-hosts";
  if (rule === "outbounder-impolite") return "history.impolite";
  return "history.secrets";
}

/**
 * Drops repeated matches of one rule on one line, keeping the first by
 * value so the result never depends on gitleaks' output order. Host rules
 * keep one match per host, since each host is decided on separately.
 */
export function dedupeLeaks(leaks: readonly Leak[]): Leak[] {
  const seen = new Set<string>();
  return [...leaks]
    .sort((a, b) => compareCodePoints(a.secret, b.secret))
    .filter((leak) => {
      const host = leak.rule.startsWith("outbounder-host-")
        ? leak.secret.toLowerCase()
        : "";
      const key = [leak.rule, leak.path, leak.commit, leak.line, host].join(
        "\0",
      );
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
