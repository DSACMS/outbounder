import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { canonicalJson } from "../../src/core/canonical.ts";
import { acquire } from "../../src/git/acquire.ts";
import { evaluateHistory } from "../../src/history/evaluate.ts";
import { toolRuleRegExp } from "../../src/history/gitleaks-config.ts";
import type { Leak } from "../../src/history/gitleaks-run.ts";
import { PII_KINDS, screenPii } from "../../src/history/pii.ts";
import { withRunDir } from "../../src/run/tempdir.ts";
import { findGitleaks } from "../../src/tools/gitleaks.ts";
import {
  breakCheckDigit,
  fakeCreditCard,
  fakeDea,
  fakeHicn,
  fakeItin,
  fakeMbi,
  fakeNpi,
  fakeSsn,
} from "../helpers/fake-data.ts";
import type { FixtureRepo } from "../helpers/fixture-repo.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";
import { itWithGitleaks } from "../helpers/gitleaks.ts";

function kind(type: string) {
  const found = PII_KINDS.find((k) => k.rule.id === `outbounder-pii-${type}`);
  if (found === undefined) throw new Error(`No PII type ${type}.`);
  return found;
}

/** The values the kind's pattern pulls out of a line, as JavaScript sees it. */
function extract(type: string, line: string): string[] {
  const { rule } = kind(type);
  return [...line.matchAll(toolRuleRegExp(rule))].map(
    (m) => m[rule.secretGroup] ?? "",
  );
}

const ssn = fakeSsn();
const mbi = fakeMbi();
const hicn = fakeHicn();
const npi = fakeNpi();
const card = fakeCreditCard();
const itin = fakeItin();
const dea = fakeDea();
// A known test SSN, built from pieces like any other number here.
const TEST_SSN = ["123", "45", "6789"].join("-");

describe("PII validators", () => {
  it.each([
    ["ssn", ssn],
    ["ssn", ssn.replace(/-/g, " ")],
    ["mbi", mbi],
    ["mbi", mbi.replace(/-/g, "")],
    ["hicn", hicn],
    ["npi", npi],
    ["credit-card", card],
    ["credit-card", card.replace(/(\d{4})(?=\d)/g, "$1 ")],
    ["itin", itin],
    ["dea", dea],
  ])("%s: %s is found and passes", (type, value) => {
    expect(extract(type, `value: ${value} here`)).toEqual([value]);
    expect(kind(type).valid(value)).toBe(true);
  });

  it.each([
    ["ssn", `000${ssn.slice(3)}`],
    ["ssn", `666${ssn.slice(3)}`],
    ["ssn", `900${ssn.slice(3)}`],
    ["ssn", `${ssn.slice(0, 4)}00${ssn.slice(6)}`],
    ["ssn", `${ssn.slice(0, 7)}0000`],
    ["mbi", `${mbi[0] ?? ""}S${mbi.slice(2)}`],
    ["mbi", `0${mbi.slice(1)}`],
    ["hicn", `000${hicn.slice(3)}`],
    ["npi", breakCheckDigit(npi)],
    ["credit-card", breakCheckDigit(card)],
    ["credit-card", `9${card.slice(1)}`],
    ["itin", `${itin.slice(0, 4)}67${itin.slice(6)}`],
    ["dea", breakCheckDigit(dea)],
  ])("%s: %s fails", (type, value) => {
    expect(kind(type).valid(value)).toBe(false);
  });

  it("doesn't pull numbers out of longer ones", () => {
    expect(extract("ssn", `1${ssn}`)).toEqual([]);
    expect(extract("npi", `${npi}5`)).toEqual([]);
  });
});

describe("screenPii", () => {
  const leak = (type: string, secret: string, line = 1): Leak => ({
    rule: `outbounder-pii-${type}`,
    path: "a.txt",
    commit: "c".repeat(40),
    line,
    secret,
  });
  const noLine = () => Promise.resolve("");

  it.each(["ssn", "mbi", "credit-card"])(
    "counts every known %s test value without reporting it",
    async (type) => {
      // One per line, so deduplication doesn't merge them.
      const leaks = [...(kind(type).testValues ?? [])].map((value, i) =>
        leak(type, value, i + 1),
      );
      expect(leaks.length).toBeGreaterThan(0);
      expect(await screenPii(leaks, noLine)).toEqual({
        found: [],
        testValues: leaks.length,
      });
    },
  );

  it.each([
    ["npi", npi, `NPI: ${npi}`, true],
    ["npi", npi, `id: ${npi}`, false],
    ["dea", dea, `DEA ${dea}`, true],
    ["dea", dea, `an idea ${dea}`, false],
    ["hicn", hicn, `medicare id ${hicn}`, true],
    ["hicn", hicn, `id ${hicn}`, false],
  ])(
    "%s needs its word on the same line: %j",
    async (type, value, line, kept) => {
      const result = await screenPii([leak(type, value)], () =>
        Promise.resolve(line),
      );
      expect(result.found).toHaveLength(kept ? 1 : 0);
    },
  );

  it("doesn't let an invalid number or a test value on the line hide a real one", async () => {
    const result = await screenPii(
      [
        leak("ssn", `000${ssn.slice(3)}`),
        leak("ssn", TEST_SSN),
        leak("ssn", ssn),
      ],
      noLine,
    );
    expect(result.found.map((l) => l.secret)).toEqual([ssn]);
    expect(result.testValues).toBe(1);
  });
});

describe("history.pii", () => {
  let fixture: FixtureRepo;
  beforeAll(async () => {
    fixture = await createFixtureRepo({
      commits: [
        {
          id: "add",
          message: "add data",
          files: {
            "people.txt": [
              `ssn ${ssn}`,
              `ssn 000${ssn.slice(3)}`,
              `ssn ${TEST_SSN}`,
              `npi ${npi}`,
              `id ${fakeNpi("other")}`,
              `card ${card}`,
              "",
            ].join("\n"),
            "old.txt": `member ${mbi}\n`,
          },
        },
        { id: "main", message: "clean up", files: { "old.txt": null } },
      ],
      branches: { main: "main" },
      checkout: { branch: "main" },
    });
  });
  afterAll(() => fixture.cleanup());

  itWithGitleaks(
    "reports validated numbers by type and location only",
    async () => {
      const { checks, findings } = await withRunDir(async (runDir) =>
        evaluateHistory({
          repo: await acquire({ kind: "local", path: fixture.path }, runDir, {
            allowPartial: false,
            token: null,
          }),
          runDir,
          mode: "local",
          platform: {
            available: true,
            reason: null,
            topics: [],
            pullRequests: 0,
          },
          gitleaks: await findGitleaks(runDir),
        }),
      );
      const pii = findings.filter((f) => f.check === "history.pii");
      expect(
        pii
          .map(
            (f) => `${f.path}:${f.line ?? 0} ${f.location} ${f.preview ?? ""}`,
          )
          .sort(),
      ).toEqual([
        "old.txt:1 history_only Medicare Beneficiary Identifier",
        "people.txt:1 head Social Security number",
        "people.txt:4 head National Provider Identifier",
        "people.txt:6 head Credit card number",
      ]);
      expect(pii.every((f) => f.sensitiveContent)).toBe(true);
      const check = checks.find((c) => c.id === "history.pii");
      expect(check?.status).toBe("needs_person");
      expect(check?.message).toContain("1 known test value ignored.");
      const serialized = canonicalJson({ checks, findings });
      for (const value of [ssn, npi, card, mbi]) {
        expect(serialized).not.toContain(value);
      }
    },
  );
});
