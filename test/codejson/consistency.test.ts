import { describe, expect, it } from "vitest";
import type { RepoSide } from "../../src/codejson/consistency.ts";
import { consistencyChecks } from "../../src/codejson/consistency.ts";
import type { CodeJson } from "../../src/codejson/validate.ts";
import { CMSCodeJSONSchema } from "codejson-core";
import { validCodeJson } from "../helpers/good-fixture.ts";

const REPO: RepoSide = {
  tier: 1,
  origin: "github.com/DSACMS/good-example",
  license: { path: "LICENSE", id: "CC0-1.0" },
  platform: { available: true, reason: null, topics: ["cms"], pullRequests: 0 },
};

function valid(overrides: Record<string, unknown> = {}): CodeJson {
  return {
    kind: "valid",
    data: CMSCodeJSONSchema.parse({ ...validCodeJson(), ...overrides }),
  };
}

function statusOf(
  id: string,
  codeJson: CodeJson,
  repo: Partial<RepoSide> = {},
): string {
  const check = consistencyChecks(codeJson, { ...REPO, ...repo }).find(
    (c) => c.id === id,
  );
  return check?.status ?? "absent";
}

const permissions = (overrides: Record<string, unknown>) => ({
  permissions: { ...(validCodeJson().permissions as object), ...overrides },
});

describe("consistencyChecks", () => {
  it("passes every check for code.json that agrees with the repo", () => {
    expect(
      consistencyChecks(valid(), REPO).map((c) => `${c.id} ${c.status}`),
    ).toEqual([
      "codejson.tier pass",
      "codejson.license pass",
      "codejson.repository-url pass",
      "codejson.usage-type pass",
      "codejson.tags pass",
    ]);
  });

  it.each<[string, string, CodeJson, Partial<RepoSide>]>([
    ["codejson.tier", "fail", valid({ maturityModelTier: 2 }), {}],
    [
      "codejson.license",
      "fail",
      valid(permissions({ licenses: [{ name: "MIT", URL: "" }] })),
      {},
    ],
    [
      "codejson.license",
      "pass",
      valid(
        permissions({
          licenses: [
            { name: "MIT", URL: "" },
            { name: "CC0-1.0", URL: "" },
          ],
        }),
      ),
      {},
    ],
    [
      "codejson.license",
      "couldnt_check",
      valid(),
      { license: { path: "LICENSE", id: null } },
    ],
    ["codejson.license", "couldnt_check", valid(), { license: null }],
    [
      "codejson.repository-url",
      "fail",
      valid({ repositoryURL: "https://github.com/DSACMS/other" }),
      {},
    ],
    ["codejson.repository-url", "fail", valid({ repositoryURL: "" }), {}],
    ["codejson.repository-url", "couldnt_check", valid(), { origin: null }],
    [
      "codejson.usage-type",
      "fail",
      valid(
        permissions({
          usageType: ["openSource", "exemptByCIO"],
          exemptionText: "Why.",
        }),
      ),
      {},
    ],
    [
      "codejson.usage-type",
      "pass",
      valid(permissions({ usageType: ["governmentWideReuse"] })),
      {},
    ],
    ["codejson.tags", "fail", valid({ tags: ["other"] }), {}],
    ["codejson.tags", "pass", valid({ tags: ["CMS"] }), {}],
    [
      "codejson.tags",
      "pass",
      valid({ tags: [] }),
      { platform: { ...REPO.platform, topics: [] } },
    ],
    [
      "codejson.tags",
      "couldnt_check",
      valid(),
      {
        platform: {
          available: false,
          reason: "Offline.",
          topics: null,
          pullRequests: null,
        },
      },
    ],
  ])("%s is %s (case %#)", (id, status, codeJson, repo) => {
    expect(statusOf(id, codeJson, repo)).toBe(status);
  });

  it.each([
    "https://github.com/DSACMS/good-example",
    "http://github.com/dsacms/Good-Example",
    "https://GitHub.com/DSACMS/good-example.git",
    "https://github.com/DSACMS/good-example/",
  ])("treats %s as the same repo", (url) => {
    expect(
      statusOf("codejson.repository-url", valid({ repositoryURL: url })),
    ).toBe("pass");
  });

  it("can't compare a code.json that's missing or invalid, and says why", () => {
    const checks = consistencyChecks(
      { kind: "invalid", data: {}, problems: ["x"] },
      REPO,
    );
    expect(checks.every((c) => c.status === "couldnt_check")).toBe(true);
    expect(checks[0]?.message).toContain("Fix `codejson.valid` first.");
  });

  it("tells a person they can override the URL when the repo moves", () => {
    const check = consistencyChecks(valid({ repositoryURL: "" }), REPO).find(
      (c) => c.id === "codejson.repository-url",
    );
    expect(check?.fix?.steps).toContain(
      "If the repo moves at outbound, a person can override this with a reason.",
    );
  });
});
