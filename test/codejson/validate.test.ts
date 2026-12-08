import { describe, expect, it } from "vitest";
import type { CodeJson } from "../../src/codejson/validate.ts";
import {
  blankRequiredFields,
  readCodeJson,
  validityChecks,
} from "../../src/codejson/validate.ts";
import { acquire } from "../../src/git/acquire.ts";
import { withRunDir } from "../../src/run/tempdir.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";
import { validCodeJson } from "../helpers/good-fixture.ts";

async function codeJsonFor(files: Record<string, string>): Promise<CodeJson> {
  const fixture = await createFixtureRepo({
    commits: [
      { id: "a", message: "files", files: { "README.md": "x\n", ...files } },
    ],
    branches: { main: "a" },
    checkout: { branch: "main" },
  });
  try {
    return await withRunDir(async (runDir) =>
      readCodeJson(
        await acquire({ kind: "local", path: fixture.path }, runDir, {
          allowPartial: false,
          token: null,
        }),
      ),
    );
  } finally {
    await fixture.cleanup();
  }
}

describe("readCodeJson", () => {
  it("reads a valid code.json, even with a BOM", async () => {
    const result = await codeJsonFor({
      "code.json": `﻿${JSON.stringify(validCodeJson())}`,
    });
    expect(result.kind).toBe("valid");
  });

  it("reports a missing code.json, ignoring one that isn't at the top", async () => {
    const result = await codeJsonFor({ "docs/code.json": "{}" });
    expect(result).toEqual({ kind: "missing" });
  });

  it.each([
    ['{\n  "name": "x"\n  "b": 2\n}', "it breaks at line 3, column 3"],
    ['{\n  "name":', "it ends early, at line 2, column 10"],
    ['{"name": x}', "it has an unexpected `x`"],
  ])("gives a position for unparseable JSON %#", async (text, message) => {
    expect(await codeJsonFor({ "code.json": text })).toEqual({
      kind: "unparseable",
      message,
    });
  });

  it("lists schema problems with their field paths", async () => {
    const data = { ...validCodeJson(), laborHours: [0], maturityModelTier: 7 };
    const result = await codeJsonFor({ "code.json": JSON.stringify(data) });
    expect(result.kind).toBe("invalid");
    expect(result.kind === "invalid" && result.problems).toEqual([
      expect.stringMatching(/^laborHours: /),
      expect.stringMatching(/^maturityModelTier: /),
    ]);
  });
});

describe("blankRequiredFields", () => {
  it("finds blank required fields, including nested ones, and skips optional ones", () => {
    const data = {
      ...validCodeJson(),
      name: " ",
      laborHours: 0,
      contractNumber: [],
      permissions: {
        licenses: [],
        usageType: ["openSource"],
        exemptionText: "",
      },
      version: "",
      maturityModelTier: 0,
    };
    expect(blankRequiredFields(data)).toEqual([
      "name",
      "permissions.licenses",
      "laborHours",
      "contractNumber",
    ]);
  });
});

describe("validityChecks", () => {
  const statuses = (codeJson: CodeJson): string[] =>
    validityChecks(codeJson).map((c) => `${c.id} ${c.status}`);

  it.each<[string, CodeJson, string[]]>([
    [
      "missing",
      { kind: "missing" },
      ["codejson.valid fail", "codejson.complete couldnt_check"],
    ],
    [
      "unparseable",
      { kind: "unparseable", message: "x" },
      ["codejson.valid fail", "codejson.complete couldnt_check"],
    ],
    [
      "invalid array",
      { kind: "invalid", data: [], problems: ["x"] },
      ["codejson.valid fail", "codejson.complete couldnt_check"],
    ],
    [
      "invalid with blanks",
      { kind: "invalid", data: { name: "" }, problems: ["x"] },
      ["codejson.valid fail", "codejson.complete fail"],
    ],
  ])("%s", (_, codeJson, expected) => {
    expect(statuses(codeJson)).toEqual(expected);
  });

  it("points a missing code.json at the generators", () => {
    const [valid] = validityChecks({ kind: "missing" });
    expect(valid?.fix?.steps.join(" ")).toContain(
      "automated-codejson-generator",
    );
    expect(valid?.fix?.steps.join(" ")).toContain(
      "https://dsacms.github.io/codejson-generator",
    );
  });
});
