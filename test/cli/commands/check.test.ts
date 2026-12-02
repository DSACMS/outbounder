import { describe, expect, it } from "vitest";
import { parseTier } from "../../../src/cli/commands/check.ts";

describe("parseTier", () => {
  it("accepts tier 1", () => {
    expect(parseTier("1")).toEqual({ ok: true, tier: 1 });
  });

  it("asks for --tier when it's missing", () => {
    expect(parseTier(undefined)).toEqual({
      ok: false,
      message: "Add --tier. This version supports Tier 1.",
    });
  });

  it.each(["0", "2", "3", "4"])(
    "rejects tier %s as not supported yet",
    (raw) => {
      expect(parseTier(raw)).toEqual({
        ok: false,
        message: `Tier ${raw} isn't supported yet. This version supports Tier 1.`,
      });
    },
  );

  it.each(["", "one", "1.0", "-1", " 1"])(
    "rejects %j as not a whole number",
    (raw) => {
      const result = parseTier(raw);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.message).toBe(
        "--tier must be a whole number, like --tier 1. This version supports Tier 1.",
      );
    },
  );
});
