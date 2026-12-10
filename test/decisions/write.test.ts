import { describe, expect, it } from "vitest";
import type { DecisionEntry } from "../../src/core/types.ts";
import { parseDecisions } from "../../src/decisions/load.ts";
import { upsertDecision } from "../../src/decisions/write.ts";

function load(text: string) {
  return parseDecisions(Buffer.from(text), "decisions.yaml");
}

const host = (
  name: string,
  decision: "internal" | "public",
  reason = "Checked",
): DecisionEntry => ({
  kind: "host",
  host: name,
  decision,
  reason,
  by: "Jane Doe",
});

const COMMENTED = `# Decisions for the outbound review.
version: 1
hosts:
  # The old CI box.
  - host: zz.corp
    decision: internal # retired in 2019
    reason: Old Jenkins box
    by: Jane Doe
    confirmed: true
`;

describe("upsertDecision", () => {
  it("starts a new file", () => {
    expect(
      upsertDecision(null, {
        entry: host("a.corp", "public"),
        confirmed: false,
      }),
    ).toBe(`version: 1
hosts:
  - host: a.corp
    decision: public
    reason: Checked
    by: Jane Doe
    confirmed: false
`);
  });

  it("keeps comments, and keeps each list sorted", () => {
    const text = upsertDecision(load(COMMENTED), {
      entry: host("aa.corp", "public"),
      confirmed: true,
    });
    expect(text).toBe(`# Decisions for the outbound review.
version: 1
hosts:
  - host: aa.corp
    decision: public
    reason: Checked
    by: Jane Doe
    confirmed: true
  # The old CI box.
  - host: zz.corp
    decision: internal # retired in 2019
    reason: Old Jenkins box
    by: Jane Doe
    confirmed: true
`);
    // The written file loads again.
    expect(load(text).decisions).toHaveLength(2);
  });

  it("replaces the entry with the same key, keeping its comments", () => {
    const text = upsertDecision(load(COMMENTED), {
      entry: host("zz.corp", "public", "It's the public mirror"),
      confirmed: true,
    });
    expect(text).toContain("  # The old CI box.\n  - host: zz.corp\n");
    expect(text).toContain("decision: public # retired in 2019");
    expect(text).toContain("reason: It's the public mirror");
    expect(load(text).decisions).toHaveLength(1);
  });

  it("confirms a suggestion when the same decision is made without --suggest", () => {
    const suggested = upsertDecision(null, {
      entry: host("a.corp", "public"),
      confirmed: false,
    });
    const confirmed = upsertDecision(load(suggested), {
      entry: host("a.corp", "public"),
      confirmed: true,
    });
    expect(load(confirmed).decisions).toEqual([
      { entry: host("a.corp", "public"), confirmed: true },
    ]);
  });

  it("writes block entries into a flow-style empty list, and keeps long reasons on one line", () => {
    const reason = "A long reason ".repeat(10).trim();
    const text = upsertDecision(load("version: 1\noverrides: []\n"), {
      entry: {
        kind: "override",
        check: "codejson.tags",
        status: "pass",
        reason,
        by: "Jane Doe",
      },
      confirmed: true,
    });
    expect(text).toContain(`overrides:\n  - check: codejson.tags\n`);
    expect(text).toContain(`    reason: ${reason}\n`);
  });
});
