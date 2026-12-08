import type { Repo } from "../git/repo.ts";
import { listHeadFiles, readHeadFile } from "../git/repo.ts";

/** Facts about the mirror that every history check uses to place a finding. */
export interface HistoryIndex {
  /** Commits that a branch or tag reaches, not only a pull request ref. */
  mainCommits: ReadonlySet<string>;
  headPaths: ReadonlySet<string>;
  /** Whether the file at HEAD still contains `value`. Compared in memory only. */
  headContains(path: string, value: string): Promise<boolean>;
}

export async function buildHistoryIndex(repo: Repo): Promise<HistoryIndex> {
  const mainCommits = new Set<string>();
  await repo.git.records(
    [
      "rev-list",
      "--exclude=refs/pull/*",
      "--exclude=refs/remotes/*/pull/*",
      "--all",
    ],
    "\n",
    (sha) => mainCommits.add(sha),
    { cwd: repo.gitDir },
  );
  const headPaths = new Set(await listHeadFiles(repo));
  const texts = new Map<string, Promise<string>>();
  return {
    mainCommits,
    headPaths,
    headContains: async (path, value) => {
      if (!headPaths.has(path)) return false;
      let text = texts.get(path);
      if (text === undefined) {
        text = readHeadFile(repo, path).then((b) => b.toString("utf8"));
        texts.set(path, text);
      }
      return (await text).includes(value);
    },
  };
}
