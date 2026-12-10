import { readFile } from "node:fs/promises";
import type { Document } from "yaml";
import { isNode, LineCounter, parseDocument } from "yaml";
import { sha256Hex } from "../core/canonical.ts";
import type { FileDecision } from "./schema.ts";
import {
  decisionKey,
  decisionsFileSchema,
  fileDecisions,
  SECTIONS,
} from "./schema.ts";

/** The decisions file can't be used. The CLI exits 3 (BUILD_PLAN §5.8). */
export class DecisionsError extends Error {}

export interface LoadedDecisions {
  /** Kept so `decide` can edit the file without losing comments. */
  document: Document;
  decisions: FileDecision[];
  /** `sha256:<hex>` of the file's bytes, recorded as `inputs.decisions`. */
  hash: string;
}

/** For example "false_positives entry 2, reason". */
function describePath(path: readonly PropertyKey[]): string {
  return path
    .map((part) =>
      typeof part === "number" ? `entry ${part + 1}` : String(part),
    )
    .join(", ");
}

/** The line of the deepest node along `path` that exists in the file. */
function lineOf(
  document: Document,
  lineCounter: LineCounter,
  path: readonly PropertyKey[],
): number {
  for (let depth = path.length; depth >= 0; depth--) {
    const node: unknown = document.getIn(path.slice(0, depth), true);
    if (isNode(node) && node.range) {
      return lineCounter.linePos(node.range[0]).line;
    }
  }
  return 1;
}

/** Parses and validates a decisions file. `name` is how messages refer to it. */
export function parseDecisions(bytes: Buffer, name: string): LoadedDecisions {
  const invalid = (line: number, detail: string): DecisionsError =>
    new DecisionsError(
      `${name} is invalid. Line ${line}: ${detail} Fix the file, then run outbounder again.`,
    );
  const lineCounter = new LineCounter();
  const document = parseDocument(bytes.toString("utf8"), {
    lineCounter,
    // Without this, messages quote the surrounding lines of the file.
    prettyErrors: false,
  });
  const [syntax] = document.errors;
  if (syntax !== undefined) {
    throw invalid(
      lineCounter.linePos(syntax.pos[0]).line,
      `this isn't valid YAML (${syntax.message}).`,
    );
  }
  const parsed = decisionsFileSchema.safeParse(document.toJS());
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    const path = issue?.path ?? [];
    const where = path.length === 0 ? "the file" : describePath(path);
    throw invalid(
      lineOf(document, lineCounter, path),
      `${where} ${issue?.message ?? "isn't valid"}.`,
    );
  }

  const decisions = fileDecisions(parsed.data);
  // A key used twice would leave it unclear which entry counts.
  const seen = new Set<string>();
  const indexIn = new Map<string, number>();
  for (const { entry } of decisions) {
    const section = SECTIONS[entry.kind];
    const index = indexIn.get(section) ?? 0;
    indexIn.set(section, index + 1);
    const key = `${entry.kind}\0${decisionKey(entry)}`;
    if (seen.has(key)) {
      throw invalid(
        lineOf(document, lineCounter, [section, index]),
        `${describePath([section, index])} repeats an earlier entry for ${decisionKey(entry)}. Keep one of them.`,
      );
    }
    seen.add(key);
  }
  return { document, decisions, hash: `sha256:${sha256Hex(bytes)}` };
}

/**
 * Reads and validates the decisions file. A missing file is fine (null)
 * unless the person named it with --decisions.
 */
export async function loadDecisions(
  path: string,
  mustExist: boolean,
): Promise<LoadedDecisions | null> {
  let bytes: Buffer;
  try {
    bytes = await readFile(path);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" && !mustExist) return null;
    if (code === "ENOENT") {
      throw new DecisionsError(
        `The decisions file ${path} doesn't exist. Check the path given with --decisions.`,
      );
    }
    if (code === undefined) throw error;
    throw new DecisionsError(
      `Couldn't read the decisions file ${path} (${code}).`,
    );
  }
  return parseDecisions(bytes, path);
}
