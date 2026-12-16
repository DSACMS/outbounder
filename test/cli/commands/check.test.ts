import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseTier } from "../../../src/cli/commands/check.ts";
import { main } from "../../../src/cli/main.ts";
import type { Report } from "../../../src/core/types.ts";
import { SECTION_IDS } from "../../../src/core/types.ts";
import type { GitHubClient } from "../../../src/github/client.ts";
import { loadTierRules, TIERS } from "../../../src/rules/load.ts";
import type { FixtureRepo } from "../../helpers/fixture-repo.ts";
import { createFixtureRepo } from "../../helpers/fixture-repo.ts";
import { fakeGitHub } from "../../helpers/fake-github.ts";
import { itWithGitleaks } from "../../helpers/gitleaks.ts";
import { expectGolden } from "../../helpers/golden.ts";
import {
  plantedSecrets,
  plantedSecretsSpec,
} from "../../helpers/planted-secrets.ts";
import {
  createGoodFixture,
  GOOD_GITHUB,
  goodFixtureFiles,
  validCodeJson,
} from "../../helpers/good-fixture.ts";
import {
  PARTIAL_CONTRIBUTING,
  SPEC_README,
} from "../../helpers/spec-example.ts";

describe("parseTier", () => {
  it.each([1, 2, 3, 4])("accepts tier %i", (tier) => {
    expect(parseTier(String(tier))).toEqual({ ok: true, tier });
  });

  it("asks for --tier when it's missing", () => {
    expect(parseTier(undefined)).toEqual({
      ok: false,
      message: "Add --tier. This version supports Tiers 1–4.",
    });
  });

  it.each(["0", "5"])("rejects tier %s", (raw) => {
    expect(parseTier(raw)).toEqual({
      ok: false,
      message: `There's no outbound checklist for Tier ${raw}. This version supports Tiers 1–4.`,
    });
  });

  it.each(["", "one", "1.0", "-1", " 1"])(
    "rejects %j as not a whole number",
    (raw) => {
      const result = parseTier(raw);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.message).toBe(
        "--tier must be a whole number, like --tier 1. This version supports Tiers 1–4.",
      );
    },
  );
});

const MESSY_GITHUB = fakeGitHub({ topics: ["claims", "cms"], pullRequests: 3 });

async function run(
  ...args: string[]
): Promise<{ code: number; out: string; err: string }> {
  return runWith(MESSY_GITHUB, ...args);
}

async function runWith(
  github: GitHubClient,
  ...args: string[]
): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const io = {
    out: (text: string) => {
      out += text;
    },
    err: (text: string) => {
      err += text;
    },
    color: false,
  };
  const code = await main(args, io, { github });
  return { code, out, err };
}

/** A schema-valid code.json that disagrees with the messy repo in every way it can. */
const MESSY_CODE_JSON = {
  ...validCodeJson(),
  permissions: {
    licenses: [{ name: "MIT", URL: "" }],
    usageType: ["exemptByCIO"],
    exemptionText: "Kept private for now.",
  },
  repositoryURL: "https://github.com/DSACMS/some-other-repo",
  languages: ["Python"],
  contractNumber: [],
  tags: ["cms"],
  maturityModelTier: 2,
};

async function createMessyFixture(): Promise<FixtureRepo> {
  const fixture = await createFixtureRepo({
    commits: [
      {
        id: "a",
        message: "Start the project",
        files: {
          "README.md": SPEC_README,
          "CONTRIBUTING.md": PARTIAL_CONTRIBUTING,
          "license.md": "Public domain dedication. See the license text.\n",
          ".github/SECURITY.md":
            "# Security and Responsible Disclosure Policy\nReport problems through the CMS program.\n",
          "code.json": `${JSON.stringify(MESSY_CODE_JSON, null, 2)}\n`,
        },
      },
    ],
    branches: { main: "a" },
    checkout: { branch: "main" },
  });
  await fixture.git.run(
    ["remote", "add", "origin", "https://github.com/DSACMS/messy-example.git"],
    { cwd: fixture.path },
  );
  return fixture;
}

describe("outbounder check", () => {
  const cleanups: (() => Promise<void>)[] = [];
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0)) await cleanup();
  });

  async function tempOut(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "outbounder-out-"));
    cleanups.push(() => rm(dir, { recursive: true, force: true }));
    return join(dir, "review");
  }

  async function fixture(
    create: () => Promise<FixtureRepo>,
  ): Promise<FixtureRepo> {
    const repo = await create();
    cleanups.push(repo.cleanup);
    return repo;
  }

  itWithGitleaks(
    "matches the golden report.json and checklist.md for a messy repo, and exits 1",
    async () => {
      const repo = await fixture(createMessyFixture);
      const out = await tempOut();
      const result = await run("check", repo.path, "--tier", "1", "--out", out);
      expect(result.code).toBe(1);
      expect(result.err).toBe("");
      expect(result.out).toContain("Blocked: ");
      expect(result.out).toContain("…and ");
      await expectGolden(
        "messy/report.json",
        await readFile(join(out, "report.json"), "utf8"),
      );
      await expectGolden(
        "messy/checklist.md",
        await readFile(join(out, "checklist.md"), "utf8"),
      );
    },
  );

  describe.each(TIERS)("the Tier %i good fixture", (tier) => {
    itWithGitleaks("is clear and exits 0", async () => {
      const repo = await fixture(() => createGoodFixture(tier));
      const out = await tempOut();
      const result = await runWith(
        GOOD_GITHUB,
        "check",
        repo.path,
        "--tier",
        String(tier),
        "--out",
        out,
      );
      expect(result.out).toContain("Clear: every blocking check passes.");
      expect(result.code).toBe(0);
      const report = JSON.parse(
        await readFile(join(out, "report.json"), "utf8"),
      ) as Report;
      expect(report.summary).toMatchObject({ result: "clear", fail: 0 });
      expect(report.subject.tier).toBe(tier);
      expect(report.notCovered.includes("openssf-scorecard")).toBe(tier === 4);

      const checklist = await readFile(join(out, "checklist.md"), "utf8");
      expect(checklist).toContain(`\n## Tier ${tier}:`);
      for (const id of ["summary", "review-content", ...SECTION_IDS]) {
        expect(checklist).toContain(`<!-- outbounder:begin ${id} -->`);
      }
      // The Scorecard section is left exactly as the template has it.
      const { checklist: template } = loadTierRules(tier);
      const scorecard = /### Review OpenSSF Scorecard\n[\s\S]*?\n(?=### )/.exec(
        template,
      );
      expect(scorecard !== null).toBe(tier === 4);
      if (scorecard !== null) expect(checklist).toContain(scorecard[0]);
    });
  });

  itWithGitleaks(
    "blocks a Tier 2 repo without CODE_OF_CONDUCT.md",
    async () => {
      const files = goodFixtureFiles(2);
      delete files["CODE_OF_CONDUCT.md"];
      const repo = await fixture(() =>
        createFixtureRepo({
          commits: [{ id: "a", message: "Add the project files", files }],
          branches: { main: "a" },
          checkout: { branch: "main" },
        }),
      );
      const out = await tempOut();
      const result = await runWith(
        GOOD_GITHUB,
        "check",
        repo.path,
        "--tier",
        "2",
        "--out",
        out,
      );
      expect(result.code).toBe(1);
      const report = JSON.parse(
        await readFile(join(out, "report.json"), "utf8"),
      ) as Report;
      expect(
        report.checks.find(
          (c) => c.id === "hygiene.code-of-conduct-file-exists",
        ),
      ).toMatchObject({ level: "blocking", status: "fail" });
    },
  );

  it("writes identical bytes on two runs", async () => {
    const repo = await fixture(createMessyFixture);
    const [first, second] = [await tempOut(), await tempOut()];
    await run("check", repo.path, "--tier", "1", "--out", first);
    await run("check", repo.path, "--tier", "1", "--out", second);
    for (const name of ["report.json", "checklist.md"]) {
      expect(await readFile(join(second, name))).toEqual(
        await readFile(join(first, name)),
      );
    }
  });

  it("keeps a person's edits outside the markers and replaces what's inside", async () => {
    const repo = await fixture(createMessyFixture);
    const out = await tempOut();
    await run("check", repo.path, "--tier", "1", "--out", out);
    const path = join(out, "checklist.md");
    const original = await readFile(path, "utf8");
    const edited = original
      .replace(
        "- [ ] **Cost Savings**",
        "- [x] **Cost Savings**\n\nWe save money.",
      )
      .replace("**outbounder result: Blocked.**", "Someone typed over this.");
    await writeFile(path, edited);

    const result = await run("check", repo.path, "--tier", "1", "--out", out);
    expect(result.out).not.toContain("Warning:");
    const rerendered = await readFile(path, "utf8");
    expect(rerendered).toContain("- [x] **Cost Savings**\n\nWe save money.");
    expect(rerendered).toBe(
      original.replace(
        "- [ ] **Cost Savings**",
        "- [x] **Cost Savings**\n\nWe save money.",
      ),
    );
  });

  it("warns and leaves the spot alone when a block's markers are missing", async () => {
    const repo = await fixture(createMessyFixture);
    const out = await tempOut();
    await run("check", repo.path, "--tier", "1", "--out", out);
    const path = join(out, "checklist.md");
    const withoutHygiene = (await readFile(path, "utf8")).replace(
      /<!-- outbounder:begin hygiene -->[\s\S]*<!-- outbounder:end hygiene -->/,
      "My own notes.",
    );
    await writeFile(path, withoutHygiene);
    const result = await run("check", repo.path, "--tier", "1", "--out", out);
    expect(result.out).toContain(
      'Warning: checklist.md is missing the outbounder markers for "hygiene", so outbounder didn\'t update that part.',
    );
    expect(await readFile(path, "utf8")).toBe(withoutHygiene);
  });

  it("writes checklist.outbounder.md when checklist.md has no markers", async () => {
    const repo = await fixture(createMessyFixture);
    const out = await tempOut();
    await mkdir(out, { recursive: true });
    await writeFile(
      join(out, "checklist.md"),
      "A checklist someone wrote by hand.\n",
    );
    const result = await run("check", repo.path, "--tier", "1", "--out", out);
    expect(result.out).toContain("wrote checklist.outbounder.md instead");
    expect(await readFile(join(out, "checklist.md"), "utf8")).toBe(
      "A checklist someone wrote by hand.\n",
    );
    expect(
      await readFile(join(out, "checklist.outbounder.md"), "utf8"),
    ).toContain("<!-- outbounder:begin summary -->");
  });

  it("applies the decisions file in the --out folder and records it", async () => {
    const repo = await fixture(createMessyFixture);
    const out = await tempOut();
    const decisions = join(out, "decisions.yaml");
    const decide = (...args: string[]) =>
      run("decide", ...args, "--by", "Jane Doe", "--decisions", decisions);
    for (const args of [
      ["codejson.repository-url", "--reason", "The repo moves at outbound"],
      ["codejson.tier", "--reason", "Tier 2 is planned", "--suggest"],
      ["hygiene.no-such-check", "--reason", "Typo"],
    ]) {
      expect((await decide("override", ...args, "--status", "pass")).code).toBe(
        0,
      );
    }

    const result = await run("check", repo.path, "--tier", "1", "--out", out);
    expect(result.out).toContain(
      "Decisions: 1 applied, 1 waiting for a person to confirm, 1 matching nothing",
    );
    const report = JSON.parse(
      await readFile(join(out, "report.json"), "utf8"),
    ) as Report;
    expect(report.inputs.decisions).toBe(
      `sha256:${createHash("sha256")
        .update(await readFile(decisions))
        .digest("hex")}`,
    );
    const status = (id: string) => report.checks.find((c) => c.id === id);
    expect(status("codejson.repository-url")).toMatchObject({
      status: "pass",
      override: { originalStatus: "fail", by: "Jane Doe" },
    });
    expect(status("codejson.tier")?.status).toBe("fail");
    expect(
      [
        report.decisions.applied,
        report.decisions.suggested,
        report.decisions.stale,
      ].map((list) => list.map((d) => d.kind === "override" && d.check)),
    ).toEqual([
      ["codejson.repository-url"],
      ["codejson.tier"],
      ["hygiene.no-such-check"],
    ]);
    const checklist = await readFile(join(out, "checklist.md"), "utf8");
    for (const text of [
      "Pass (overridden by Jane Doe: The repo moves at outbound)",
      "**Overrides (1)**",
      "**Suggested, waiting for a person to confirm (1)**",
      "**Stale decisions (1)**",
    ]) {
      expect(checklist).toContain(text);
    }
  });

  it.each([
    [
      "an invalid default decisions file",
      "decisions.yaml",
      "version: 2\n",
      "is invalid. Line 1: version must be 1.",
    ],
    ["a missing --decisions file", "elsewhere.yaml", null, "doesn't exist"],
  ])(
    "exits 3 for %s, before writing anything",
    async (_name, file, text, message) => {
      const repo = await fixture(createMessyFixture);
      const out = await tempOut();
      await mkdir(out, { recursive: true });
      if (text !== null) await writeFile(join(out, file), text);
      const args =
        file === "decisions.yaml" ? [] : ["--decisions", join(out, file)];
      const result = await run(
        "check",
        repo.path,
        "--tier",
        "1",
        "--out",
        out,
        ...args,
      );
      expect(result.code).toBe(3);
      expect(result.err).toContain(message);
      await expect(readFile(join(out, "report.json"))).rejects.toThrow();
    },
  );

  itWithGitleaks("never shows a raw secret in any output", async () => {
    const repo = await fixture(() => createFixtureRepo(plantedSecretsSpec()));
    const out = await tempOut();
    const result = await run("check", repo.path, "--tier", "1", "--out", out);
    const report = await readFile(join(out, "report.json"), "utf8");
    const outputs = [
      result.out,
      result.err,
      report,
      await readFile(join(out, "checklist.md"), "utf8"),
    ];
    expect(report).toContain('"preview": "AKIA…"');
    expect(result.out).toContain("Fix plan: Rotate the exposed secrets");
    expect(outputs[3]).toContain("**How to fix the history findings**");
    for (const secret of plantedSecrets()) {
      for (const output of outputs) expect(output).not.toContain(secret);
    }
  });
});
