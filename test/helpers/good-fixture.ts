import type { GitHubClient } from "../../src/github/client.ts";
import { activeRules } from "../../src/hygiene/evaluate.ts";
import type { Tier } from "../../src/rules/load.ts";
import { loadTierRules } from "../../src/rules/load.ts";
import type { FixtureRepo } from "./fixture-repo.ts";
import { fakeGitHub } from "./fake-github.ts";
import { createFixtureRepo } from "./fixture-repo.ts";

const REPO_URL = "https://github.com/DSACMS/good-example";

/** What GitHub says about the good fixture. Its code.json lists these topics. */
export const GOOD_GITHUB: GitHubClient = fakeGitHub({
  topics: ["cms", "open-source"],
  pullRequests: 0,
});

/** A code.json that passes the CMS schema, with every required field filled in. */
export function validCodeJson(tier: Tier = 1): Record<string, unknown> {
  return {
    name: "good-example",
    description: "A fully compliant example project.",
    longDescription:
      "This example project exists so outbounder's tests have a repository that passes every check. It has every required file and section, and a code.json that agrees with the repo.",
    status: "Development",
    permissions: {
      licenses: [{ name: "CC0-1.0", URL: `${REPO_URL}/blob/main/LICENSE` }],
      usageType: ["openSource"],
      exemptionText: "",
    },
    organization: "Centers for Medicare & Medicaid Services",
    repositoryURL: REPO_URL,
    repositoryHost: "github.com/DSACMS",
    repositoryVisibility: "private",
    vcs: "git",
    laborHours: 10,
    reuseFrequency: { forks: 0, clones: 0 },
    platforms: ["web"],
    categories: ["healthcare"],
    softwareType: "library",
    languages: ["TypeScript"],
    maintenance: "internal",
    contractNumber: ["none"],
    SBOM: `${REPO_URL}/network/dependencies`,
    date: {},
    tags: ["cms", "open-source"],
    contact: { email: "opensource@example.com", name: "Example Team" },
    feedbackMechanism: `${REPO_URL}/issues`,
    AIUseCaseID: "0",
    localisation: false,
    repositoryType: "libraries",
    userInput: false,
    fismaLevel: "low",
    group: "CMS/OA/DSAC",
    projects: ["example"],
    subsetInHealthcare: ["operational"],
    userType: ["government"],
    maturityModelTier: tier,
  };
}

const FILLER = "This part is filled in with details about the project.";

/** A rule's template text with comments removed and template text filled in. */
function filledIn(template: string, fallbackHeading: string | null): string {
  const text = template
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\{\{\s*cookiecutter\.[^}]*\}\}/g, "example")
    .replace(/\{[A-Za-z][A-Za-z0-9_ .()-]*\}/g, "Example")
    .trim();
  const heading =
    /^#{1,6} /m.test(text) || fallbackHeading === null
      ? ""
      : `## ${fallbackHeading}\n`;
  return `${heading}${text}\n\n${FILLER}\n`;
}

/**
 * The files of a repo that's fully compliant for the tier, built from that
 * tier's own rule templates so it keeps up when the rules change.
 */
export function goodFixtureFiles(tier: Tier = 1): Record<string, string> {
  const files: Record<string, string> = {};
  // Existence templates (the file's title) come first, so sections follow them.
  const rules = activeRules(loadTierRules(tier).rules).sort(
    (a, b) =>
      Number(a.rule.type === "file-contents") -
      Number(b.rule.type === "file-contents"),
  );
  for (const { rule } of rules) {
    const name = rule.options["file-name"];
    const template = rule.options["file-content"];
    const heading = rule.type === "file-contents" ? rule.options.content : null;
    files[name] ??= "";
    if (heading === null && template.trim() === "") continue;
    files[name] += `${filledIn(template, heading)}\n`;
  }
  // A recognizable license text (still matching the LICENSE rule), a
  // code.json that agrees with the repo, and code in the language it lists.
  files.LICENSE = `Creative Commons Legal Code\n\nCC0 1.0 Universal\n\n${files.LICENSE}`;
  files["code.json"] = `${JSON.stringify(validCodeJson(tier), null, 2)}\n`;
  files["src/index.ts"] = 'export const greeting: string = "hello";\n';
  return files;
}

/** The good fixture repo. Check it with GOOD_GITHUB as the GitHub client. */
export async function createGoodFixture(tier: Tier = 1): Promise<FixtureRepo> {
  const fixture = await createFixtureRepo({
    commits: [
      {
        id: "a",
        message: "Add the project files",
        files: goodFixtureFiles(tier),
      },
    ],
    branches: { main: "a" },
    checkout: { branch: "main" },
  });
  await fixture.git.run(["remote", "add", "origin", `${REPO_URL}.git`], {
    cwd: fixture.path,
  });
  return fixture;
}
