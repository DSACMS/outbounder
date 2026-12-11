// Runs `outbounder check` on past outbounds, each at the commit that was
// reviewed, and writes one CSV row per repo to compare with the manual
// reviews (docs/ACCURACY.md).
// Run it with `node scripts/accuracy-run.ts <list file> [--out <dir>]`.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { CheckDeps } from "../src/cli/commands/check.ts";
import { main } from "../src/cli/main.ts";
import type { Report } from "../src/core/types.ts";
import { githubCloneCommand } from "../src/git/acquire.ts";
import { createGit, exit1AsNull } from "../src/git/exec.ts";
import { parseTarget } from "../src/git/target.ts";
import { findGitHubToken } from "../src/github/token.ts";
import type { RunDir } from "../src/run/tempdir.ts";
import { withRunDir } from "../src/run/tempdir.ts";

export interface AccuracyEntry {
  target: string;
  commit: string;
}

/** Parses `<path or ORG/REPO>@<commit>` lines. Blank lines and `#` comments are skipped. */
export function parseList(text: string): AccuracyEntry[] {
  const entries: AccuracyEntry[] = [];
  for (const [i, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    // A local path may contain "@", so the commit is after the last one.
    const at = line.lastIndexOf("@");
    const target = line.slice(0, at);
    const commit = line.slice(at + 1);
    if (at <= 0 || !/^[0-9a-f]{7,40}$/i.test(commit)) {
      throw new Error(
        `Line ${i + 1} should look like <path or ORG/REPO>@<commit>, with the commit as a SHA: ${line}`,
      );
    }
    entries.push({ target, commit });
  }
  return entries;
}

/**
 * Mirrors the repo into the run folder with HEAD detached at the commit, so
 * `check` reviews that commit and the source repo is never touched. The
 * mirror keeps the source's GitHub origin.
 */
async function pinnedMirror(
  entry: AccuracyEntry,
  runDir: RunDir,
): Promise<string> {
  const parsed = parseTarget(entry.target);
  if (!parsed.ok) throw new Error(parsed.message);
  const { target } = parsed;
  const git = createGit(runDir);
  const dest = join(runDir.path, "pinned.git");
  if (target.kind === "github") {
    const clone = githubCloneCommand(
      target.owner,
      target.repo,
      await findGitHubToken(),
      dest,
    );
    await git.run(clone.args, { env: clone.env });
  } else if (target.kind === "local") {
    await git.run(["clone", "--mirror", "--quiet", target.path, dest]);
    const origin = await exit1AsNull(
      git.run(["config", "--get", "remote.origin.url"], { cwd: target.path }),
    );
    await git.run(
      origin === null
        ? ["remote", "remove", "origin"]
        : ["config", "remote.origin.url", origin],
      { cwd: dest },
    );
  } else {
    throw new Error(`Internal error: ${target.kind} targets aren't listed.`);
  }
  const sha = await exit1AsNull(
    git.run(["rev-parse", "--verify", "-q", `${entry.commit}^{commit}`], {
      cwd: dest,
    }),
  );
  if (sha === null) {
    throw new Error(`${entry.target} has no commit ${entry.commit}.`);
  }
  await git.run(["update-ref", "--no-deref", "HEAD", sha], { cwd: dest });
  return dest;
}

/** A CSV field, quoted when it has to be. */
function csvField(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/**
 * Checks each entry into its own folder under `outDir` and returns the CSV:
 * the repo, the commit, the result and each check's status. A repo that
 * couldn't be checked gets the result `couldnt_run` and no statuses.
 */
export async function accuracyRun(
  entries: readonly AccuracyEntry[],
  outDir: string,
  log: (line: string) => void,
  deps: CheckDeps = {},
): Promise<string> {
  const rows: { entry: AccuracyEntry; report: Report | null }[] = [];
  for (const [i, entry] of entries.entries()) {
    const slug = entry.target.replace(/[^A-Za-z0-9._-]+/g, "-");
    const out = join(outDir, `${String(i + 1).padStart(2, "0")}-${slug}`);
    let errors = "";
    const io = {
      out: () => {},
      err: (text: string) => {
        errors += text;
      },
      color: false,
    };
    let report: Report | null = null;
    try {
      const code = await withRunDir(async (runDir) =>
        main(
          [
            "check",
            await pinnedMirror(entry, runDir),
            "--tier",
            "1",
            "--out",
            out,
          ],
          io,
          deps,
        ),
      );
      if (code === 0 || code === 1) {
        report = JSON.parse(
          await readFile(join(out, "report.json"), "utf8"),
        ) as Report;
      }
    } catch (error) {
      errors += error instanceof Error ? error.message : String(error);
    }
    log(
      `${entry.target}@${entry.commit}: ${report?.summary.result ?? `couldn't run. ${errors.trim()}`}`,
    );
    rows.push({ entry, report });
  }

  const checkIds = [
    ...new Set(rows.flatMap((r) => r.report?.checks.map((c) => c.id) ?? [])),
  ];
  const lines = [["repo", "commit", "result", ...checkIds]];
  for (const { entry, report } of rows) {
    const statuses = new Map(report?.checks.map((c) => [c.id, c.status]));
    lines.push([
      entry.target,
      entry.commit,
      report?.summary.result ?? "couldnt_run",
      ...checkIds.map((id) => statuses.get(id) ?? ""),
    ]);
  }
  return lines.map((line) => `${line.map(csvField).join(",")}\n`).join("");
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { out: { type: "string", default: "./accuracy-review" } },
  });
  const [list] = positionals;
  if (list === undefined || positionals.length > 1) {
    console.error(
      "Usage: node scripts/accuracy-run.ts <list file> [--out <dir>]",
    );
    process.exit(2);
  }
  const entries = parseList(await readFile(list, "utf8"));
  await mkdir(values.out, { recursive: true });
  const csv = await accuracyRun(entries, values.out, (line) => {
    console.log(line);
  });
  const csvPath = join(values.out, "accuracy.csv");
  await writeFile(csvPath, csv);
  console.log(`Wrote ${csvPath}.`);
}
