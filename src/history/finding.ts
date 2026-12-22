import type { FindingInput } from "../core/report.ts";
import type { FindingLocation } from "../core/types.ts";
import type { HistoryIndex } from "./index.ts";

/** Checks whose findings may hold real data, so the agent must not open them (BUILD_PLAN D14). */
const SENSITIVE_CHECKS: ReadonlySet<string> = new Set([
  "history.pii",
  "history.data-files",
  "history.sensitive-files",
]);

/** Secrets shorter than this show no characters at all (BUILD_PLAN D8). */
const PREVIEW_MIN_LENGTH = 16;

/** What a history pass found, before it becomes a Finding. */
export interface FindingSource {
  check: string;
  rule: string;
  path: string;
  line: number | null;
  commit: string;
  /**
   * The matched text, used to work out the location and a secret's preview.
   * It's never stored. null for findings about a whole file.
   */
  value: string | null;
  /** What the outputs show for a finding that isn't a secret (BUILD_PLAN §5.4). */
  shown?: string;
  host?: string;
  /** For a secret: its line with the values replaced (`redactLine`). */
  redactedLine?: string | null;
}

/** A secret's first 4 characters, only when it's long enough (BUILD_PLAN §5.4). */
export function secretPreview(secret: string): string {
  return secret.length >= PREVIEW_MIN_LENGTH ? `${secret.slice(0, 4)}…` : "…";
}

const REDACTED = "[redacted]";

/** How much of a long line to keep on each side of the first redaction. */
const CONTEXT_CHARS = 120;

/**
 * The line a secret was found on, with every matched value on it replaced,
 * so an agent can judge the finding without seeing the value
 * (BUILD_PLAN §5.4). Overlapping matches are replaced as one, so no part of
 * either survives. null when the secret isn't on the line as matched, such
 * as a key that spans lines.
 */
export function redactLine(
  line: string,
  secret: string,
  values: readonly string[],
): string | null {
  if (secret === "" || !line.includes(secret)) return null;
  const ranges: [number, number][] = [];
  for (const value of new Set([secret, ...values])) {
    if (value === "") continue;
    for (
      let at = line.indexOf(value);
      at !== -1;
      at = line.indexOf(value, at + 1)
    ) {
      ranges.push([at, at + value.length]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  let redacted = "";
  let firstStart = -1;
  let pos = 0;
  for (const [start, end] of ranges) {
    if (start < pos) {
      pos = Math.max(pos, end);
      continue;
    }
    redacted += line.slice(pos, start);
    if (firstStart === -1) firstStart = redacted.length;
    redacted += REDACTED;
    pos = end;
  }
  redacted += line.slice(pos);

  // Cut only after redacting, so a cut can never leave part of a value.
  const from = Math.max(0, firstStart - CONTEXT_CHARS);
  const to = Math.min(
    redacted.length,
    firstStart + REDACTED.length + CONTEXT_CHARS,
  );
  const prefix = from > 0 ? "…" : "";
  const suffix = to < redacted.length ? "…" : "";
  return `${prefix}${redacted.slice(from, to)}${suffix}`.trim();
}

/** `<check>:<rule>:<path>:<commit first 12>:<line or 0>` (BUILD_PLAN §5.3). */
export function findingFingerprint(
  source: Pick<FindingSource, "check" | "rule" | "path" | "line" | "commit">,
): string {
  return `${source.check}:${source.rule}:${source.path}:${source.commit.slice(0, 12)}:${source.line ?? 0}`;
}

async function locate(
  index: HistoryIndex,
  source: FindingSource,
): Promise<FindingLocation> {
  if (!index.mainCommits.has(source.commit)) return "pr_ref_only";
  const atHead =
    source.value === null
      ? index.headPaths.has(source.path)
      : await index.headContains(source.path, source.value);
  return atHead ? "head" : "history_only";
}

/** Turns what a pass found into a finding. The raw value doesn't survive this. */
export async function makeFinding(
  index: HistoryIndex,
  source: FindingSource,
): Promise<FindingInput> {
  let preview = source.shown ?? null;
  if (source.check === "history.secrets" && source.value !== null) {
    preview = secretPreview(source.value);
  }
  return {
    check: source.check,
    rule: source.rule,
    path: source.path,
    line: source.line,
    commit: source.commit,
    location: await locate(index, source),
    preview,
    sensitiveContent: SENSITIVE_CHECKS.has(source.check),
    host: source.host ?? null,
    redactedLine: source.redactedLine ?? null,
    fingerprint: findingFingerprint(source),
  };
}
