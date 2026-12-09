import { readFileSync } from "node:fs";
import { posix } from "node:path";
import picomatch from "picomatch";
import { z } from "zod";
import { compareCodePoints } from "../core/sort.ts";
import type { Repo } from "../git/repo.ts";
import { RULES_DIR } from "../rules/load.ts";
import type { FindingSource } from "./finding.ts";

// Files that shouldn't be in the history, even if deleted later (SPEC §5,
// BUILD_PLAN chunk 13). Files are judged by name and size, and CSV and TSV
// files by their header row. Their contents are never reported.

/** One version of a file: a commit that added or changed it. */
export interface FileVersion {
  commit: string;
  path: string;
  blob: string;
}

const SHA = /^[0-9a-f]{40}$/;

/**
 * Runs `git log --all -z --format=%x01%H …` and calls `onToken` with each
 * NUL-separated token that follows a commit line, along with that commit.
 */
export async function commitTokens(
  repo: Repo,
  args: readonly string[],
  onToken: (commit: string, token: string) => void,
): Promise<void> {
  let commit: string | null = null;
  let first = false;
  await repo.git.records(
    ["log", "--all", "-z", "--format=%x01%H", ...args],
    "\0",
    (token) => {
      if (token.startsWith("\x01")) {
        commit = token.slice(1);
        if (!SHA.test(commit)) {
          throw new Error(
            "Internal error: git log gave a commit line outbounder couldn't read.",
          );
        }
        first = true;
        return;
      }
      // git puts one newline between a commit line and what follows it.
      const text = first ? token.replace(/^\n/, "") : token;
      first = false;
      if (commit !== null && text !== "") onToken(commit, text);
    },
    { cwd: repo.gitDir },
  );
}

/** Every file version added or changed on any ref, from one pass over the history. */
export async function listFileVersions(repo: Repo): Promise<FileVersion[]> {
  const versions: FileVersion[] = [];
  // Each change is a status token, then its path token.
  let change: { commit: string; blob: string; deleted: boolean } | null = null;
  await commitTokens(
    repo,
    ["--raw", "--no-renames", "--no-abbrev"],
    (commit, token) => {
      if (change !== null) {
        if (!change.deleted) {
          versions.push({ commit, path: token, blob: change.blob });
        }
        change = null;
        return;
      }
      // :<old mode> <new mode> <old blob> <new blob> <status>
      const [, , , blob = "", status = ""] = token.slice(1).split(" ");
      if (!token.startsWith(":") || !SHA.test(blob)) {
        throw new Error(
          "Internal error: git log gave a file change outbounder couldn't read.",
        );
      }
      change = { commit, blob, deleted: status === "D" };
    },
  );
  return versions;
}

const categorySchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  description: z.string(),
  globs: z.array(z.string()).min(1),
  except: z.array(z.string()).optional(),
});

const sensitiveFilesSchema = z.strictObject({
  credentials: z.array(categorySchema),
  data: z.array(categorySchema),
  tables: z.strictObject({
    globs: z.array(z.string()).min(1),
    largerThan: z.int().positive(),
    strongColumns: z.array(z.string()),
    weakColumns: z.array(z.string()),
  }),
});

/** The file name rules from rules/sensitive-files.json, ready to match. */
export interface SensitiveFiles {
  /** The category ID of a credential file, or null. */
  credential(path: string): string | null;
  /** The category ID of a data file judged by name alone, or null. */
  dataFile(path: string): string | null;
  isTable(path: string): boolean;
  largerThan: number;
  strongColumns: readonly string[];
  weakColumns: readonly string[];
}

/**
 * Patterns without a slash match the file name in any folder; the others
 * match the whole path. picomatch's own `basename` option can't do this: it
 * matches every pattern against the file name, so a pattern with a folder
 * in it would never match.
 */
function globMatcher(globs: readonly string[]): (path: string) => boolean {
  const matchers = globs.map((glob) => {
    const matches = picomatch(glob, { dot: true, nocase: true });
    return glob.includes("/")
      ? matches
      : (path: string) => matches(posix.basename(path));
  });
  return (path) => matchers.some((matches) => matches(path));
}

function categoryMatcher(
  categories: readonly z.infer<typeof categorySchema>[],
): (path: string) => string | null {
  const matchers = categories.map((category) => ({
    id: category.id,
    matches: globMatcher(category.globs),
    excluded: globMatcher(category.except ?? []),
  }));
  return (path) =>
    matchers.find((m) => m.matches(path) && !m.excluded(path))?.id ?? null;
}

export function parseSensitiveFiles(json: unknown): SensitiveFiles {
  const rules = sensitiveFilesSchema.parse(json);
  return {
    credential: categoryMatcher(rules.credentials),
    dataFile: categoryMatcher(rules.data),
    isTable: globMatcher(rules.tables.globs),
    largerThan: rules.tables.largerThan,
    strongColumns: rules.tables.strongColumns,
    weakColumns: rules.tables.weakColumns,
  };
}

export function readSensitiveFiles(): SensitiveFiles {
  return parseSensitiveFiles(
    JSON.parse(
      readFileSync(new URL("sensitive-files.json", RULES_DIR), "utf8"),
    ),
  );
}

/** Separators, case and spacing don't matter: "First Name" is first_name. */
function columnKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * The listed column names a header row contains, when there are enough to
 * suggest personal data: 1 or more strong columns, or 2 or more weak ones.
 * Only names from the lists are returned, so a first row that's really data
 * can't put a value in the outputs.
 */
export function personalDataColumns(
  header: string,
  rules: Pick<SensitiveFiles, "strongColumns" | "weakColumns">,
): string[] {
  const line = header.replace(/^\uFEFF/, "").split(/\r?\n/)[0] ?? "";
  const keys = new Set(line.split(/[,;\t|]/).map(columnKey));
  const strong = rules.strongColumns.filter((c) => keys.has(columnKey(c)));
  const weak = rules.weakColumns.filter((c) => keys.has(columnKey(c)));
  if (strong.length === 0 && weak.length < 2) return [];
  return [...strong, ...weak].sort(compareCodePoints);
}

/** The most of a table that's read to find its header row. */
export const HEADER_LIMIT = 4096;

/** The start of a file, at most HEADER_LIMIT bytes, which holds a table's header row. */
export async function readHeader(repo: Repo, blob: string): Promise<string> {
  const head = await repo.git.head(["cat-file", "blob", blob], HEADER_LIMIT, {
    cwd: repo.gitDir,
  });
  return head.toString("utf8");
}

async function blobSizes(
  repo: Repo,
  blobs: readonly string[],
): Promise<Map<string, number>> {
  const sizes = new Map<string, number>();
  if (blobs.length === 0) return sizes;
  const out = await repo.git.run(
    ["cat-file", "--batch-check=%(objectname) %(objectsize)"],
    { cwd: repo.gitDir, input: `${blobs.join("\n")}\n` },
  );
  for (const line of out.split("\n")) {
    const [blob = "", size = ""] = line.split(" ");
    if (!SHA.test(blob) || !/^[0-9]+$/.test(size)) {
      throw new Error(
        "Internal error: git cat-file gave a size outbounder couldn't read.",
      );
    }
    sizes.set(blob, Number(size));
  }
  return sizes;
}

export interface Inventory {
  credentialFiles: FindingSource[];
  dataFiles: FindingSource[];
}

/**
 * Sorts every file version into credential files and data files. Each
 * table's blob is read once, up to its first line, however many versions
 * share it.
 */
export async function scanInventory(
  repo: Repo,
  versions: readonly FileVersion[],
  rules: SensitiveFiles,
): Promise<Inventory> {
  const source = (
    check: string,
    rule: string,
    version: FileVersion,
    shown?: string,
  ): FindingSource => ({
    check,
    rule,
    path: version.path,
    line: null,
    commit: version.commit,
    value: null,
    ...(shown === undefined ? {} : { shown }),
  });
  const credentialFiles: FindingSource[] = [];
  const dataFiles: FindingSource[] = [];
  const tables: FileVersion[] = [];
  for (const version of versions) {
    const credential = rules.credential(version.path);
    const dataFile = rules.dataFile(version.path);
    if (credential !== null) {
      credentialFiles.push(
        source(
          "history.sensitive-files",
          `outbounder-file-${credential}`,
          version,
        ),
      );
    } else if (dataFile !== null) {
      dataFiles.push(
        source("history.data-files", `outbounder-data-${dataFile}`, version),
      );
    } else if (rules.isTable(version.path)) {
      tables.push(version);
    }
  }

  const blobs = [...new Set(tables.map((t) => t.blob))];
  const sizes = await blobSizes(repo, blobs);
  const columns = new Map<string, string[]>();
  // One at a time: a repo can hold thousands of table versions.
  for (const blob of blobs) {
    columns.set(blob, personalDataColumns(await readHeader(repo, blob), rules));
  }
  for (const table of tables) {
    const found = columns.get(table.blob) ?? [];
    if (found.length > 0) {
      dataFiles.push(
        source(
          "history.data-files",
          "outbounder-data-table-columns",
          table,
          `columns: ${found.join(", ")}`,
        ),
      );
    } else if ((sizes.get(table.blob) ?? 0) > rules.largerThan) {
      dataFiles.push(
        source("history.data-files", "outbounder-data-large-table", table),
      );
    }
  }
  return { credentialFiles, dataFiles };
}
