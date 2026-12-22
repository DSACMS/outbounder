import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect } from "vitest";
import { main } from "../../src/cli/main.ts";
import { compareCodePoints } from "../../src/core/sort.ts";
import type { Finding, Report } from "../../src/core/types.ts";
import type { FixtureRepo } from "../helpers/fixture-repo.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";
import { itWithGitleaks } from "../helpers/gitleaks.ts";
import type { ExpectedFinding } from "./manifest.ts";
import {
  EXPECTED_BLOCKING,
  EXPECTED_NON_BLOCKING,
  EXPECTED_STATUSES,
} from "./manifest.ts";
import { plantedSpec } from "./repo.ts";

const SENSITIVE = [
  "history.pii",
  "history.data-files",
  "history.sensitive-files",
];

function actualKey(f: Finding): string {
  return `${f.check} ${f.rule} ${f.path} ${f.location} ${f.host ?? ""}`;
}

function expectedKey(f: ExpectedFinding): string {
  return `${f.check} ${f.rule} ${f.path} ${f.location} ${f.shown ?? ""}`;
}

const sorted = (keys: string[]) => keys.sort(compareCodePoints);

describe("the planted-problems repo", () => {
  let repo: FixtureRepo;
  let outDir: string;
  beforeAll(async () => {
    repo = await createFixtureRepo(plantedSpec());
    outDir = await mkdtemp(join(tmpdir(), "outbounder-out-"));
  });
  afterAll(async () => {
    await repo.cleanup();
    await rm(outDir, { recursive: true, force: true });
  });

  itWithGitleaks(
    "finds every planted problem in the right place, and nothing else that blocks",
    async () => {
      const out = join(outDir, "review");
      const io = {
        out: () => {},
        err: () => {},
        progress: () => {},
        color: false,
      };
      expect(
        await main(["check", repo.path, "--tier", "1", "--out", out], io),
      ).toBe(1);
      const report = JSON.parse(
        await readFile(join(out, "report.json"), "utf8"),
      ) as Report;

      const history = report.checks.filter(
        (c) => c.section === "commit-history",
      );
      expect(Object.fromEntries(history.map((c) => [c.id, c.status]))).toEqual(
        EXPECTED_STATUSES,
      );

      const blocking = new Set(
        history.filter((c) => c.level === "blocking").map((c) => c.id),
      );
      const blockingFindings = report.findings.filter((f) =>
        blocking.has(f.check),
      );
      const otherFindings = report.findings.filter(
        (f) => !blocking.has(f.check),
      );
      expect(sorted(blockingFindings.map(actualKey))).toEqual(
        sorted(EXPECTED_BLOCKING.map(expectedKey)),
      );
      expect(otherFindings.map(actualKey)).toEqual(
        expect.arrayContaining(EXPECTED_NON_BLOCKING.map(expectedKey)),
      );
      for (const finding of report.findings) {
        expect(finding.sensitiveContent).toBe(
          SENSITIVE.includes(finding.check),
        );
        // Every planted secret sits on one line, so each gets a redacted line.
        if (finding.check === "history.secrets") {
          expect(finding.redactedLine).toContain("[redacted]");
        } else {
          expect(finding.redactedLine).toBeNull();
        }
      }

      // Public, local and example hosts are ignored; other public ones are listed to skim.
      expect(report.hosts?.skim.map((h) => h.host)).toContain("data.cms.gov");
      const listed = JSON.stringify([
        report.hosts?.flagged,
        report.hosts?.skim,
      ]);
      for (const ignored of ["github.com", "localhost", "example.com"]) {
        expect(listed).not.toContain(`"${ignored}"`);
      }
    },
    30_000,
  );
});
