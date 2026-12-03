import type { Command } from "commander";
import type { CliIo } from "../io.ts";
import { formatCount } from "../../core/format.ts";
import { EXIT_CODES } from "../../core/summary.ts";
import { acquire, AcquireError } from "../../git/acquire.ts";
import { GitError } from "../../git/exec.ts";
import type { RepoFacts } from "../../git/repo.ts";
import { parseTarget } from "../../git/target.ts";
import { findGitHubToken } from "../../github/token.ts";
import { withRunDir } from "../../run/tempdir.ts";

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

/** One line of repo facts. Temporary until chunk 06 prints real results. */
function describeFacts(facts: RepoFacts): string {
  const where = facts.origin ?? "Local repo with no GitHub origin";
  const branch = facts.branch ?? "detached";
  return (
    `${where} at ${facts.headSha.slice(0, 12)} (${branch}): ` +
    `commits ${formatCount(facts.commitCount)}, branches ${formatCount(facts.branches)}, ` +
    `tags ${formatCount(facts.tags)}, old pull requests ${formatCount(facts.pullRequestRefs)}`
  );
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
    .action(async (rawTarget: string, options: CheckOptions) => {
      const tier = parseTier(options.tier);
      if (!tier.ok) {
        io.err(`${tier.message}\n`);
        setExitCode(EXIT_CODES.couldntRun);
        return;
      }
      const parsed = parseTarget(rawTarget);
      if (!parsed.ok) {
        io.err(`${parsed.message}\n`);
        setExitCode(EXIT_CODES.couldntRun);
        return;
      }
      const { target } = parsed;
      try {
        const token = target.kind === "github" ? await findGitHubToken() : null;
        // Temporary until chunk 06 runs the real pipeline.
        const line = await withRunDir(async (runDir) =>
          describeFacts(
            (await acquire(target, runDir, { allowPartial: false, token }))
              .facts,
          ),
        );
        io.out(`${line}\n`);
      } catch (error) {
        if (!(error instanceof AcquireError || error instanceof GitError)) {
          throw error;
        }
        io.err(`${error.message}\n`);
        setExitCode(EXIT_CODES.couldntRun);
      }
    });
}
