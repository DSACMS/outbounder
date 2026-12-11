// The planted-problems repo (BUILD_PLAN chunk 17): one of every problem the
// history checks look for, in the places a scan has to reach, plus look-alikes
// that must not be reported. Every secret and PII value is built at runtime.
import { readImpoliteWords } from "../../src/history/impolite.ts";
import {
  breakCheckDigit,
  fakeAwsKeyId,
  fakeCreditCard,
  fakeDea,
  fakeGitHubToken,
  fakeHicn,
  fakeItin,
  fakeMbi,
  fakeNpi,
  fakeSsn,
} from "../helpers/fake-data.ts";
import type { FixtureSpec } from "../helpers/fixture-repo.ts";
import { goodFixtureFiles } from "../helpers/good-fixture.ts";

/** Any word from the list will do, so no rude word is written out here. */
export const RUDE_WORD = readImpoliteWords().words[0] ?? "";

export const PERSONAL_EMAIL = "planted.person@example.net";

const secrets = {
  current: fakeAwsKeyId("planted-current"),
  allowed: fakeAwsKeyId("planted-allowed"),
  deleted: fakeGitHubToken("planted-deleted"),
  side: fakeAwsKeyId("planted-side"),
  tagged: fakeAwsKeyId("planted-tagged"),
  pr: fakeAwsKeyId("planted-pr"),
};

const pii = {
  ssn: fakeSsn("planted"),
  mbi: fakeMbi("planted"),
  hicn: fakeHicn("planted"),
  npi: fakeNpi("planted"),
  card: fakeCreditCard("planted"),
  itin: fakeItin("planted"),
  dea: fakeDea("planted"),
};

/** Every raw secret and PII value the repo holds. None may ever appear in an output. */
export function plantedValues(): string[] {
  return [...Object.values(secrets), ...Object.values(pii)];
}

const awsLine = (key: string) => `const id = "${key}";\n`;

/** A file just over the 1 MiB size limit for tables, with no personal-data columns. */
const LARGE_TABLE = `id,amount\n${"1,2\n".repeat(270_000)}`;

export function plantedSpec(): FixtureSpec {
  return {
    commits: [
      {
        id: "root",
        message: "Add the project files",
        files: goodFixtureFiles(),
      },
      {
        id: "add",
        message: "Add settings, data and notes",
        files: {
          // Secrets
          "config/current.ts": `// settings\n${awsLine(secrets.current)}`,
          "old/deleted.ts": `token: ${secrets.deleted}\n`,
          "allowed.ts": `const id = "${secrets.allowed}"; // gitleaks:allow\n`,
          // PII, one type per line. The last line's check digit is wrong.
          "notes/people.txt": [
            `SSN: ${pii.ssn}`,
            `MBI: ${pii.mbi}`,
            `medicare ${pii.hicn}`,
            `NPI: ${pii.npi}`,
            `card ${pii.card}`,
            `ITIN: ${pii.itin}`,
            `DEA: ${pii.dea}`,
            `NPI: ${breakCheckDigit(fakeNpi("planted-bad"))}`,
            "",
          ].join("\n"),
          // Hosts: one per flagged category, then ignored and skim-list ones.
          "deploy/hosts.txt": [
            "db: 10.20.30.40",
            "ci: jenkins.corp",
            "jobs: http://buildserver:8080/job",
            "store: postgres://mydb.abc123.us-east-1.rds.amazonaws.com:5432/app",
            "tickets: https://jira.planted.gov/browse/X-1",
            "code: https://github.com/DSACMS/outbounder",
            "local: http://localhost:3000",
            "docs: https://example.com/guide",
            "data: https://data.cms.gov/",
            "",
          ].join("\n"),
          // A rude word in code, and words that only contain one.
          "src/messages.ts": `// ${RUDE_WORD} this\n// class assert passed\n`,
          // Credential files, one per category, and templates that are fine.
          ".env": "DEBUG=true\n",
          ".env.example": "DEBUG=false\n",
          "keys/id_rsa": "placeholder\n",
          "certs/server.pem": "placeholder\n",
          "infra/prod.tfstate": "{}\n",
          "infra/vars.tfvars.example": "region = here\n",
          kubeconfig: "placeholder\n",
          ".netrc": "placeholder\n",
          // Data files, one per category, and a small table that's fine.
          "db/app.sqlite": "placeholder\n",
          "analysis/claims.parquet": "placeholder\n",
          "exports/members.xlsx": "placeholder\n",
          "data/people.csv": "id,ssn,first_name\n1,x,y\n",
          "data/big.csv": LARGE_TABLE,
          "data/small.csv": "id,amount\n1,2\n",
          // A suppression file. It hides nothing from outbounder.
          ".gitleaksignore": "# nothing to skip\n",
        },
      },
      {
        id: "main",
        message: `Clean up ${RUDE_WORD} leftovers`,
        author: { name: "Planted Person", email: PERSONAL_EMAIL },
        files: { "old/deleted.ts": null, ".env": null },
      },
      {
        id: "side",
        parent: "root",
        message: "Try something",
        files: { "side.txt": awsLine(secrets.side) },
      },
      {
        id: "tagged",
        parent: "root",
        message: "Release",
        files: { "release.txt": awsLine(secrets.tagged) },
      },
      {
        id: "pr",
        parent: "main",
        message: "Propose a change",
        files: { "pr.txt": awsLine(secrets.pr) },
      },
    ],
    branches: { main: "main", side: "side" },
    tags: { "v1.0": "tagged" },
    pullRequests: { 4: "pr" },
    checkout: { branch: "main" },
  };
}
