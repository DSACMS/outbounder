import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Command } from "commander";
import type { CliIo } from "../io.ts";
import type { CheckInput } from "../../core/report.ts";
import { buildReport } from "../../core/report.ts";
import { EXIT_CODES, exitCodeFor } from "../../core/summary.ts";
import type { ChecklistSectionId, Report } from "../../core/types.ts";
import { CHECKLIST_SECTION_IDS } from "../../core/types.ts";
import { consistencyChecks, readLicense } from "../../codejson/consistency.ts";
import { detectLanguages, languagesCheck } from "../../codejson/languages.ts";
import type { CodeJsonCheckMeta } from "../../codejson/validate.ts";
import {
  CODEJSON_CHECKS,
  readCodeJson,
  validityChecks,
} from "../../codejson/validate.ts";
import { applyDecisions } from "../../decisions/apply.ts";
import type { LoadedDecisions } from "../../decisions/load.ts";
import { DecisionsError, loadDecisions } from "../../decisions/load.ts";
import { acquire, AcquireError } from "../../git/acquire.ts";
import { GitError } from "../../git/exec.ts";
import type { Target } from "../../git/target.ts";
import { listHeadFiles } from "../../git/repo.ts";
import { headSnapshot } from "../../git/snapshot.ts";
import { parseTarget } from "../../git/target.ts";
import type { GitHubClient } from "../../github/client.ts";
import {
  createGitHubClient,
  takePlatformSnapshot,
} from "../../github/client.ts";
import { findGitHubToken } from "../../github/token.ts";
import { HISTORY_CHECKS, historyBase } from "../../history/checks.ts";
import type { HistoryResult } from "../../history/evaluate.ts";
import { evaluateHistory } from "../../history/evaluate.ts";
import { activeRules, evaluateHygiene } from "../../hygiene/evaluate.ts";
import { planRemediation } from "../../remediation/plan.ts";
import type { WrittenOutputs } from "../../render/report-writer.ts";
import { writeOutputs } from "../../render/report-writer.ts";
import { renderTerminal } from "../../render/terminal.ts";
import type { TierRules } from "../../rules/load.ts";
import { loadTierRules } from "../../rules/load.ts";
import { withRunDir } from "../../run/tempdir.ts";
import { findGitleaks } from "../../tools/gitleaks.ts";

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

/** The checklist sections this version fills in. */
const COVERED_SECTIONS: readonly ChecklistSectionId[] = [
  "prerequisites",
  "questions",
  "code-analysis",
  "licensing",
  "commit-history",
  "hygiene",
  "metadata",
  "tracking",
];

/** What the check command needs from outside. Tests pass a fake GitHub client. */
export interface CheckDeps {
  github?: GitHubClient;
}

/** The checks of a module that crashed, all marked Couldn't check. */
function crashed(
  checks: readonly Pick<CheckInput, "id" | "section" | "title" | "level">[],
): (error: unknown) => CheckInput[] {
  return (error) => {
    const detail = error instanceof Error ? error.message : String(error);
    return checks.map((check) => ({
      ...check,
      status: "couldnt_check",
      message: `outbounder hit an internal error while checking this: ${detail}`,
      fix: null,
      legacy: null,
      override: null,
    }));
  };
}

function metadataChecks(
  metas: readonly CodeJsonCheckMeta[],
): Pick<CheckInput, "id" | "section" | "title" | "level">[] {
  return metas.map((meta) => ({ ...meta, section: "metadata" }));
}

/** The installed version of a dependency, from its package.json. */
function dependencyVersion(name: string): string {
  // Not every package exports its package.json, so look upward from the
  // entry point for the nearest one with this name.
  let url = new URL("package.json", import.meta.resolve(name));
  for (;;) {
    try {
      const pkg = JSON.parse(readFileSync(url, "utf8")) as {
        name?: string;
        version: string;
      };
      if (pkg.name === name) return pkg.version;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const parent = new URL("../package.json", url);
    if (parent.href === url.href) {
      throw new Error(`Internal error: can't find ${name}'s package.json.`);
    }
    url = parent;
  }
}

/** Runs the pipeline in BUILD_PLAN §3.3 with the modules built so far. */
async function runCheck(
  target: Target,
  tier: number,
  options: {
    allowPartial: boolean;
    version: string;
    decisions: LoadedDecisions | null;
  },
  deps: CheckDeps,
): Promise<{ report: Report; rules: TierRules }> {
  const rules = loadTierRules(1);
  let token: Promise<string | null> | undefined;
  const findToken = (): Promise<string | null> => (token ??= findGitHubToken());
  return withRunDir(async (runDir) => {
    const repo = await acquire(target, runDir, {
      allowPartial: options.allowPartial,
      token: target.kind === "github" ? await findToken() : null,
    });
    const { facts } = repo;
    const platform = await takePlatformSnapshot(
      deps.github ??
        createGitHubClient(facts.origin === null ? null : await findToken()),
      facts.origin,
    );
    const snapshot = headSnapshot(repo, join(runDir.path, "head"));
    const codeJson = readCodeJson(repo);
    const { languages, ...coreMetas } = CODEJSON_CHECKS;
    const gitleaks = await findGitleaks(runDir);
    const history = evaluateHistory({
      repo,
      runDir,
      mode: target.kind === "local" ? "local" : "github",
      platform,
      gitleaks,
    }).catch((error: unknown): HistoryResult => ({
      coverage: crashed(Object.values(HISTORY_CHECKS).map(historyBase))(error),
      scans: [],
      impoliteWords: null,
      hosts: null,
    }));
    const groups = await Promise.all([
      evaluateHygiene(repo, rules.rules).catch(
        crashed(
          activeRules(rules.rules).map(({ checkId, title, level }) => ({
            id: checkId,
            section: "hygiene",
            title,
            level,
          })),
        ),
      ),
      (async () => {
        const [data, license] = await Promise.all([
          codeJson,
          listHeadFiles(repo).then((files) =>
            readLicense(repo, files, rules.rules),
          ),
        ]);
        return [
          ...validityChecks(data),
          ...consistencyChecks(data, {
            tier,
            origin: facts.origin,
            license,
            platform,
          }),
        ];
      })().catch(crashed(metadataChecks(Object.values(coreMetas)))),
      codeJson
        .then((data) =>
          languagesCheck(data, async () => detectLanguages(await snapshot())),
        )
        .then((check) => [check])
        .catch(crashed(metadataChecks([languages]))),
    ]);
    const { coverage, scans, impoliteWords, hosts } = await history;
    const applied = applyDecisions({
      checks: groups.flat(),
      coverage,
      scans,
      hosts,
      decisions: options.decisions?.decisions ?? [],
    });
    const report = buildReport({
      tool: { name: "outbounder", version: options.version },
      versions: {
        rules: rules.rulesVersion,
        gitleaks: gitleaks.found ? gitleaks.tool.version : null,
        gitleaksPinned: gitleaks.found ? gitleaks.tool.pinned : null,
        codejsonCore: dependencyVersion("codejson-core"),
        linguist: dependencyVersion("linguist-js"),
        publicSuffixList: `tldts ${dependencyVersion("tldts")}`,
        impoliteWords,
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
      platform,
      inputs: { decisions: options.decisions?.hash ?? null },
      checks: applied.checks,
      findings: applied.findings,
      hosts,
      remediation: planRemediation({
        checks: applied.checks,
        findings: applied.findings,
        pullRequests: Math.max(
          facts.pullRequestRefs,
          platform.pullRequests ?? 0,
        ),
      }),
      decisions: applied.decisions,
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
  decisions?: string;
  allowPartial: boolean;
}

export function registerCheckCommand(
  program: Command,
  io: CliIo,
  setExitCode: (code: number) => void,
  version: string,
  deps: CheckDeps,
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
      "--decisions <file>",
      "the decisions file to apply (default: decisions.yaml in the --out folder)",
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

      let decisions: LoadedDecisions | null;
      try {
        decisions = await loadDecisions(
          options.decisions ?? join(options.out, "decisions.yaml"),
          options.decisions !== undefined,
        );
      } catch (error) {
        if (!(error instanceof DecisionsError)) throw error;
        io.err(`${error.message}\n`);
        setExitCode(EXIT_CODES.invalidDecisions);
        return;
      }

      let result: { report: Report; rules: TierRules };
      try {
        result = await runCheck(
          parsed.target,
          tier.tier,
          { allowPartial: options.allowPartial, version, decisions },
          deps,
        );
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
