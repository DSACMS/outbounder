import type { Command } from "commander";
import type { CliIo } from "../io.ts";
import { EXIT_CODES } from "../../core/summary.ts";

const SUPPORTED_TIER = 1;

export type TierResult =
  { ok: true; tier: number } | { ok: false; message: string };

/** Validates the raw `--tier` value. */
export function parseTier(raw: string | undefined): TierResult {
  const supported = `This version supports Tier ${SUPPORTED_TIER}.`;
  if (raw === undefined) {
    return { ok: false, message: `Add --tier. ${supported}` };
  }
  if (!/^[0-9]+$/.test(raw)) {
    return {
      ok: false,
      message: `--tier must be a whole number, like --tier ${SUPPORTED_TIER}. ${supported}`,
    };
  }
  const tier = Number(raw);
  if (tier !== SUPPORTED_TIER) {
    return {
      ok: false,
      message: `Tier ${tier} isn't supported yet. ${supported}`,
    };
  }
  return { ok: true, tier };
}

interface CheckOptions {
  tier?: string;
}

export function registerCheckCommand(
  program: Command,
  io: CliIo,
  setExitCode: (code: number) => void,
): void {
  program
    .command("check")
    .description("Check a repository against the outbound checklist.")
    .argument(
      "<target>",
      "a local path, ORG/REPO, or https://github.com/ORG/REPO",
    )
    .option(
      "--tier <n>",
      `the checklist tier to review against (this version supports ${SUPPORTED_TIER})`,
    )
    .action((_target: string, options: CheckOptions) => {
      const tier = parseTier(options.tier);
      if (!tier.ok) {
        io.err(`${tier.message}\n`);
        setExitCode(EXIT_CODES.couldntRun);
        return;
      }
      // Temporary until chunk 02 (acquire) and chunk 06 (the real pipeline).
      io.err("Checks aren't built yet.\n");
      setExitCode(EXIT_CODES.couldntRun);
    });
}
