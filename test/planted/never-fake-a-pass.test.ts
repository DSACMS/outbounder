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
import type { GitHubClient } from "../../src/github/client.ts";
import { fakeGitHub } from "../helpers/fake-github.ts";
import type { FixtureRepo } from "../helpers/fixture-repo.ts";
import { createGoodFixture, GOOD_GITHUB } from "../helpers/good-fixture.ts";

// SPEC §7 rule 2: something in the way means Couldn't check, never Pass. Each
// case starts from the good fixture, which is clear when nothing is in the way.

const GITLEAKS_CHECKS = [
  "history.secrets",
  "history.pii",
  "history.impolite",
  "history.internal-hosts",
];

const HISTORY_CONTENT_CHECKS = [
  ...GITLEAKS_CHECKS,
  "history.sensitive-files",
  "history.data-files",
  "history.suppressions",
];

interface Case {
  setup: (
    fixture: FixtureRepo,
  ) => Promise<{ args: string[]; github: GitHubClient }>;
  couldntCheck: string[];
}

const CASES: [string, Case][] = [
  [
    "gitleaks is missing",
    {
      setup: (fixture) => {
        vi.stubEnv("OUTBOUNDER_GITLEAKS", "/nonexistent/gitleaks");
        return Promise.resolve({ args: [fixture.path], github: GOOD_GITHUB });
      },
      couldntCheck: GITLEAKS_CHECKS,
    },
  ],
  [
    "the local copy is a shallow clone, run with --allow-partial",
    {
      setup: async (fixture) => ({
        args: [await fixture.cloneAs("shallow"), "--allow-partial"],
        github: GOOD_GITHUB,
      }),
      couldntCheck: ["history.full-history", ...HISTORY_CONTENT_CHECKS],
    },
  ],
  [
    "the GitHub API can't be reached",
    {
      setup: (fixture) =>
        Promise.resolve({
          args: [fixture.path],
          github: fakeGitHub({ reason: "GitHub didn't answer in time." }),
        }),
      couldntCheck: ["codejson.tags", "history.pull-request-refs"],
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
  });

  it.each(CASES)(
    "shows Couldn't check, and exits 1, when %s",
    async (name, { setup, couldntCheck }) => {
      const { args, github } = await setup(fixture);
      const out = join(outRoot, name);
      const io = { out: () => {}, err: () => {}, color: false };
      const code = await main(
        ["check", ...args, "--tier", "1", "--out", out],
        io,
        { github },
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
