import { accessSync, constants } from "node:fs";
import { delimiter, join } from "node:path";
import { styleText } from "node:util";
import type { Command } from "commander";
import type { CliIo } from "../io.ts";
import { formatCount } from "../../core/format.ts";
import { EXIT_CODES } from "../../core/summary.ts";
import { createGit, GitError } from "../../git/exec.ts";
import type { GitHubClient } from "../../github/client.ts";
import { createGitHubClient } from "../../github/client.ts";
import { findGitHubToken } from "../../github/token.ts";
import { withRunDir } from "../../run/tempdir.ts";
import { findGitleaks, PINNED_GITLEAKS_VERSION } from "../../tools/gitleaks.ts";
import { InstallError, installGitleaks } from "../../tools/install.ts";

const MIN_NODE_MAJOR = 26;
const INSTALL_HINT = `Run \`outbounder doctor --install-gitleaks\` to install gitleaks ${PINNED_GITLEAKS_VERSION}.`;

/** `problem` means `outbounder check` can't do its full job until it's fixed. */
type Health = "ok" | "warning" | "problem";

interface Line {
  health: Health;
  text: string;
}

const ICONS: Record<Health, string> = {
  ok: "✅",
  warning: "⚠️",
  problem: "❌",
};

/** What doctor needs from outside. Tests pass a fake GitHub client and environment. */
export interface DoctorDeps {
  github?: GitHubClient;
  env?: NodeJS.ProcessEnv;
}

/** The first executable called `name` on PATH, the way spawn would find it. */
function findOnPath(name: string, env: NodeJS.ProcessEnv): string | null {
  for (const dir of (env.PATH ?? "").split(delimiter)) {
    if (dir === "") continue;
    const candidate = join(dir, name);
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Not in this folder.
    }
  }
  return null;
}

function nodeLine(): Line {
  const version = process.versions.node;
  if (Number(version.split(".")[0]) >= MIN_NODE_MAJOR) {
    return { health: "ok", text: `Node ${version}` };
  }
  return {
    health: "problem",
    text: `Node ${version}: outbounder needs Node ${MIN_NODE_MAJOR} or later.`,
  };
}

async function toolLines(env: NodeJS.ProcessEnv): Promise<Line[]> {
  return withRunDir(async (runDir) => {
    let git: Line;
    try {
      const output = await createGit(runDir).run(["version"]);
      git = { health: "ok", text: output.replace(/^git version /, "git ") };
    } catch (error) {
      if (!(error instanceof GitError)) throw error;
      git = { health: "problem", text: error.message };
    }

    const lookup = await findGitleaks(runDir, env);
    if (!lookup.found) {
      return [
        git,
        { health: "problem", text: `${lookup.reason} ${INSTALL_HINT}` },
      ];
    }
    const { binary, version, pinned } = lookup.tool;
    const name = process.platform === "win32" ? "gitleaks.exe" : "gitleaks";
    const where =
      binary === "gitleaks"
        ? (findOnPath(name, env) ?? "on your PATH")
        : binary;
    const gitleaks: Line = pinned
      ? { health: "ok", text: `gitleaks ${version} (${where})` }
      : {
          health: "warning",
          text: `gitleaks ${version} (${where}): outbounder is tested with ${PINNED_GITLEAKS_VERSION}, so results may differ. ${INSTALL_HINT}`,
        };
    return [git, gitleaks];
  });
}

async function githubLines(
  deps: DoctorDeps,
  env: NodeJS.ProcessEnv,
): Promise<Line[]> {
  // The token itself is never printed; only whether there is one.
  const token = await findGitHubToken(env);
  const tokenLine: Line =
    token === null
      ? {
          health: "warning",
          text: "No GitHub token found. Public repos still work, with GitHub's lower rate limit. For private repos, set GITHUB_TOKEN or GH_TOKEN, or sign in with `gh auth login`.",
        }
      : { health: "ok", text: "GitHub token found" };

  const rate = await (deps.github ?? createGitHubClient(token)).rateLimit();
  const apiLine: Line = rate.available
    ? {
        health: "ok",
        text: `api.github.com is reachable (${formatCount(rate.value.remaining)} of ${formatCount(rate.value.limit)} requests left this hour)`,
      }
    : {
        health: "warning",
        text: `api.github.com isn't reachable: ${rate.reason} Checks that need GitHub will show Couldn't check.`,
      };
  return [tokenLine, apiLine];
}

export function registerDoctorCommand(
  program: Command,
  io: CliIo,
  setExitCode: (code: number) => void,
  deps: DoctorDeps,
): void {
  program
    .command("doctor")
    .description(
      "Check that everything outbounder needs is installed and reachable.",
    )
    .option(
      "--install-gitleaks",
      `download gitleaks ${PINNED_GITLEAKS_VERSION}, check its checksum, and install it for outbounder`,
      false,
    )
    .action(async (options: { installGitleaks: boolean }) => {
      const env = deps.env ?? process.env;
      let installFailed = false;
      if (options.installGitleaks) {
        io.out(`Installing gitleaks ${PINNED_GITLEAKS_VERSION}…\n`);
        try {
          const path = await installGitleaks({ env });
          io.out(
            `Installed gitleaks ${PINNED_GITLEAKS_VERSION} at ${path}\n\n`,
          );
        } catch (error) {
          if (!(error instanceof InstallError)) throw error;
          io.err(`${error.message}\n\n`);
          installFailed = true;
        }
      }

      const lines = [
        nodeLine(),
        ...(await toolLines(env)),
        ...(await githubLines(deps, env)),
      ];
      const style = (format: Parameters<typeof styleText>[0], text: string) =>
        io.color ? styleText(format, text, { validateStream: false }) : text;
      const problems = lines.filter((line) => line.health === "problem").length;
      const footer =
        problems === 0
          ? style("green", "outbounder is ready to run.")
          : style(
              "red",
              `Fix the ${problems === 1 ? "item" : "items"} marked ${ICONS.problem} before running outbounder check.`,
            );
      io.out(
        `${lines.map((line) => `${ICONS[line.health]} ${line.text}`).join("\n")}\n\n${footer}\n`,
      );
      setExitCode(
        problems > 0 || installFailed ? EXIT_CODES.blocked : EXIT_CODES.clear,
      );
    });
}
