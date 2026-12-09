import { readFileSync } from "node:fs";
import type { Repo } from "../git/repo.ts";
import { RULES_DIR } from "../rules/load.ts";
import type { ToolRule } from "./gitleaks-config.ts";
import { toolRuleRegExp } from "./gitleaks-config.ts";
import type { Leak } from "./gitleaks-run.ts";

export interface ImpoliteWords {
  version: string;
  words: readonly string[];
}

/**
 * Parses rules/impolite-words.txt. Words are limited to lowercase letters,
 * so none can change the meaning of the pattern they're joined into.
 */
export function parseImpoliteWords(text: string): ImpoliteWords {
  const lines = text.split("\n").map((line) => line.trim());
  const version = /^# version: (\S+)$/.exec(lines[0] ?? "")?.[1];
  if (version === undefined) {
    throw new Error(
      'Internal error: rules/impolite-words.txt must start with "# version: <n>".',
    );
  }
  const words = lines.filter((line) => line !== "" && !line.startsWith("#"));
  const bad = words.find((word) => !/^[a-z]+$/.test(word));
  if (bad !== undefined) {
    throw new Error(
      `Internal error: rules/impolite-words.txt has an entry that isn't one lowercase word, on line ${lines.indexOf(bad) + 1}.`,
    );
  }
  return { version, words: [...new Set(words)].sort() };
}

export function readImpoliteWords(): ImpoliteWords {
  return parseImpoliteWords(
    readFileSync(new URL("impolite-words.txt", RULES_DIR), "utf8"),
  );
}

export function impoliteRule(words: readonly string[]): ToolRule {
  return {
    id: "outbounder-impolite",
    description: "A word from outbounder's list of rude words",
    pattern: `\\b(${words.join("|")})\\b`,
    caseInsensitive: true,
    secretGroup: 1,
    keywords: words,
  };
}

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
            });
          }
        }
      });
    },
    { cwd: repo.gitDir },
  );
  return leaks;
}
