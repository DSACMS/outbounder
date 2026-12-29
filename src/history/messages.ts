import { writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Repo } from "../git/repo.ts";
import type { ToolRule } from "./gitleaks-config.ts";
import { toolRuleRegExp } from "./gitleaks-config.ts";
import type { Leak } from "./gitleaks-run.ts";

/** Walk every ref in the same mirror as the diff scan. */
async function forEachMessage(
  repo: Repo,
  visit: (commit: string, message: string) => void,
): Promise<void> {
  let count = 0;
  await repo.git.records(
    ["log", "--all", "--no-show-signature", "-z", "--format=%H%n%B"],
    "\0",
    (record) => {
      const commit = record.slice(0, 40);
      if (!/^[0-9a-f]{40}$/.test(commit) || record[40] !== "\n") {
        throw new Error(
          "Internal error: git log gave a commit record outbounder couldn't read.",
        );
      }
      visit(commit, record.slice(41));
      count++;
    },
    { cwd: repo.gitDir },
  );
  if (count !== repo.facts.commitCount) {
    throw new Error("Git didn't return every commit message.");
  }
}

/**
 * Gitleaks git scans diffs. Give its directory scanner one private file per
 * commit so matches can't span messages or lose their original line numbers.
 */
export async function writeCommitMessages(
  repo: Repo,
  dir: string,
): Promise<void> {
  await mkdir(dir, { mode: 0o700 });
  await forEachMessage(repo, (commit, message) => {
    // Write as records arrive, without queuing an open handle per commit.
    writeFileSync(join(dir, `${commit}.txt`), message, {
      flag: "wx",
      mode: 0o600,
    });
  });
}

/** Fallback for the host rules when gitleaks is unavailable. */
export async function scanCommitMessages(
  repo: Repo,
  rules: readonly ToolRule[],
): Promise<Leak[]> {
  const patterns = rules.map((rule) => ({ rule, regex: toolRuleRegExp(rule) }));
  const leaks: Leak[] = [];
  await forEachMessage(repo, (commit, message) => {
    message.split("\n").forEach((text, i) => {
      for (const { rule, regex } of patterns) {
        for (const match of text.matchAll(regex)) {
          const secret = match[rule.secretGroup] ?? match[0];
          leaks.push({
            rule: rule.id,
            path: "",
            commit,
            line: i + 1,
            secret,
            match: match[0],
          });
        }
      }
    });
  });
  return leaks;
}
