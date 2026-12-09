import type { Repo } from "../git/repo.ts";
import { readFileAt } from "../git/repo.ts";
import type { FindingSource } from "./finding.ts";
import type { FileVersion } from "./inventory.ts";
import { commitTokens } from "./inventory.ts";

// Commit metadata that becomes public with the history (BUILD_PLAN chunk 13).

/**
 * Whether an address is fine to publish as it is: a .gov or .mil address,
 * a GitHub no-reply address, or a bot.
 */
export function isExpectedEmail(name: string, email: string): boolean {
  const lower = email.toLowerCase();
  const at = lower.lastIndexOf("@");
  const local = lower.slice(0, at);
  const domain = lower.slice(at + 1);
  return (
    /(^|\.)(gov|mil)$/.test(domain) ||
    domain === "users.noreply.github.com" ||
    lower === "noreply@github.com" ||
    name.endsWith("[bot]") ||
    local.endsWith("[bot]")
  );
}

/**
 * Every author and committer address that isn't expected, each once, at the
 * oldest commit git log lists it on. An address first seen as both author and
 * committer of one commit is reported as the author.
 */
export async function scanEmails(repo: Repo): Promise<FindingSource[]> {
  const found = new Map<string, { commit: string; role: string }>();
  let fields: string[] = [];
  const record = (): void => {
    const [
      commit = "",
      authorName = "",
      author = "",
      committerName = "",
      committer = "",
    ] = fields;
    if (!/^[0-9a-f]{40}$/.test(commit)) {
      throw new Error(
        "Internal error: git log gave a commit record outbounder couldn't read.",
      );
    }
    // git log lists newest first, so the last write is the oldest commit.
    for (const [role, name, email] of [
      ["committer", committerName, committer],
      ["author", authorName, author],
    ] as const) {
      if (email === "" || isExpectedEmail(name, email)) continue;
      found.set(email.toLowerCase(), { commit, role });
    }
  };
  // Names and addresses can't contain NUL, so NUL separates every field,
  // five to a commit.
  await repo.git.records(
    ["log", "--all", "-z", "--format=%H%x00%an%x00%ae%x00%cn%x00%ce"],
    "\0",
    (field) => {
      fields.push(field);
      if (fields.length < 5) return;
      record();
      fields = [];
    },
    { cwd: repo.gitDir },
  );
  return [...found].map(([email, { commit, role }]) => ({
    check: "history.emails",
    rule: `outbounder-email-${role}`,
    path: "",
    line: null,
    commit,
    value: null,
    shown: email,
  }));
}

const ALLOW_COMMENT = "gitleaks:allow";

/**
 * Commits that added a `gitleaks:allow` comment or a `.gitleaksignore` file.
 * They don't hide anything from outbounder, but a person should know.
 */
export async function scanSuppressions(
  repo: Repo,
  versions: readonly FileVersion[],
): Promise<FindingSource[]> {
  const source = (rule: string, commit: string, path: string) => ({
    check: "history.suppressions",
    rule,
    path,
    line: null,
    commit,
    value: null,
  });
  // -G also lists changes that removed the comment, so each file is checked
  // for the comment as it was at that commit.
  const changed: { commit: string; path: string }[] = [];
  await commitTokens(
    repo,
    ["-G", ALLOW_COMMENT, "--no-renames", "--diff-filter=AM", "--name-only"],
    (commit, path) => changed.push({ commit, path }),
  );
  const comments: FindingSource[] = [];
  for (const { commit, path } of changed) {
    const text = (await readFileAt(repo, commit, path)).toString("utf8");
    if (text.includes(ALLOW_COMMENT)) {
      comments.push(source("outbounder-gitleaks-allow", commit, path));
    }
  }
  const ignoreFiles = versions
    .filter(
      (v) =>
        v.path === ".gitleaksignore" || v.path.endsWith("/.gitleaksignore"),
    )
    .map((v) => source("outbounder-gitleaksignore", v.commit, v.path));
  return [...comments, ...ignoreFiles];
}
