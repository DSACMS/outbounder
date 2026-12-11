import type { FindingLocation, Status } from "../../src/core/types.ts";
import { PERSONAL_EMAIL } from "./repo.ts";

/** What the planted repo must give each history check. */
export const EXPECTED_STATUSES: Record<string, Status> = {
  "history.full-history": "pass",
  "history.pull-request-refs": "pass",
  "history.secrets": "fail",
  "history.pii": "needs_person",
  "history.impolite": "needs_person",
  "history.internal-hosts": "needs_person",
  "history.sensitive-files": "fail",
  "history.data-files": "needs_person",
  "history.emails": "needs_person",
  "history.suppressions": "needs_person",
};

export interface ExpectedFinding {
  check: string;
  rule: string;
  /** "" for commit metadata (messages and emails). */
  path: string;
  location: FindingLocation;
  /** The host, for host findings. The address, for email findings. */
  shown?: string;
}

const secret = (
  path: string,
  location: FindingLocation,
  rules = ["aws-access-token", "cms-aws-access-key"],
): ExpectedFinding[] =>
  rules.map((rule) => ({ check: "history.secrets", rule, path, location }));

const pii = (type: string): ExpectedFinding => ({
  check: "history.pii",
  rule: `outbounder-pii-${type}`,
  path: "notes/people.txt",
  location: "head",
});

const host = (kind: string, shown: string): ExpectedFinding => ({
  check: "history.internal-hosts",
  rule: `outbounder-host-${kind}`,
  path: "deploy/hosts.txt",
  location: "head",
  shown,
});

const file = (
  check: string,
  rule: string,
  path: string,
  location: FindingLocation = "head",
): ExpectedFinding => ({ check, rule: `outbounder-${rule}`, path, location });

/**
 * Every finding of a blocking check. The planted repo must give exactly these:
 * a missing one is a missed problem, an extra one a false alarm.
 */
export const EXPECTED_BLOCKING: ExpectedFinding[] = [
  // Each secret matches a built-in gitleaks rule and a CMS rule (BUILD_PLAN D5).
  ...secret("config/current.ts", "head"),
  ...secret("allowed.ts", "head"),
  ...secret("old/deleted.ts", "history_only", ["github-pat", "cms-github-pat"]),
  ...secret("side.txt", "history_only"),
  ...secret("release.txt", "history_only"),
  ...secret("pr.txt", "pr_ref_only"),
  ...["ssn", "mbi", "hicn", "npi", "credit-card", "itin", "dea"].map(pii),
  host("ipv4", "10.20.30.40"),
  host("name", "jenkins.corp"),
  host("url", "buildserver"),
  host("url", "mydb.abc123.us-east-1.rds.amazonaws.com"),
  host("url", "jira.planted.gov"),
  file("history.sensitive-files", "file-env", ".env", "history_only"),
  file("history.sensitive-files", "file-ssh-key", "keys/id_rsa"),
  file("history.sensitive-files", "file-key", "certs/server.pem"),
  file("history.sensitive-files", "file-terraform", "infra/prod.tfstate"),
  file("history.sensitive-files", "file-cloud-credentials", "kubeconfig"),
  file("history.sensitive-files", "file-auth", ".netrc"),
  file("history.data-files", "data-database", "db/app.sqlite"),
  file("history.data-files", "data-data-format", "analysis/claims.parquet"),
  file("history.data-files", "data-spreadsheet", "exports/members.xlsx"),
  file("history.data-files", "data-table-columns", "data/people.csv"),
  file("history.data-files", "data-large-table", "data/big.csv"),
];

/** Findings of warning and info checks that must be there. Others may be too. */
export const EXPECTED_NON_BLOCKING: ExpectedFinding[] = [
  file("history.impolite", "impolite", "src/messages.ts"),
  // The rude word in the "Clean up" commit message.
  file("history.impolite", "impolite", "", "history_only"),
  {
    check: "history.emails",
    rule: "outbounder-email-author",
    path: "",
    location: "history_only",
    shown: PERSONAL_EMAIL,
  },
  file("history.suppressions", "gitleaks-allow", "allowed.ts"),
  file("history.suppressions", "gitleaksignore", ".gitleaksignore"),
];
