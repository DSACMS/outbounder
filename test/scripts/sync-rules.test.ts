import { describe, expect, it, vi } from "vitest";
import {
  extendsPath,
  resolveRuleset,
  vendoredFiles,
  type FetchFile,
} from "../../scripts/sync-rules.ts";

const existence = (file: string) => ({
  type: "file-existence",
  options: { globsAny: [file], "file-name": file, "file-content": "" },
});

const parent = {
  version: 2,
  rules: {
    "readme-file-exists": { level: "error", rule: existence("README.md") },
    "security-file-exists": {
      level: "warning",
      rule: existence("SECURITY.md"),
    },
    "license-file-exists": { level: "error", rule: existence("LICENSE") },
  },
};

const child = {
  extends:
    "https://raw.githubusercontent.com/DSACMS/repo-scaffolder/main/tier0/%7B%7Bcookiecutter.project_slug%7D%7D/repolinter.json",
  version: 2,
  rules: {
    "security-file-exists": { level: "error" },
    "license-file-exists": { level: "warning", rule: existence("LICENSE.md") },
    "community-file-exists": {
      level: "error",
      rule: existence("COMMUNITY.md"),
    },
  },
};

const files: Record<string, unknown> = {
  "tier0/{{cookiecutter.project_slug}}/repolinter.json": parent,
  "tier1/{{cookiecutter.project_slug}}/repolinter.json": child,
};

const fetchFile: FetchFile = (path) => {
  if (!(path in files)) throw new Error(`unexpected fetch: ${path}`);
  return Promise.resolve(Buffer.from(JSON.stringify(files[path])));
};

describe("resolveRuleset", () => {
  it("merges the parent's rules into the child's by ID", async () => {
    const resolved = await resolveRuleset(
      "tier1/{{cookiecutter.project_slug}}/repolinter.json",
      fetchFile,
    );
    expect(resolved).not.toHaveProperty("extends");
    expect(resolved.rules).toEqual({
      // Parent only: kept as is.
      "readme-file-exists": parent.rules["readme-file-exists"],
      // The child sets only the level: the parent's rule is kept.
      "security-file-exists": {
        level: "error",
        rule: existence("SECURITY.md"),
      },
      // The child sets both: the child wins.
      "license-file-exists": child.rules["license-file-exists"],
      // Child only: added.
      "community-file-exists": child.rules["community-file-exists"],
    });
  });

  it("fetches the parent through the same fetcher, not from the URL's ref", async () => {
    const spy = vi.fn(fetchFile);
    await resolveRuleset(
      "tier1/{{cookiecutter.project_slug}}/repolinter.json",
      spy,
    );
    expect(spy.mock.calls.map(([path]) => path)).toEqual([
      "tier1/{{cookiecutter.project_slug}}/repolinter.json",
      "tier0/{{cookiecutter.project_slug}}/repolinter.json",
    ]);
  });
});

const SLUG = "{{cookiecutter.project_slug}}";
const extendsTier = (tier: number) =>
  `https://raw.githubusercontent.com/DSACMS/repo-scaffolder/main/tier${tier}/%7B%7Bcookiecutter.project_slug%7D%7D/repolinter.json`;
const GITLEAKS = '# CMS rules\n[[rules]]\nid = "cms-example"\n';

/** An upstream commit where each tier extends the one below it. */
function upstream(gitleaks: Record<number, string> = {}): FetchFile {
  const tiers: Record<string, unknown> = {
    0: parent,
    1: { ...child, extends: extendsTier(0) },
    2: { extends: extendsTier(1), rules: {} },
    3: { extends: extendsTier(2), rules: {} },
    // Sets only the level of a rule defined two tiers up.
    4: {
      extends: extendsTier(3),
      rules: { "community-file-exists": { level: "warning" } },
    },
  };
  return (path) => {
    const [dir = "", ...rest] = path.split("/");
    const tier = Number(dir.slice("tier".length));
    const file = rest.join("/");
    if (file === `${SLUG}/repolinter.json`) {
      return Promise.resolve(Buffer.from(JSON.stringify(tiers[tier])));
    }
    if (file === "checklist.md") {
      return Promise.resolve(Buffer.from(`## Tier ${tier}: Example\n`));
    }
    if (file === `${SLUG}/.github/.gitleaks.toml`) {
      return Promise.resolve(Buffer.from(gitleaks[tier] ?? GITLEAKS));
    }
    throw new Error(`unexpected fetch: ${path}`);
  };
}

describe("vendoredFiles", () => {
  it("writes each tier's resolved rules and checklist, and Tier 1's gitleaks file", async () => {
    const files = await vendoredFiles(
      upstream({ 3: GITLEAKS.replace("CMS rules", "CMS rules, tier 3") }),
    );
    expect(Object.keys(files).sort()).toEqual([
      "cms-gitleaks.toml",
      ...[1, 2, 3, 4].flatMap((t) => [
        `tier${t}/checklist.md`,
        `tier${t}/repolinter.json`,
      ]),
    ]);
    expect(String(files["cms-gitleaks.toml"])).toBe(GITLEAKS);
    const tier4 = JSON.parse(String(files["tier4/repolinter.json"])) as {
      rules: Record<string, unknown>;
    };
    expect(tier4).not.toHaveProperty("extends");
    // The grandchild's level, with the rule body from Tier 1.
    expect(tier4.rules["community-file-exists"]).toEqual({
      level: "warning",
      rule: existence("COMMUNITY.md"),
    });
  });

  it("fails when a tier's gitleaks rules differ from Tier 1's", async () => {
    await expect(
      vendoredFiles(upstream({ 2: `${GITLEAKS}regex = "other"\n` })),
    ).rejects.toThrow("Tier 2's .gitleaks.toml has different rules");
  });
});

describe("extendsPath", () => {
  it("refuses a parent outside repo-scaffolder", () => {
    expect(() =>
      extendsPath("https://example.com/other/repo/main/repolinter.json"),
    ).toThrow("outside DSACMS/repo-scaffolder");
  });
});
