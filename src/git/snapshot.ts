import type { Repo } from "./repo.ts";

/**
 * Returns a function that checks out HEAD into `dir` the first time it's
 * called, as a worktree of the temp mirror (never the user's repo), and
 * gives back `dir`. Later calls reuse the same checkout.
 */
export function headSnapshot(repo: Repo, dir: string): () => Promise<string> {
  let pending: Promise<string> | undefined;
  return () =>
    (pending ??= repo.git
      .run(
        ["worktree", "add", "--quiet", "--detach", dir, repo.facts.headSha],
        {
          cwd: repo.gitDir,
        },
      )
      .then(() => dir));
}
