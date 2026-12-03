import { rmSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { constants, tmpdir } from "node:os";
import { join } from "node:path";

/** A private temp folder for one run. */
export interface RunDir {
  path: string;
  /** An empty file that git uses as its global config (BUILD_PLAN §3.4). */
  gitConfig: string;
}

const live = new Set<string>();

function removeLiveNow(): void {
  for (const path of live) rmSync(path, { recursive: true, force: true });
  live.clear();
}

function exitOnSignal(signal: NodeJS.Signals): void {
  removeLiveNow();
  process.exit(128 + constants.signals[signal]);
}

// The handlers are only installed while a run folder exists, so they never
// change how Ctrl-C behaves at other times.
function track(path: string): void {
  if (live.size === 0) {
    process.on("SIGINT", exitOnSignal);
    process.on("SIGTERM", exitOnSignal);
    process.on("exit", removeLiveNow);
  }
  live.add(path);
}

function untrack(path: string): void {
  live.delete(path);
  if (live.size === 0) {
    process.off("SIGINT", exitOnSignal);
    process.off("SIGTERM", exitOnSignal);
    process.off("exit", removeLiveNow);
  }
}

/**
 * Runs `fn` with a fresh run folder (mode 0700, prefix `outbounder-`) and
 * removes the folder afterwards, whether `fn` returns, throws, or the
 * process gets SIGINT or SIGTERM.
 */
export async function withRunDir<T>(
  fn: (runDir: RunDir) => Promise<T>,
): Promise<T> {
  // mkdtemp creates the folder with mode 0700.
  const path = await mkdtemp(join(tmpdir(), "outbounder-"));
  track(path);
  try {
    const runDir = { path, gitConfig: join(path, "gitconfig") };
    await writeFile(runDir.gitConfig, "");
    return await fn(runDir);
  } finally {
    untrack(path);
    await rm(path, { recursive: true, force: true });
  }
}
