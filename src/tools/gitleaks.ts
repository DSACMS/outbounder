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
    `Download gitleaks ${PINNED_GITLEAKS_VERSION} for your computer from https://github.com/gitleaks/gitleaks/releases/tag/v${PINNED_GITLEAKS_VERSION} and put it on your PATH.`,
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
 * Finds gitleaks: OUTBOUNDER_GITLEAKS, then PATH. (Chunk 16 adds the
 * folder `doctor --install-gitleaks` installs into, between the two.)
 */
export async function findGitleaks(
  runDir: RunDir,
  env: NodeJS.ProcessEnv = process.env,
): Promise<GitleaksLookup> {
  const fromEnv = env.OUTBOUNDER_GITLEAKS;
  const binary = fromEnv === undefined || fromEnv === "" ? "gitleaks" : fromEnv;
  let output: string;
  try {
    output = await runGitleaks(runDir, binary, ["version"]);
  } catch {
    // The path itself stays out of the message: it would end up in the report.
    return {
      found: false,
      reason:
        binary === "gitleaks"
          ? "gitleaks isn't installed, or it isn't on your PATH."
          : "The gitleaks program that OUTBOUNDER_GITLEAKS points to couldn't run.",
    };
  }
  const version = normalizeGitleaksVersion(output);
  return {
    found: true,
    tool: { binary, version, pinned: version === PINNED_GITLEAKS_VERSION },
  };
}
