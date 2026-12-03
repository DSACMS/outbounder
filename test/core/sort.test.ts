import { describe, expect, it } from "vitest";
import {
  compareChecks,
  compareCodePoints,
  compareNullableNumbers,
} from "../../src/core/sort.ts";

describe("compareCodePoints", () => {
  it("sorts by code point, where localeCompare wouldn't", () => {
    const words = ["b", "a", "B", "ä", "Z", "_", "A", "z", "10", "9"];
    const sorted = [...words].sort(compareCodePoints);
    expect(sorted).toEqual(["10", "9", "A", "B", "Z", "_", "a", "b", "z", "ä"]);

    // Show the test means something: locale-aware sorting disagrees.
    const localeSorted = [...words].sort((x, y) => x.localeCompare(y, "en"));
    expect(localeSorted).not.toEqual(sorted);
  });

  it("gives the same order whatever the locale would say", () => {
    // Turkish and Swedish collation both reorder these; code points don't.
    const words = ["i", "I", "ı", "İ", "ö", "z", "o"];
    const sorted = [...words].sort(compareCodePoints);
    expect(sorted).toEqual(["I", "i", "o", "z", "ö", "İ", "ı"]);
    for (const locale of ["tr", "sv", "de"]) {
      expect([...words].sort((x, y) => x.localeCompare(y, locale))).not.toEqual(
        sorted,
      );
    }
  });

  it("puts characters above U+FFFF after U+E000–U+FFFF", () => {
    const emoji = "\u{1F600}"; // stored as two surrogates, 0xD83D 0xDE00
    const fullwidthTilde = "～";
    expect(compareCodePoints(fullwidthTilde, emoji)).toBeLessThan(0);
    expect(compareCodePoints(emoji, fullwidthTilde)).toBeGreaterThan(0);
    // Plain UTF-16 comparison gets this backwards.
    expect(emoji < fullwidthTilde).toBe(true);
  });

  it("orders astral characters among themselves", () => {
    expect(compareCodePoints("\u{1F600}", "\u{1F601}")).toBeLessThan(0);
    expect(compareCodePoints("\u{10000}", "\u{1F600}")).toBeLessThan(0);
  });

  it("puts a prefix first and treats equal strings as equal", () => {
    expect(compareCodePoints("abc", "abcd")).toBeLessThan(0);
    expect(compareCodePoints("abc", "abc")).toBe(0);
    expect(compareCodePoints("", "a")).toBeLessThan(0);
  });
});

describe("compareNullableNumbers", () => {
  it("puts null first, then numbers in order", () => {
    expect([3, null, 1, 20].sort(compareNullableNumbers)).toEqual([
      null,
      1,
      3,
      20,
    ]);
  });
});

describe("compareChecks", () => {
  it("orders by checklist section, then by ID", () => {
    const checks = [
      { section: "metadata", id: "codejson.valid" },
      { section: "hygiene", id: "hygiene.readme-file-exists" },
      { section: "commit-history", id: "history.secrets" },
      { section: "hygiene", id: "hygiene.license-file-exists" },
      { section: "commit-history", id: "history.full-history" },
    ] as const;
    expect([...checks].sort(compareChecks).map((c) => c.id)).toEqual([
      "history.full-history",
      "history.secrets",
      "hygiene.license-file-exists",
      "hygiene.readme-file-exists",
      "codejson.valid",
    ]);
  });
});
