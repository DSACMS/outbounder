// Refreshes the vendored repo-scaffolder rules in rules/ from one commit.
// Run it with `npm run sync-rules -- [--ref <branch, tag or sha>]`.

import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { z } from "zod";
import { sha256Hex } from "../src/core/canonical.ts";
import { findGitHubToken } from "../src/github/token.ts";
import { RULES_DIR, rulesetSchema } from "../src/rules/load.ts";

const REPO = "DSACMS/repo-scaffolder";
const SLUG = "{{cookiecutter.project_slug}}";

/** Fetches a repo-scaffolder file, by repo path, at the commit being synced. */
export type FetchFile = (path: string) => Promise<Buffer>;

type RawRule = Record<string, unknown>;
type RawRuleset = { rules: Record<string, RawRule> } & Record<string, unknown>;

// Only the shape the merge relies on. The merged result gets the full check.
const rawRulesetSchema = z.looseObject({
  extends: z.string().optional(),
  rules: z.record(z.string(), z.looseObject({})),
});

/**
 * Merges rules by ID the way repolinter does: the child's fields win, so a
 * child that sets only `level` keeps the parent's `rule`. Child-only rules
 * are added.
 */
export function mergeRules(
  parent: Record<string, RawRule>,
  child: Record<string, RawRule>,
): Record<string, RawRule> {
  const merged = { ...parent };
  for (const [id, rule] of Object.entries(child)) {
    merged[id] = { ...parent[id], ...rule };
  }
  return merged;
}

const RAW_PREFIX = `https://raw.githubusercontent.com/${REPO}/`;

/** The repo path an `extends` URL points at, ignoring the ref in the URL. */
export function extendsPath(url: string): string {
  if (!url.startsWith(RAW_PREFIX)) {
    throw new Error(`"extends" points outside ${REPO}: ${url}`);
  }
  const [, ...path] = url.slice(RAW_PREFIX.length).split("/");
  return decodeURIComponent(path.join("/"));
}

/**
 * Reads a ruleset and follows its `extends` chain through `fetchFile`, so
 * every parent comes from the same commit, not from whatever ref the URL
 * names (upstream's URLs say `main`).
 */
export async function resolveRuleset(
  path: string,
  fetchFile: FetchFile,
): Promise<RawRuleset> {
  const raw: unknown = JSON.parse((await fetchFile(path)).toString("utf8"));
  const { extends: parentUrl, ...ruleset } = rawRulesetSchema.parse(raw);
  if (parentUrl === undefined) return ruleset;
  const parent = await resolveRuleset(extendsPath(parentUrl), fetchFile);
  return {
    ...parent,
    ...ruleset,
    rules: mergeRules(parent.rules, ruleset.rules),
  };
}

async function github(
  path: string,
  accept: string,
  token: string | null,
): Promise<Buffer> {
  const response = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    headers: {
      Accept: accept,
      "User-Agent": "outbounder-sync-rules",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status} for ${path}.`);
  }
  return Buffer.from(await response.arrayBuffer());
}

async function syncRules(ref: string): Promise<void> {
  const token = await findGitHubToken();
  const sha = (
    await github(
      `commits/${encodeURIComponent(ref)}`,
      "application/vnd.github.sha",
      token,
    )
  ).toString("utf8");
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error(`GitHub didn't return a commit SHA for ${ref}.`);
  }

  const fetchFile: FetchFile = (path) =>
    github(
      `contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${sha}`,
      "application/vnd.github.raw",
      token,
    );

  const ruleset = await resolveRuleset(
    `tier1/${SLUG}/repolinter.json`,
    fetchFile,
  );
  // Fail here, not at run time, if upstream uses something we don't support.
  rulesetSchema.parse(ruleset);

  const outputs: Record<string, string | Buffer> = {
    "tier1/repolinter.json": `${JSON.stringify(ruleset, null, 2)}\n`,
    "tier1/checklist.md": await fetchFile("tier1/checklist.md"),
    "cms-gitleaks.toml": await fetchFile(
      `tier1/${SLUG}/.github/.gitleaks.toml`,
    ),
  };

  mkdirSync(new URL("tier1/", RULES_DIR), { recursive: true });
  const files: Record<string, string> = {};
  for (const [path, data] of Object.entries(outputs)) {
    writeFileSync(new URL(path, RULES_DIR), data);
    files[path] = sha256Hex(data);
  }
  const source = { repo: REPO, ref, sha, files };
  writeFileSync(
    new URL("SOURCE.json", RULES_DIR),
    `${JSON.stringify(source, null, 2)}\n`,
  );
  console.log(`Synced rules/ from ${REPO}@${sha.slice(0, 12)} (${ref}).`);
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { ref: { type: "string", default: "main" } },
  });
  await syncRules(values.ref);
}
