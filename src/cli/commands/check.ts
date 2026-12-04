import type { Command } from "commander";
import type { CliIo } from "../io.ts";
import type { CheckInput } from "../../core/report.ts";
import { buildReport } from "../../core/report.ts";
import { EXIT_CODES, exitCodeFor } from "../../core/summary.ts";
import type { ChecklistSectionId, Report } from "../../core/types.ts";
import { CHECKLIST_SECTION_IDS } from "../../core/types.ts";
import { acquire, AcquireError } from "../../git/acquire.ts";
import { GitError } from "../../git/exec.ts";
import type { Target } from "../../git/target.ts";
import { parseTarget } from "../../git/target.ts";
import { findGitHubToken } from "../../github/token.ts";
import { activeRules, evaluateHygiene } from "../../hygiene/evaluate.ts";
import type { WrittenOutputs } from "../../render/report-writer.ts";
import { writeOutputs } from "../../render/report-writer.ts";
import { renderTerminal } from "../../render/terminal.ts";
import type { TierRules } from "../../rules/load.ts";
import { loadTierRules } from "../../rules/load.ts";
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

/** The checklist sections this version fills in. Later chunks add theirs. */
const COVERED_SECTIONS: readonly ChecklistSectionId[] = ["hygiene"];

function hygieneCrashed(rules: TierRules, error: unknown): CheckInput[] {
  const detail = error instanceof Error ? error.message : String(error);
  return activeRules(rules.rules).map(({ checkId, title, level }) => ({
    id: checkId,
    section: "hygiene",
    title,
    level,
    status: "couldnt_check",
    message: `outbounder hit an internal error while checking this: ${detail}`,
    fix: null,
    legacy: null,
    override: null,
  }));
}

/** Runs the pipeline in BUILD_PLAN §3.3 with the modules built so far. */
async function runCheck(
  target: Target,
  tier: number,
  options: { allowPartial: boolean; version: string },
): Promise<{ report: Report; rules: TierRules }> {
  const rules = loadTierRules(1);
  const token = target.kind === "github" ? await findGitHubToken() : null;
  return withRunDir(async (runDir) => {
    const repo = await acquire(target, runDir, {
      allowPartial: options.allowPartial,
      token,
    });
    const checks = await evaluateHygiene(repo, rules.rules).catch(
      (error: unknown) => hygieneCrashed(rules, error),
    );
    const { facts } = repo;
    const report = buildReport({
      tool: { name: "outbounder", version: options.version },
      versions: {
        rules: rules.rulesVersion,
        gitleaks: null,
        gitleaksPinned: null,
        codejsonCore: null,
        linguist: null,
        publicSuffixList: null,
        impoliteWords: null,
      },
      subject: {
        repo: facts.origin,
        head: facts.headSha,
        branch: facts.branch,
        tier,
      },
      coverage: {
        commits: facts.commitCount,
        branches: facts.branches,
        tags: facts.tags,
        pullRequestRefs: facts.pullRequestRefs,
        fullHistory: repo.fullHistory,
      },
      platform: {
        available: false,
        reason: "This version doesn't read GitHub yet.",
        topics: null,
        pullRequests: null,
      },
      inputs: { decisions: null },
      checks,
      findings: [],
      hosts: null,
      remediation: null,
      decisions: { applied: [], suggested: [], stale: [] },
      notCovered: CHECKLIST_SECTION_IDS.filter(
        (id) => !COVERED_SECTIONS.includes(id),
      ),
    });
    return { report, rules };
  });
}

interface CheckOptions {
  tier?: string;
  out: string;
  allowPartial: boolean;
}

export function registerCheckCommand(
  program: Command,
  io: CliIo,
  setExitCode: (code: number) => void,
  version: string,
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
    .option(
      "--out <dir>",
      "the folder for checklist.md and report.json",
      "./outbounder-review",
    )
    .option(
      "--allow-partial",
      "run even when the local copy is a shallow or partial clone; history checks show Couldn't check",
      false,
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

      let result: { report: Report; rules: TierRules };
      try {
        result = await runCheck(parsed.target, tier.tier, {
          allowPartial: options.allowPartial,
          version,
        });
      } catch (error) {
        if (!(error instanceof AcquireError || error instanceof GitError)) {
          throw error;
        }
        io.err(`${error.message}\n`);
        setExitCode(EXIT_CODES.couldntRun);
        return;
      }

      let outputs: WrittenOutputs;
      try {
        outputs = await writeOutputs(options.out, result.report, result.rules);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === undefined) throw error;
        io.err(
          `Couldn't write the results to ${options.out} (${code}). Check that the folder can be written to, or pick another one with --out.\n`,
        );
        setExitCode(EXIT_CODES.couldntRun);
        return;
      }
      io.out(renderTerminal(result.report, outputs, io.color));
      setExitCode(exitCodeFor(result.report.summary.result));
    });
}
