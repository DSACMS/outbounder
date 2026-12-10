import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { Fix } from "../core/types.ts";
import { runGitleaks } from "../git/exec.ts";
import type { RunDir } from "../run/tempdir.ts";

export const PINNED_GITLEAKS_VERSION = "8.30.1";

export interface GitleaksTool {
  /** The command to run: a path, or a name found on PATH. */
  binary: string;
  version: string;
  /** Whether it's the version this release was tested with. */
  pinned: boolean;
}

export type GitleaksLookup =
  { found: true; tool: GitleaksTool } | { found: false; reason: string };

/** What to do when gitleaks is missing. */
export const INSTALL_GITLEAKS: Fix = {
  summary: `Install gitleaks ${PINNED_GITLEAKS_VERSION}, then run outbounder again.`,
  steps: [
    `Run \`outbounder doctor --install-gitleaks\` to download and install it.`,
    `Or download gitleaks ${PINNED_GITLEAKS_VERSION} for your computer from https://github.com/gitleaks/gitleaks/releases/tag/v${PINNED_GITLEAKS_VERSION} and put it on your PATH.`,
    "Or set OUTBOUNDER_GITLEAKS to the full path of the gitleaks program.",
  ],
  file: null,
  snippet: null,
};

/** "v8.30.1" or "gitleaks version 8.30.1" → "8.30.1". */
export function normalizeGitleaksVersion(output: string): string {
  return /\d+\.\d+\.\d+/.exec(output)?.[0] ?? output.trim();
}

/**
 * Where `outbounder doctor --install-gitleaks` puts gitleaks: under
 * `%LOCALAPPDATA%` on Windows, otherwise `XDG_CACHE_HOME` or `~/.cache`.
 */
export function installedGitleaksPath(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string {
  let cache = join(homedir(), ".cache");
  if (platform === "win32") {
    cache = env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
  } else if (env.XDG_CACHE_HOME && isAbsolute(env.XDG_CACHE_HOME)) {
    // The XDG spec says to ignore a relative XDG_CACHE_HOME.
    cache = env.XDG_CACHE_HOME;
  }
  const binary = platform === "win32" ? "gitleaks.exe" : "gitleaks";
  return join(
    cache,
    "outbounder",
    "bin",
    `gitleaks-${PINNED_GITLEAKS_VERSION}`,
    binary,
  );
}

/**
 * Finds gitleaks: OUTBOUNDER_GITLEAKS, then the copy
 * `doctor --install-gitleaks` installed, then PATH.
 */
export async function findGitleaks(
  runDir: RunDir,
  env: NodeJS.ProcessEnv = process.env,
): Promise<GitleaksLookup> {
  // The paths stay out of these messages: they would end up in the report.
  if (env.OUTBOUNDER_GITLEAKS) {
    return probe(
      runDir,
      env.OUTBOUNDER_GITLEAKS,
      "The gitleaks program that OUTBOUNDER_GITLEAKS points to couldn't run.",
    );
  }
  const installed = installedGitleaksPath(env);
  if (existsSync(installed)) {
    return probe(
      runDir,
      installed,
      "The gitleaks that `outbounder doctor --install-gitleaks` installed couldn't run. Run that command again to reinstall it.",
    );
  }
  return probe(
    runDir,
    "gitleaks",
    "gitleaks isn't installed, or it isn't on your PATH.",
  );
}

async function probe(
  runDir: RunDir,
  binary: string,
  failure: string,
): Promise<GitleaksLookup> {
  let output: string;
  try {
    output = await runGitleaks(runDir, binary, ["version"]);
  } catch {
    return { found: false, reason: failure };
  }
  const version = normalizeGitleaksVersion(output);
  return {
    found: true,
    tool: { binary, version, pinned: version === PINNED_GITLEAKS_VERSION },
  };
}
