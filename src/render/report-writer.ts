import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { canonicalJson } from "../core/canonical.ts";
import type { Report } from "../core/types.ts";
import type { TierRules } from "../rules/load.ts";
import { checklistName, renderChecklist } from "./checklist.ts";

/** report.json: sorted keys, 2-space indent, trailing newline (BUILD_PLAN §5.5). */
export function serializeReport(report: Report): string {
  return `${canonicalJson(report, 2)}\n`;
}

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export interface WrittenOutputs {
  /** The files written, as `<out>/<name>`. */
  paths: string[];
  warnings: string[];
}

/** Writes report.json, then the tier's checklist merged into any existing copy. */
export async function writeOutputs(
  out: string,
  report: Report,
  rules: TierRules,
): Promise<WrittenOutputs> {
  await mkdir(out, { recursive: true });
  const reportPath = join(out, "report.json");
  await writeFile(reportPath, serializeReport(report));

  const existing = await readIfExists(
    join(out, checklistName(report.subject.tier)),
  );
  const checklist = renderChecklist(
    report,
    rules.rules,
    rules.checklist,
    existing,
  );
  const checklistPath = join(out, checklist.name);
  await writeFile(checklistPath, checklist.text);
  return { paths: [reportPath, checklistPath], warnings: checklist.warnings };
}
