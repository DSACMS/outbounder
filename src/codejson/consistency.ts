import picomatch from "picomatch";
import type { CheckInput } from "../core/report.ts";
import { compareCodePoints } from "../core/sort.ts";
import type { PlatformSnapshot } from "../core/types.ts";
import type { Repo } from "../git/repo.ts";
import { normalizeGitHubOrigin, readHeadFile } from "../git/repo.ts";
import type { Ruleset, Tier } from "../rules/load.ts";
import type { LicenseId } from "./license.ts";
import { codeJsonNameMatches, detectLicense } from "./license.ts";
import type { CodeJson, CodeJsonCheckMeta } from "./validate.ts";
import { baseCheck, CODEJSON_CHECKS, notComparable } from "./validate.ts";

/** The repo facts code.json is compared with. */
export interface RepoSide {
  tier: Tier;
  /** `github.com/org/repo`, or null when there's no GitHub origin. */
  origin: string | null;
  /** The LICENSE file and what it was detected as; null when there's none. */
  license: { path: string; id: LicenseId | null } | null;
  platform: PlatformSnapshot;
}

/**
 * Finds the LICENSE file with the same globs as the tier's LICENSE existence
 * rule, and detects its license. With several matches, the first path in
 * code-point order is used.
 */
export async function readLicense(
  repo: Repo,
  files: readonly string[],
  rules: Ruleset["rules"],
): Promise<RepoSide["license"]> {
  const rule = Object.values(rules)
    .map((r) => r.rule)
    .find(
      (r) =>
        r.type === "file-existence" && r.options["file-name"] === "LICENSE",
    );
  if (rule?.type !== "file-existence") {
    throw new Error(
      "Internal error: the tier rules have no LICENSE file rule.",
    );
  }
  const match = picomatch(rule.options.globsAny, {
    nocase: rule.options.nocase ?? false,
  });
  const path = files.filter((p) => match(p)).sort(compareCodePoints)[0];
  if (path === undefined) return null;
  const text = new TextDecoder("utf-8").decode(await readHeadFile(repo, path));
  return { path, id: detectLicense(text) };
}

type Data = Extract<CodeJson, { kind: "valid" }>["data"];

function pass(meta: CodeJsonCheckMeta, message: string | null): CheckInput {
  return { ...baseCheck(meta), status: "pass", message, fix: null };
}

function fail(
  meta: CodeJsonCheckMeta,
  message: string,
  summary: string,
  steps: string[],
): CheckInput {
  return {
    ...baseCheck(meta),
    status: "fail",
    message,
    fix: { summary, steps, file: "code.json", snippet: null },
  };
}

function couldntCheck(meta: CodeJsonCheckMeta, message: string): CheckInput {
  return { ...baseCheck(meta), status: "couldnt_check", message, fix: null };
}

function tierCheck(data: Data, tier: Tier): CheckInput {
  const meta = CODEJSON_CHECKS.tier;
  const listed = data.maturityModelTier;
  if (listed === tier) {
    return pass(
      meta,
      `This review is for Tier ${tier}, and code.json says Tier ${listed}.`,
    );
  }
  return fail(
    meta,
    `This review is for Tier ${tier}, but code.json says Tier ${listed}.`,
    `Make code.json's tier match the tier being reviewed.`,
    [
      `If the project is Tier ${tier}, set \`maturityModelTier\` to ${tier} in code.json.`,
      listed === 0
        ? "Tier 0 is for repos that stay private, so it has no outbound checklist."
        : `If it's really Tier ${listed}, rerun outbounder with \`--tier ${listed}\` instead.`,
    ],
  );
}

function licenseCheck(data: Data, license: RepoSide["license"]): CheckInput {
  const meta = CODEJSON_CHECKS.license;
  const names = data.permissions.licenses.map((l) => l.name);
  const listed = names.length === 0 ? "no license" : names.join(", ");
  if (license === null) {
    return couldntCheck(
      meta,
      "There's no LICENSE file to compare code.json with.",
    );
  }
  if (license.id === null) {
    return couldntCheck(
      meta,
      `outbounder doesn't recognize the license text in ${license.path}, so a person needs to check that it matches code.json (${listed}).`,
    );
  }
  const { id } = license;
  if (names.some((name) => codeJsonNameMatches(name, id))) {
    return pass(
      meta,
      `${license.path} is ${id}, and code.json lists ${listed}.`,
    );
  }
  return fail(
    meta,
    `${license.path} is ${id}, but code.json lists ${listed}.`,
    "Make code.json's license match the LICENSE file.",
    [
      `If ${id} is the right license, set \`permissions.licenses[].name\` in code.json to match it.`,
      `If code.json is right, replace ${license.path} with that license's standard text.`,
    ],
  );
}

function repositoryUrlCheck(data: Data, origin: string | null): CheckInput {
  const meta = CODEJSON_CHECKS.repositoryUrl;
  if (origin === null) {
    return couldntCheck(
      meta,
      "The repo has no GitHub origin, so there's nothing to compare `repositoryURL` with.",
    );
  }
  const listed = data.repositoryURL;
  const normalized = normalizeGitHubOrigin(listed);
  if (
    normalized !== null &&
    normalized.toLowerCase() === origin.toLowerCase()
  ) {
    return pass(meta, null);
  }
  const what =
    listed === ""
      ? "code.json has no `repositoryURL`"
      : `code.json's \`repositoryURL\` is ${listed}`;
  return fail(
    meta,
    `${what}, but the repo is https://${origin}.`,
    "Set code.json's repositoryURL to the repo's URL.",
    [
      `Set \`repositoryURL\` in code.json to https://${origin}.`,
      "If the repo moves at outbound, a person can override this with a reason.",
    ],
  );
}

function usageTypeCheck(data: Data): CheckInput {
  const meta = CODEJSON_CHECKS.usageType;
  const exemptions = data.permissions.usageType.filter((u) =>
    u.startsWith("exemptBy"),
  );
  if (exemptions.length === 0) return pass(meta, null);
  const list = exemptions.map((e) => `\`${e}\``).join(", ");
  return fail(
    meta,
    `code.json lists ${list} as its usage type, which exempts the code from being shared.`,
    "Remove the exemption from code.json's usage type.",
    [
      'If the code is being released as open source, set `permissions.usageType` to `["openSource"]` and clear `exemptionText`.',
      "If the exemption is right, the repo shouldn't be made public. Talk to the OSPO.",
    ],
  );
}

function tagsCheck(data: Data, platform: PlatformSnapshot): CheckInput {
  const meta = CODEJSON_CHECKS.tags;
  if (!platform.available || platform.topics === null) {
    return couldntCheck(
      meta,
      `outbounder couldn't read the repo's GitHub topics: ${platform.reason ?? "GitHub wasn't available"}`,
    );
  }
  const tags = new Set(data.tags.map((t) => t.toLowerCase()));
  const missing = platform.topics.filter((t) => !tags.has(t.toLowerCase()));
  if (missing.length === 0) return pass(meta, null);
  const list = missing.map((t) => `\`${t}\``).join(", ");
  return fail(
    meta,
    `These GitHub topics aren't in code.json's tags: ${list}.`,
    "Add the repo's GitHub topics to code.json's tags.",
    [`Add ${list} to \`tags\` in code.json.`],
  );
}

/** The checks that compare code.json with the repo and GitHub (SPEC §4). */
export function consistencyChecks(
  codeJson: CodeJson,
  repo: RepoSide,
): CheckInput[] {
  const metas = [
    CODEJSON_CHECKS.tier,
    CODEJSON_CHECKS.license,
    CODEJSON_CHECKS.repositoryUrl,
    CODEJSON_CHECKS.usageType,
    CODEJSON_CHECKS.tags,
  ];
  if (codeJson.kind !== "valid") {
    return metas.map((meta) => notComparable(meta, codeJson));
  }
  const { data } = codeJson;
  return [
    tierCheck(data, repo.tier),
    licenseCheck(data, repo.license),
    repositoryUrlCheck(data, repo.origin),
    usageTypeCheck(data),
    tagsCheck(data, repo.platform),
  ];
}
