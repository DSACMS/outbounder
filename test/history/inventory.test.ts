import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FindingInput } from "../../src/core/report.ts";
import { acquire } from "../../src/git/acquire.ts";
import type { Repo } from "../../src/git/repo.ts";
import type { HistoryResult } from "../../src/history/evaluate.ts";
import { evaluateHistory } from "../../src/history/evaluate.ts";
import {
  HEADER_LIMIT,
  personalDataColumns,
  readHeader,
  readSensitiveFiles,
} from "../../src/history/inventory.ts";
import type { RunDir } from "../../src/run/tempdir.ts";
import { withRunDir } from "../../src/run/tempdir.ts";
import { findGitleaks } from "../../src/tools/gitleaks.ts";
import type { FixtureRepo } from "../helpers/fixture-repo.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";

const rules = readSensitiveFiles();
const MIB = 1024 * 1024;

describe("sensitive file names", () => {
  it.each([
    [".env", "env", null],
    ["config/.env.production", "env", null],
    [".env.example", null, null],
    ["app/.env.local.sample", null, null],
    ["infra/prod.tfvars", "terraform", null],
    ["infra/prod.tfvars.example", null, null],
    ["state/terraform.tfstate.backup", "terraform", null],
    ["home/.ssh/id_rsa", "ssh-key", null],
    ["home/.ssh/id_rsa.pub", null, null],
    ["certs/server.PEM", "key", null],
    ["deploy/.kube/config", "cloud-credentials", null],
    ["config", null, null],
    ["client_secret_123.json", "cloud-credentials", null],
    [".netrc", "auth", null],
    ["db/app.sqlite3", null, "database"],
    ["exports/claims.XLSX", null, "spreadsheet"],
    ["analysis/cohort.sas7bdat", null, "data-format"],
    ["README.md", null, null],
  ])("%s: credential %s, data %s", (path, credential, data) => {
    expect(rules.credential(path)).toBe(credential);
    expect(rules.dataFile(path)).toBe(data);
  });
});

describe("personalDataColumns", () => {
  it.each([
    ["one strong column", "id,ssn,amount", ["ssn"]],
    ["one weak column", "id,zip,amount", []],
    [
      "two weak columns",
      "id,first_name,last_name",
      ["first_name", "last_name"],
    ],
    [
      "other spellings",
      '"First Name";Last-Name;DOB',
      ["dob", "first_name", "last_name"],
    ],
    ["tabs, a BOM and CRLF", "\uFEFFpatient_id\tvisit\r\nrow", ["patient_id"]],
    ["only the first line", "id,amount\nfirst_name,last_name", []],
    ["a first row that's data", "123,Jane,Doe,1980-01-01", []],
  ])("%s", (_name, header, columns) => {
    expect(personalDataColumns(header, rules)).toEqual(columns);
  });
});

/** Runs the history scan without gitleaks: the checks here only need git. */
function scan(fixture: FixtureRepo): Promise<HistoryResult> {
  return withRunDir(async (runDir) =>
    evaluateHistory({
      repo: await acquireRepo(fixture, runDir),
      runDir,
      gitleaks: await findGitleaks(runDir, {
        OUTBOUNDER_GITLEAKS: "/nonexistent/gitleaks",
      }),
    }),
  );
}

function acquireRepo(fixture: FixtureRepo, runDir: RunDir): Promise<Repo> {
  return acquire(fixture.path, runDir, {
    allowPartial: false,
  });
}

const where = (f: FindingInput) =>
  `${f.rule} ${f.path} ${f.location}${f.preview === null ? "" : ` ${f.preview}`}`;

describe("history file inventory", () => {
  let fixture: FixtureRepo;
  beforeAll(async () => {
    fixture = await createFixtureRepo({
      commits: [
        {
          id: "a",
          message: "Start",
          files: {
            ".env": "PLACEHOLDER=1\n",
            ".env.example": "PLACEHOLDER=\n",
            "infra/prod.tfvars.example": 'region = "x"\n',
            "data/people.csv": "id,first_name,last_name\n1,a,b\n",
            "data/small.csv": "id,amount\n1,2\n",
            "data/at-limit.csv": `id\n${"x".repeat(MIB - 3)}`,
            "data/big.tsv": `id\tamount\n${"x".repeat(MIB)}`,
            "db/app.sqlite": "not really a database\n",
            "src/app.ts": "const x = 1; // gitleaks:allow\n",
          },
        },
        {
          id: "b",
          message: "Clean up",
          files: {
            ".env": null,
            ".gitleaksignore": "abc:file:rule:1\n",
            "src/app.ts": "const x = 1;\n",
          },
        },
      ],
      branches: { main: "b" },
      checkout: { branch: "main" },
    });
  });
  afterAll(() => fixture.cleanup());

  it("finds credential and data files, and suppressions", async () => {
    const { checks, findings } = await scan(fixture);
    const { a } = fixture.shas;
    const of = (check: string) =>
      findings
        .filter((f) => f.check === check)
        .map(where)
        .sort();
    expect(of("history.sensitive-files")).toEqual([
      "outbounder-file-env .env history_only",
    ]);
    expect(of("history.data-files")).toEqual([
      "outbounder-data-database db/app.sqlite head",
      "outbounder-data-large-table data/big.tsv head",
      "outbounder-data-table-columns data/people.csv head columns: first_name, last_name",
    ]);
    expect(
      findings
        .filter((f) => f.check === "history.suppressions")
        .map((f) => `${f.rule} ${f.path} ${f.commit === a ? "a" : "b"}`)
        .sort(),
    ).toEqual([
      "outbounder-gitleaks-allow src/app.ts a",
      "outbounder-gitleaksignore .gitleaksignore b",
    ]);
    const status = (id: string) => checks.find((c) => c.id === id)?.status;
    expect(status("history.sensitive-files")).toBe("fail");
    expect(status("history.data-files")).toBe("needs_person");
    expect(status("history.suppressions")).toBe("needs_person");
    expect(
      findings
        .filter((f) => f.check === "history.data-files")
        .every((f) => f.sensitiveContent),
    ).toBe(true);
  });

  it("reads a table's header without reading past its limit", async () => {
    await withRunDir(async (runDir) => {
      const repo = await acquireRepo(fixture, runDir);
      const blob = await repo.git.run(
        ["rev-parse", `${fixture.shas.a}:data/big.tsv`],
        { cwd: repo.gitDir },
      );
      const header = await readHeader(repo, blob);
      expect(Buffer.byteLength(header)).toBe(HEADER_LIMIT);
      expect(header.startsWith("id\tamount\n")).toBe(true);
    });
  });
});
