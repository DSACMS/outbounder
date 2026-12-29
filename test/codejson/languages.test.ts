import { describe, expect, it, vi } from "vitest";
import type { Analyse } from "../../src/codejson/languages.ts";
import {
  compareLanguages,
  detectLanguages,
  languagesCheck,
} from "../../src/codejson/languages.ts";
import { CMSCodeJSONSchema } from "codejson-core";
import { validCodeJson } from "../helpers/good-fixture.ts";

describe("detectLanguages", () => {
  it("always runs linguist offline, and returns bytes per language", async () => {
    const analyse = vi.fn(async () => ({
      languages: {
        results: { TypeScript: { bytes: 90 }, Shell: { bytes: 10 } },
      },
    })) as unknown as Analyse;
    expect(await detectLanguages("/tmp/head", analyse)).toEqual({
      TypeScript: 90,
      Shell: 10,
    });
    expect(analyse).toHaveBeenCalledWith(
      ["/tmp/head"],
      expect.objectContaining({ offline: true }),
    );
  });
});

describe("compareLanguages", () => {
  it.each<[string[], Record<string, number>, string[], string[]]>([
    [["TypeScript"], { TypeScript: 90, Shell: 10 }, ["Shell"], []],
    [["TypeScript"], { TypeScript: 91, Shell: 9 }, [], []],
    [["typescript", "shell"], { TypeScript: 99, Shell: 1 }, [], []],
    [["TypeScript", "Python"], { TypeScript: 100 }, [], ["Python"]],
    [["Go"], {}, [], ["Go"]],
    [[], {}, [], []],
  ])("listed %j, detected %j", (listed, detected, unlisted, undetected) => {
    expect(compareLanguages(listed, detected)).toEqual({
      unlisted,
      undetected,
    });
  });
});

describe("languagesCheck", () => {
  it("doesn't run linguist when code.json can't be compared", async () => {
    const detect = vi.fn(async () => ({}));
    const check = await languagesCheck({ kind: "missing" }, detect);
    expect(check.status).toBe("couldnt_check");
    expect(detect).not.toHaveBeenCalled();
  });

  it("fails with both kinds of mismatch", async () => {
    const data = CMSCodeJSONSchema.parse({
      ...validCodeJson(),
      languages: ["Python"],
    });
    const check = await languagesCheck({ kind: "valid", data }, async () => ({
      TypeScript: 100,
    }));
    expect(check.status).toBe("fail");
    expect(check.message).toBe(
      "The repo is at least 10% `TypeScript`, but code.json doesn't list it. outbounder didn't detect the languages listed at `languages[0]` in code.json.",
    );
  });
});
