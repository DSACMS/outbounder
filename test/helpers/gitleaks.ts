import { spawnSync } from "node:child_process";
import { it } from "vitest";

const binary = process.env.OUTBOUNDER_GITLEAKS || "gitleaks";
const available = spawnSync(binary, ["version"]).status === 0;

if (!available) {
  if (process.env.CI === "true") {
    throw new Error(
      "gitleaks isn't installed. CI must install gitleaks 8.30.1 before running the tests.",
    );
  }
  console.warn(
    "⚠️  gitleaks isn't installed, so tests that need it are skipped. Install gitleaks 8.30.1 to run them.",
  );
}

/** `it` when gitleaks is installed; skipped (with a warning) when it isn't. */
export const itWithGitleaks = available ? it : it.skip;
