import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { main } from "../../src/cli/main.ts";
import type { Report, Status } from "../../src/core/types.ts";
import { GitleaksError } from "../../src/git/exec.ts";
import * as scanner from "../../src/history/gitleaks-run.ts";
import type { FixtureRepo } from "../helpers/fixture-repo.ts";
import { itWithGitleaks } from "../helpers/gitleaks.ts";
import { createGoodFixture } from "../helpers/good-fixture.ts";

// SPEC §7 rule 2: something in the way means Couldn't check, never Pass. Each
// case starts from the good fixture, which is clear when nothing is in the way.

const GITLEAKS_CHECKS = [
  "history.secrets",
  "history.pii",
  "history.internal-hosts",
];

const HISTORY_CONTENT_CHECKS = [
  ...GITLEAKS_CHECKS,
  "history.sensitive-files",
  "history.data-files",
  "history.suppressions",
];

interface Case {
  setup: (fixture: FixtureRepo, scratch: string) => Promise<string[]>;
  couldntCheck: string[];
}

const CASES: [string, Case][] = [
  [
    "gitleaks is missing",
    {
      setup: (fixture) => {
        vi.stubEnv("OUTBOUNDER_GITLEAKS", "/nonexistent/gitleaks");
        return Promise.resolve([fixture.path]);
      },
      couldntCheck: GITLEAKS_CHECKS,
    },
  ],
  [
    "the local copy is a shallow clone, run with --allow-partial",
    {
      setup: async (fixture) => [
        await fixture.cloneAs("shallow"),
        "--allow-partial",
      ],
      couldntCheck: ["history.full-history", ...HISTORY_CONTENT_CHECKS],
    },
  ],
  [
    "the local copy has no old pull requests",
    {
      // A plain clone doesn't fetch the fixture's pull request ref.
      setup: async (fixture, scratch) => {
        const clone = join(scratch, "clone");
        await fixture.git.run(["clone", "--quiet", fixture.path, clone]);
        return [clone];
      },
      couldntCheck: ["history.pull-request-refs", ...HISTORY_CONTENT_CHECKS],
    },
  ],
];

describe("never fake a pass", () => {
  let fixture: FixtureRepo;
  let outRoot: string;
  beforeAll(async () => {
    fixture = await createGoodFixture();
    outRoot = await mkdtemp(join(tmpdir(), "outbounder-out-"));
  });
  afterAll(async () => {
    await fixture.cleanup();
    await rm(outRoot, { recursive: true, force: true });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  itWithGitleaks(
    "blocks a clean diff scan if the commit-message scan fails",
    async () => {
      const scan = vi
        .spyOn(scanner, "scanWithGitleaks")
        .mockResolvedValueOnce([])
        .mockRejectedValueOnce(new GitleaksError("private scanner details"));
      const out = join(outRoot, "message-failure");
      const code = await main(
        ["check", fixture.path, "--tier", "1", "--out", out],
        { out: () => {}, err: () => {}, progress: () => {}, color: false },
      );
      const json = await readFile(join(out, "report.json"), "utf8");
      expect(code).toBe(1);
      expect(scan.mock.calls[1]?.[1]).toHaveProperty("messageDir");
      expect(json).not.toContain("private scanner details");
      const report = JSON.parse(json) as Report;
      for (const id of GITLEAKS_CHECKS) {
        expect(report.checks.find((c) => c.id === id)?.status).toBe(
          "couldnt_check",
        );
      }
    },
    30_000,
  );

  it.each(CASES)(
    "shows Couldn't check, and exits 1, when %s",
    async (name, { setup, couldntCheck }) => {
      const scratch = join(outRoot, name);
      const args = await setup(fixture, scratch);
      const out = join(scratch, "out");
      const io = {
        out: () => {},
        err: () => {},
        progress: () => {},
        color: false,
      };
      const code = await main(
        ["check", ...args, "--tier", "1", "--out", out],
        io,
      );
      const report = JSON.parse(
        await readFile(join(out, "report.json"), "utf8"),
      ) as Report;
      const statuses = new Map<string, Status>(
        report.checks.map((c) => [c.id, c.status]),
      );
      expect(
        Object.fromEntries(couldntCheck.map((id) => [id, statuses.get(id)])),
      ).toEqual(
        Object.fromEntries(couldntCheck.map((id) => [id, "couldnt_check"])),
      );
      expect(report.summary.result).toBe("blocked");
      expect(code).toBe(1);
    },
    30_000,
  );
});
