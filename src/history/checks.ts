import type { CheckInput } from "../core/report.ts";

export interface HistoryCheckMeta {
  id: string;
  title: string;
  level: CheckInput["level"];
  /** The status an unresolved finding gives the check (BUILD_PLAN §5.2). */
  findingStatus: "fail" | "needs_person";
}

/** Every history check (BUILD_PLAN §5.2). */
export const HISTORY_CHECKS = {
  fullHistory: {
    id: "history.full-history",
    title: "The scan covers the full history",
    level: "blocking",
    findingStatus: "fail",
  },
  pullRequestRefs: {
    id: "history.pull-request-refs",
    title: "The scan covers old pull requests",
    level: "blocking",
    findingStatus: "fail",
  },
  secrets: {
    id: "history.secrets",
    title: "No passwords, keys or tokens in the history",
    level: "blocking",
    findingStatus: "fail",
  },
  pii: {
    id: "history.pii",
    title: "No PII numbers in the history",
    level: "blocking",
    findingStatus: "needs_person",
  },
  impolite: {
    id: "history.impolite",
    title: "No rude language in the history",
    level: "warning",
    findingStatus: "needs_person",
  },
  internalHosts: {
    id: "history.internal-hosts",
    title: "No internal URLs or IP addresses in the history",
    level: "blocking",
    findingStatus: "needs_person",
  },
  sensitiveFiles: {
    id: "history.sensitive-files",
    title: "No credential files were ever committed",
    level: "blocking",
    findingStatus: "fail",
  },
  dataFiles: {
    id: "history.data-files",
    title: "No data files in the history",
    level: "blocking",
    findingStatus: "needs_person",
  },
  emails: {
    id: "history.emails",
    title: "Email addresses that become public",
    level: "info",
    findingStatus: "needs_person",
  },
  suppressions: {
    id: "history.suppressions",
    title: "gitleaks suppressions in the repo",
    level: "info",
    findingStatus: "needs_person",
  },
} as const satisfies Record<string, HistoryCheckMeta>;

/** The fields every history check shares. */
export function historyBase(
  meta: HistoryCheckMeta,
): Pick<
  CheckInput,
  "id" | "section" | "title" | "level" | "legacy" | "override"
> {
  return {
    id: meta.id,
    section: "commit-history",
    title: meta.title,
    level: meta.level,
    legacy: null,
    override: null,
  };
}
