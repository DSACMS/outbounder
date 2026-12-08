import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FindingInput } from "../../src/core/report.ts";
import type { PlatformSnapshot } from "../../src/core/types.ts";
import { acquire } from "../../src/git/acquire.ts";
import { evaluateHistory } from "../../src/history/evaluate.ts";
import {
  gitleaksConfig,
  prefixCmsRules,
  readCmsGitleaksRules,
} from "../../src/history/gitleaks-config.ts";
import type { Leak } from "../../src/history/gitleaks-run.ts";
import { checkForRule, dedupeLeaks } from "../../src/history/gitleaks-run.ts";
import { withRunDir } from "../../src/run/tempdir.ts";
import {
  findGitleaks,
  normalizeGitleaksVersion,
} from "../../src/tools/gitleaks.ts";
import type { FixtureRepo } from "../helpers/fixture-repo.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";
import { itWithGitleaks } from "../helpers/gitleaks.ts";
import { expectGolden } from "../helpers/golden.ts";
import { plantedSecretsSpec } from "../helpers/planted-secrets.ts";

const PLATFORM: PlatformSnapshot = {
  available: true,
  reason: null,
  topics: [],
  pullRequests: 1,
};

describe("secrets scanning", () => {
  let fixture: FixtureRepo;
  beforeAll(async () => {
    fixture = await createFixtureRepo(plantedSecretsSpec());
  });
  afterAll(() => fixture.cleanup());

  function scan(env: NodeJS.ProcessEnv = process.env) {
    return withRunDir(async (runDir) => {
      const repo = await acquire(
        { kind: "local", path: fixture.path },
        runDir,
        {
          allowPartial: false,
          token: null,
        },
      );
      return evaluateHistory({
        repo,
        runDir,
        mode: "local",
        platform: PLATFORM,
        gitleaks: await findGitleaks(runDir, env),
      });
    });
  }

  itWithGitleaks(
    "finds every planted secret, with the right location and line",
    async () => {
      const { checks, findings } = await scan();
      const where = (f: FindingInput) =>
        `${f.path}:${f.line ?? 0} ${f.location}`;
      const byRule = (rule: string) =>
        findings
          .filter((f) => f.rule === rule)
          .map(where)
          .sort();
      expect(byRule("aws-access-token")).toEqual([
        "allowed.ts:1 head",
        "config/current.ts:2 head",
        "pr.txt:1 pr_ref_only",
        "release.txt:1 history_only",
        "side.txt:1 history_only",
      ]);
      expect(byRule("github-pat")).toEqual(["old/deleted.ts:1 history_only"]);
      expect(byRule("cms-aws-access-key")).toHaveLength(5);
      expect(checks.find((c) => c.id === "history.secrets")?.status).toBe(
        "fail",
      );
    },
  );

  it("can't check secrets when gitleaks is missing, and never calls that a pass", async () => {
    const { checks, findings } = await scan({
      OUTBOUNDER_GITLEAKS: "/nonexistent/gitleaks",
    });
    const secrets = checks.find((c) => c.id === "history.secrets");
    expect(secrets?.status).toBe("couldnt_check");
    expect(secrets?.message).toContain("OUTBOUNDER_GITLEAKS");
    expect(secrets?.message).not.toContain("/nonexistent");
    expect(findings).toEqual([]);
  });
});

describe("gitleaksConfig", () => {
  it("prefixes every CMS rule ID, so none replaces a built-in rule", () => {
    const config = gitleaksConfig(readCmsGitleaksRules(), []);
    const ids = [...config.matchAll(/^id = "([^"]+)"$/gm)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id) => id?.startsWith("cms-"))).toBe(true);
    expect(ids).toContain("cms-private-key");
    expect(ids).toContain("cms-github-pat");
  });

  it("matches the golden config", async () => {
    await expectGolden(
      "gitleaks.toml",
      gitleaksConfig(readCmsGitleaksRules(), [
        {
          id: "outbounder-example",
          description: "An example rule",
          pattern: "\\b(ex[0-9]+)\\b",
          caseInsensitive: true,
          secretGroup: 1,
          keywords: ["ex"],
        },
      ]),
    );
  });

  it("fails loudly when a CMS rule's ID can't be renamed", () => {
    expect(() =>
      prefixCmsRules("[[rules]]\nid = 'single-quoted'\nregex = '''x'''\n"),
    ).toThrow(/could rename only 0/);
  });
});

describe("routing and deduplication", () => {
  it.each([
    ["outbounder-pii-ssn", "history.pii"],
    ["outbounder-host-url", "history.internal-hosts"],
    ["outbounder-impolite", "history.impolite"],
    ["aws-access-token", "history.secrets"],
    ["cms-private-key", "history.secrets"],
  ])("%s goes to %s", (rule, check) => {
    expect(checkForRule(rule)).toBe(check);
  });

  it("keeps one match per rule and line, whatever order gitleaks gave", () => {
    const leak = (rule: string, secret: string): Leak => ({
      rule,
      path: "a.txt",
      commit: "c".repeat(40),
      line: 3,
      secret,
    });
    const leaks = [
      leak("generic-api-key", "zzz"),
      leak("generic-api-key", "aaa"),
      leak("outbounder-host-url", "b.corp"),
      leak("outbounder-host-url", "a.corp"),
      leak("outbounder-host-url", "A.corp"),
    ];
    expect(dedupeLeaks(leaks).map((l) => `${l.rule}:${l.secret}`)).toEqual([
      "outbounder-host-url:A.corp",
      "generic-api-key:aaa",
      "outbounder-host-url:b.corp",
    ]);
    expect(dedupeLeaks([...leaks].reverse())).toEqual(dedupeLeaks(leaks));
  });
});

describe("normalizeGitleaksVersion", () => {
  it.each([
    ["8.30.1\n", "8.30.1"],
    ["v8.30.1", "8.30.1"],
    ["gitleaks version 8.18.0", "8.18.0"],
    ["dev", "dev"],
  ])("%j → %s", (output, version) => {
    expect(normalizeGitleaksVersion(output)).toBe(version);
  });
});
