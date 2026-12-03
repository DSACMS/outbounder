import { execFile } from "node:child_process";

/** Asks the GitHub CLI for its github.com token. null if gh isn't usable. */
function readGhToken(): Promise<string | null> {
  return new Promise((resolve) => {
    // --hostname keeps a token for another GitHub host from being sent to
    // github.com when that host is gh's default.
    execFile(
      "gh",
      ["auth", "token", "--hostname", "github.com"],
      { timeout: 10_000 },
      (error, stdout) => resolve(error ? null : stdout.trim() || null),
    );
  });
}

/**
 * Finds a GitHub token: GITHUB_TOKEN, then GH_TOKEN, then `gh auth token`.
 * Returns null if there's none. Never log the result.
 */
export async function findGitHubToken(
  env: NodeJS.ProcessEnv = process.env,
  ghToken: () => Promise<string | null> = readGhToken,
): Promise<string | null> {
  for (const name of ["GITHUB_TOKEN", "GH_TOKEN"]) {
    const value = env[name]?.trim();
    if (value) return value;
  }
  return ghToken();
}
