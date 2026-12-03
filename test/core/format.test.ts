import { describe, expect, it } from "vitest";
import { formatCount } from "../../src/core/format.ts";

describe("formatCount", () => {
  it.each([
    [0, "0"],
    [12, "12"],
    [1284, "1,284"],
    [1234567, "1,234,567"],
  ])("formats %d as %s", (count, expected) => {
    expect(formatCount(count)).toBe(expected);
  });
});
