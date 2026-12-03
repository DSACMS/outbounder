import { describe, expect, it } from "vitest";
import {
  EXIT_CODES,
  exitCodeFor,
  isClear,
  summarize,
} from "../../src/core/summary.ts";
import type { Level, Status } from "../../src/core/types.ts";
import { LEVELS, STATUSES } from "../../src/core/types.ts";

const check = (level: Level, status: Status) => ({ level, status });

describe("isClear", () => {
  // Every level × status pair: only a blocking check that isn't passing blocks.
  const table = LEVELS.flatMap((level) =>
    STATUSES.map((status) => ({
      level,
      status,
      clear: !(level === "blocking" && status !== "pass"),
    })),
  );

  it.each(table)(
    "$level + $status → clear: $clear",
    ({ level, status, clear }) => {
      expect(isClear([check(level, status)])).toBe(clear);
    },
  );

  it("is blocked by a blocking fail, couldnt_check or needs_person", () => {
    expect(isClear([check("blocking", "fail")])).toBe(false);
    expect(isClear([check("blocking", "couldnt_check")])).toBe(false);
    expect(isClear([check("blocking", "needs_person")])).toBe(false);
  });

  it("stays clear with a warning fail or an info needs_person", () => {
    expect(isClear([check("warning", "fail")])).toBe(true);
    expect(isClear([check("info", "needs_person")])).toBe(true);
  });

  it("is clear with no checks", () => {
    expect(isClear([])).toBe(true);
  });

  it("is blocked when one of many blocking checks isn't passing", () => {
    expect(
      isClear([
        check("blocking", "pass"),
        check("warning", "fail"),
        check("blocking", "needs_person"),
      ]),
    ).toBe(false);
  });
});

describe("summarize", () => {
  it("counts statuses and blocking problems", () => {
    expect(
      summarize([
        check("blocking", "pass"),
        check("blocking", "fail"),
        check("blocking", "couldnt_check"),
        check("warning", "fail"),
        check("warning", "pass"),
        check("info", "needs_person"),
      ]),
    ).toEqual({
      result: "blocked",
      blocking: 2,
      pass: 2,
      fail: 2,
      needsPerson: 1,
      couldntCheck: 1,
    });
  });

  it("is clear when only warnings and info checks have problems", () => {
    expect(
      summarize([check("blocking", "pass"), check("warning", "fail")]),
    ).toMatchObject({ result: "clear", blocking: 0 });
  });
});

describe("exitCodeFor", () => {
  it("maps clear to 0 and blocked to 1", () => {
    expect(exitCodeFor("clear")).toBe(0);
    expect(exitCodeFor("blocked")).toBe(1);
  });

  it("matches BUILD_PLAN §5.8", () => {
    expect(EXIT_CODES).toEqual({
      clear: 0,
      blocked: 1,
      couldntRun: 2,
      invalidDecisions: 3,
    });
  });
});
