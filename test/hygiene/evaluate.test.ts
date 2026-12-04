import { describe, expect, it } from "vitest";
import type { CheckInput } from "../../src/core/report.ts";
import { acquire } from "../../src/git/acquire.ts";
import { evaluateHygiene } from "../../src/hygiene/evaluate.ts";
import { loadTierRules } from "../../src/rules/load.ts";
import { withRunDir } from "../../src/run/tempdir.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";
import { PARTIAL_CONTRIBUTING, SPEC_README } from "../helpers/spec-example.ts";

const { rules } = loadTierRules(1);

async function hygieneFor(
  files: Record<string, string>,
): Promise<Map<string, CheckInput>> {
  const fixture = await createFixtureRepo({
    commits: [{ id: "a", message: "files", files }],
    branches: { main: "a" },
    checkout: { branch: "main" },
  });
  try {
    const checks = await withRunDir(async (runDir) =>
      evaluateHygiene(
        await acquire({ kind: "local", path: fixture.path }, runDir, {
          allowPartial: false,
          token: null,
        }),
        rules,
      ),
    );
    return new Map(checks.map((check) => [check.id, check]));
  } finally {
    await fixture.cleanup();
  }
}

describe("evaluateHygiene", () => {
  it("checks the SPEC example README and a partial CONTRIBUTING.md", async () => {
    const checks = await hygieneFor({
      "README.md": SPEC_README,
      "CONTRIBUTING.md": PARTIAL_CONTRIBUTING,
    });
    const rows = [...checks.values()].map(
      (c) => `${c.id} ${c.level} ${c.status} repolinter:${c.legacy?.verdict}`,
    );
    expect(rows).toMatchInlineSnapshot(`
      [
        "hygiene.license-file-exists blocking fail repolinter:fail",
        "hygiene.security-file-exists blocking fail repolinter:fail",
        "hygiene.readme-file-exists blocking pass repolinter:pass",
        "hygiene.contributing-file-exists warning pass repolinter:pass",
        "hygiene.community-file-exists blocking fail repolinter:fail",
        "hygiene.license-contains-license blocking fail repolinter:pass",
        "hygiene.security-contains-security-and-responsible-disclosure-policy warning fail repolinter:pass",
        "hygiene.readme-contains-about-the-project blocking fail repolinter:pass",
        "hygiene.readme-contains-project-mission warning fail repolinter:fail",
        "hygiene.readme-contains-agency-mission warning fail repolinter:fail",
        "hygiene.readme-contains-team-mission warning fail repolinter:fail",
        "hygiene.readme-contains-core-team blocking fail repolinter:pass",
        "hygiene.readme-contains-documentation-index warning fail repolinter:fail",
        "hygiene.readme-contains-repository-structure warning fail repolinter:fail",
        "hygiene.readme-contains-development-and-software-delivery-lifecycle warning fail repolinter:fail",
        "hygiene.readme-contains-local-development warning fail repolinter:fail",
        "hygiene.readme-contains-coding-style-and-linters warning fail repolinter:fail",
        "hygiene.readme-contains-branching-model warning fail repolinter:fail",
        "hygiene.readme-contains-contributing warning fail repolinter:fail",
        "hygiene.readme-contains-codeowners warning fail repolinter:fail",
        "hygiene.readme-contains-community warning fail repolinter:pass",
        "hygiene.readme-contains-community-guidelines warning fail repolinter:fail",
        "hygiene.readme-contains-feedback warning fail repolinter:pass",
        "hygiene.readme-contains-glossary warning fail repolinter:fail",
        "hygiene.readme-contains-policies blocking fail repolinter:fail",
        "hygiene.readme-contains-open-source-policy blocking fail repolinter:fail",
        "hygiene.readme-contains-security-and-responsible-disclosure-policy blocking fail repolinter:fail",
        "hygiene.readme-contains-public-domain blocking fail repolinter:fail",
        "hygiene.readme-contains-sbom blocking fail repolinter:fail",
        "hygiene.contributing-contains-how-to-contribute warning fail repolinter:fail",
        "hygiene.contributing-contains-getting-started blocking pass repolinter:pass",
        "hygiene.contributing-contains-building-dependencies blocking fail repolinter:pass",
        "hygiene.contributing-contains-building-the-project blocking fail repolinter:fail",
        "hygiene.contributing-contains-workflow-and-branching warning fail repolinter:fail",
        "hygiene.contributing-contains-testing-conventions warning fail repolinter:fail",
        "hygiene.contributing-contains-coding-style-and-linters warning fail repolinter:fail",
        "hygiene.contributing-contains-writing-issues blocking fail repolinter:fail",
        "hygiene.contributing-contains-documentation warning fail repolinter:fail",
        "hygiene.contributing-contains-policies blocking pass repolinter:pass",
        "hygiene.contributing-contains-open-source-policy blocking pass repolinter:pass",
        "hygiene.contributing-contains-security-and-responsible-disclosure-policy blocking fail repolinter:fail",
        "hygiene.contributing-contains-public-domain blocking fail repolinter:fail",
        "hygiene.community-contains-table-of-project-members blocking fail repolinter:pass",
      ]
    `);

    expect(checks.get("hygiene.readme-contains-core-team")).toMatchObject({
      title: "README.md has a Core Team section",
      message:
        "The Core Team section is inside a comment, so readers can't see it. Move it out of the comment and fill it in.",
      fix: { file: "README.md" },
    });
    expect(checks.get("hygiene.readme-contains-feedback")?.message).toBe(
      "Replace the template text in the Feedback section: `{contact_email}`.",
    );
    expect(
      checks.get("hygiene.readme-contains-about-the-project")?.message,
    ).toBe("The About the Project section has a heading but nothing under it.");
    expect(checks.get("hygiene.readme-contains-community")).toMatchObject({
      message: "Add a `## Community` section to README.md.",
      fix: { snippet: expect.stringContaining("## Community") },
    });
    expect(
      checks.get("hygiene.community-contains-table-of-project-members"),
    ).toMatchObject({
      message: "COMMUNITY.md is missing.",
      legacy: { verdict: "pass" },
    });
  });

  it.each([
    ["docs/CONTRIBUTING.md", "hygiene.contributing-file-exists"],
    [".github/SECURITY.md", "hygiene.security-file-exists"],
    ["license.md", "hygiene.license-file-exists"],
  ])("accepts %s for %s", async (path, id) => {
    const checks = await hygieneFor({ [path]: "# Placeholder\n" });
    expect(checks.get(id)?.status).toBe("pass");
  });

  it("reads sections from files outside the top folder", async () => {
    const checks = await hygieneFor({
      ".github/SECURITY.md":
        "# Security and Responsible Disclosure Policy\nReport issues through the program.\n",
    });
    expect(
      checks.get(
        "hygiene.security-contains-security-and-responsible-disclosure-policy",
      )?.status,
    ).toBe("pass");
  });

  it("ignores a byte order mark before the first heading", async () => {
    const checks = await hygieneFor({
      "README.md": "﻿## About the Project\nIt validates claim files.\n",
    });
    expect(
      checks.get("hygiene.readme-contains-about-the-project")?.status,
    ).toBe("pass");
  });

  it("skips rules that are off", async () => {
    const checks = await hygieneFor({ "README.md": SPEC_README });
    expect(checks.has("hygiene.readme-contains-project-vision")).toBe(false);
  });
});
