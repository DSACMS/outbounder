import linguist from "linguist-js";
import type { CheckInput } from "../core/report.ts";
import { compareCodePoints } from "../core/sort.ts";
import type { CodeJson } from "./validate.ts";
import { baseCheck, CODEJSON_CHECKS, notComparable } from "./validate.ts";

/** A language counts as significant at this share of the detected bytes. */
const SIGNIFICANT_SHARE = 0.1;

export type Analyse = typeof linguist.analyseFolders;

/** Detected languages and their byte counts in a checked-out folder. */
export async function detectLanguages(
  dir: string,
  analyse: Analyse = linguist.analyseFolders,
): Promise<Record<string, number>> {
  const { languages } = await analyse([dir], {
    // Without offline, linguist-js downloads fresh language data each run,
    // so results could change between runs (BUILD_PLAN D4).
    offline: true,
    keepVendored: false,
    calculateLines: false,
    categories: ["programming", "markup"],
    // The folder holds exactly the committed files. GitHub counts all of
    // them, even ones a .gitignore pattern matches.
    checkIgnored: false,
  });
  return Object.fromEntries(
    Object.entries(languages.results).map(([name, { bytes }]) => [name, bytes]),
  );
}

/** Compares code.json's languages with the detected ones, ignoring case. */
export function compareLanguages(
  listed: readonly string[],
  detected: Readonly<Record<string, number>>,
): { unlisted: string[]; undetected: string[] } {
  const total = Object.values(detected).reduce((sum, bytes) => sum + bytes, 0);
  const listedLower = new Set(listed.map((l) => l.toLowerCase()));
  const detectedLower = new Set(
    Object.keys(detected).map((l) => l.toLowerCase()),
  );
  return {
    unlisted: Object.entries(detected)
      .filter(
        ([name, bytes]) =>
          bytes >= total * SIGNIFICANT_SHARE &&
          !listedLower.has(name.toLowerCase()),
      )
      .map(([name]) => name)
      .sort(compareCodePoints),
    undetected: listed.filter((l) => !detectedLower.has(l.toLowerCase())),
  };
}

const quoted = (names: readonly string[]): string =>
  names.map((n) => `\`${n}\``).join(", ");

/** The `codejson.languages` check. `detect` runs only when code.json is valid. */
export async function languagesCheck(
  codeJson: CodeJson,
  detect: () => Promise<Record<string, number>>,
): Promise<CheckInput> {
  const meta = CODEJSON_CHECKS.languages;
  if (codeJson.kind !== "valid") return notComparable(meta, codeJson);
  const { unlisted, undetected } = compareLanguages(
    codeJson.data.languages,
    await detect(),
  );
  if (unlisted.length === 0 && undetected.length === 0) {
    return { ...baseCheck(meta), status: "pass", message: null, fix: null };
  }
  const problems: string[] = [];
  const steps: string[] = [];
  if (unlisted.length > 0) {
    problems.push(
      `The repo is at least 10% ${quoted(unlisted)}, but code.json doesn't list ${unlisted.length === 1 ? "it" : "them"}.`,
    );
    steps.push(`Add ${quoted(unlisted)} to \`languages\` in code.json.`);
  }
  if (undetected.length > 0) {
    // The schema accepts arbitrary strings here. Report positions, never
    // unverified values from code.json.
    const unknownNames = new Set(undetected);
    const fields = codeJson.data.languages.flatMap((name, i) =>
      unknownNames.has(name) ? [`languages[${i}]`] : [],
    );
    problems.push(
      `outbounder didn't detect the languages listed at ${quoted(fields)} in code.json.`,
    );
    steps.push(
      `Check ${quoted(fields)} against the language names GitHub shows for the repo. Correct the spelling or remove the entries that don't apply.`,
    );
  }
  return {
    ...baseCheck(meta),
    status: "fail",
    message: problems.join(" "),
    fix: {
      summary: "Make code.json's languages match the repo.",
      steps,
      file: "code.json",
      snippet: null,
    },
  };
}
