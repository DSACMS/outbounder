import type { Repo } from "../git/repo.ts";
import { readFileAt } from "../git/repo.ts";
import type { FindingSource } from "./finding.ts";
import type { FileVersion } from "./inventory.ts";
import { commitTokens } from "./inventory.ts";

// gitleaks suppressions in the history (BUILD_PLAN D6).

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
