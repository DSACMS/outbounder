import type { Repo } from "../git/repo.ts";
import type { ToolRule } from "./gitleaks-config.ts";
import { toolRuleRegExp } from "./gitleaks-config.ts";
import type { Leak } from "./gitleaks-run.ts";

/**
 * Runs the rules over every commit message, on every ref, in one pass. The
 * matches are shaped like gitleaks' so they're handled the same way: `path`
 * is empty and `line` is the line within the message.
 */
export async function scanCommitMessages(
  repo: Repo,
  rules: readonly ToolRule[],
): Promise<Leak[]> {
  const patterns = rules.map((rule) => ({ rule, regex: toolRuleRegExp(rule) }));
  const leaks: Leak[] = [];
  // git won't store a NUL in a commit message, so NUL can't split one.
  await repo.git.records(
    ["log", "--all", "-z", "--format=%H%n%B"],
    "\0",
    (record) => {
      const [commit = "", ...lines] = record.split("\n");
      if (!/^[0-9a-f]{40}$/.test(commit)) {
        throw new Error(
          "Internal error: git log gave a commit record outbounder couldn't read.",
        );
      }
      lines.forEach((text, i) => {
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
    },
    { cwd: repo.gitDir },
  );
  return leaks;
}
