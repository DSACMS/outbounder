import type { CMSCodeJSON } from "codejson-core";
import { CMSCodeJSONSchema } from "codejson-core";
import type { z } from "zod";
import type { CheckInput } from "../core/report.ts";
import type { Fix } from "../core/types.ts";
import type { Repo } from "../git/repo.ts";
import { listHeadFiles, readHeadFile } from "../git/repo.ts";

/** What the repo's code.json turned out to be. */
export type CodeJson =
  | { kind: "missing" }
  | { kind: "unparseable"; message: string }
  | { kind: "invalid"; data: unknown; problems: string[] }
  | { kind: "valid"; data: CMSCodeJSON };

const GENERATOR_STEPS = [
  "Add the automated-codejson-generator GitHub Action (https://github.com/DSACMS/automated-codejson-generator), which creates code.json and keeps it up to date.",
  "Or fill in the form at https://dsacms.github.io/codejson-generator and add the code.json it gives you to the top of the repo.",
];

/** "line 3, column 5" from a JSON.parse message, when V8 gives one. */
function describeParseError(message: string, text: string): string {
  const at = /\(line (\d+) column (\d+)\)/.exec(message);
  if (at) return `it breaks at line ${at[1]}, column ${at[2]}`;
  if (message.startsWith("Unexpected end of JSON input")) {
    const lines = text.split("\n");
    const column = (lines.at(-1) ?? "").length + 1;
    return `it ends early, at line ${lines.length}, column ${column}`;
  }
  // V8 gives no position for an unexpected token, and its message quotes the
  // file's text, so only the token is passed on.
  const token = /^Unexpected token '(.+?)'/.exec(message)?.[1];
  return token === undefined
    ? "it isn't valid JSON"
    : `it has an unexpected \`${token}\``;
}

function formatIssue(issue: z.core.$ZodIssue): string {
  const path = issue.path.map(String).join(".");
  return path === "" ? issue.message : `${path}: ${issue.message}`;
}

/** Reads code.json at the top of the repo at HEAD and validates it (CMS profile). */
export async function readCodeJson(repo: Repo): Promise<CodeJson> {
  if (!(await listHeadFiles(repo)).includes("code.json"))
    return { kind: "missing" };
  // TextDecoder drops a leading BOM, which JSON.parse would reject.
  const text = new TextDecoder("utf-8").decode(
    await readHeadFile(repo, "code.json"),
  );
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return {
      kind: "unparseable",
      message: describeParseError((error as SyntaxError).message, text),
    };
  }
  const result = CMSCodeJSONSchema.safeParse(data);
  if (result.success) return { kind: "valid", data: result.data };
  return {
    kind: "invalid",
    data,
    problems: result.error.issues.map(formatIssue),
  };
}

/** Every codejson check, for building results and for crash fallbacks. */
export const CODEJSON_CHECKS = {
  valid: {
    id: "codejson.valid",
    title: "code.json is valid",
    level: "blocking",
  },
  complete: {
    id: "codejson.complete",
    title: "code.json has every required field filled in",
    level: "warning",
  },
  tier: {
    id: "codejson.tier",
    title: "code.json's tier matches the tier being reviewed",
    level: "blocking",
  },
  license: {
    id: "codejson.license",
    title: "code.json's license matches the LICENSE file",
    level: "blocking",
  },
  repositoryUrl: {
    id: "codejson.repository-url",
    title: "code.json's repositoryURL matches the repo",
    level: "blocking",
  },
  usageType: {
    id: "codejson.usage-type",
    title: "code.json's usage type isn't an exemption",
    level: "blocking",
  },
  languages: {
    id: "codejson.languages",
    title: "code.json's languages match the repo",
    level: "warning",
  },
  tags: {
    id: "codejson.tags",
    title: "code.json's tags include the repo's GitHub topics",
    level: "warning",
  },
} as const satisfies Record<string, Pick<CheckInput, "id" | "title" | "level">>;

export type CodeJsonCheckMeta =
  (typeof CODEJSON_CHECKS)[keyof typeof CODEJSON_CHECKS];

/** The fields every codejson check shares. */
export function baseCheck(
  meta: CodeJsonCheckMeta,
): Pick<
  CheckInput,
  "id" | "section" | "title" | "level" | "legacy" | "override"
> {
  return { ...meta, section: "metadata", legacy: null, override: null };
}

/** The couldnt_check result for a check that compares code.json with the repo. */
export function notComparable(
  meta: CodeJsonCheckMeta,
  codeJson: Exclude<CodeJson, { kind: "valid" }>,
): CheckInput {
  const why = {
    missing: "code.json is missing",
    unparseable: "code.json isn't valid JSON",
    invalid: "code.json doesn't match the CMS code.json schema yet",
  }[codeJson.kind];
  return {
    ...baseCheck(meta),
    status: "couldnt_check",
    message: `${why}, so outbounder couldn't compare it with the repo. Fix \`codejson.valid\` first.`,
    fix: null,
  };
}

function validCheck(codeJson: CodeJson): CheckInput {
  const base = baseCheck(CODEJSON_CHECKS.valid);
  const failed = (message: string, fix: Fix): CheckInput => ({
    ...base,
    status: "fail",
    message,
    fix,
  });
  switch (codeJson.kind) {
    case "missing":
      return failed("code.json is missing.", {
        summary: "Create code.json.",
        steps: GENERATOR_STEPS,
        file: "code.json",
        snippet: null,
      });
    case "unparseable":
      return failed(`code.json can't be read: ${codeJson.message}.`, {
        summary: "Fix the JSON syntax in code.json.",
        steps: [
          `Fix code.json so it's valid JSON: ${codeJson.message}.`,
          ...GENERATOR_STEPS.slice(1),
        ],
        file: "code.json",
        snippet: null,
      });
    case "invalid":
      return failed(
        `code.json doesn't match the CMS code.json schema. It has ${codeJson.problems.length === 1 ? "1 problem" : `${codeJson.problems.length} problems`}.`,
        {
          summary: "Fix the fields the CMS code.json schema rejects.",
          steps: codeJson.problems.map((p) => `Fix ${p}`),
          file: "code.json",
          snippet: null,
        },
      );
    case "valid":
      return { ...base, status: "pass", message: null, fix: null };
  }
}

type FieldSchema = z.core.$ZodType;

/**
 * Required fields (per the CMS schema) whose value is still blank: "", [] or,
 * for number fields, 0. Required fields of nested objects are included as
 * `parent.child`.
 */
export function blankRequiredFields(
  data: Record<string, unknown>,
  shape: Record<string, FieldSchema> = CMSCodeJSONSchema.shape,
  prefix = "",
): string[] {
  const blanks: string[] = [];
  for (const [key, field] of Object.entries(shape)) {
    const { def } = field._zod;
    if (def.type === "optional") continue;
    const value = data[key];
    const name = `${prefix}${key}`;
    if (def.type === "object" && typeof value === "object" && value !== null) {
      const nested = (field as z.core.$ZodObject)._zod.def.shape;
      blanks.push(
        ...blankRequiredFields(
          value as Record<string, unknown>,
          nested,
          `${name}.`,
        ),
      );
      continue;
    }
    const blank =
      (typeof value === "string" && value.trim() === "") ||
      (Array.isArray(value) && value.length === 0) ||
      (value === 0 && def.type === "number");
    if (blank) blanks.push(name);
  }
  return blanks;
}

function completeCheck(codeJson: CodeJson): CheckInput {
  const base = baseCheck(CODEJSON_CHECKS.complete);
  const data =
    codeJson.kind === "valid" || codeJson.kind === "invalid"
      ? codeJson.data
      : null;
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return {
      ...base,
      status: "couldnt_check",
      message:
        "code.json couldn't be read as a JSON object, so its fields couldn't be checked.",
      fix: null,
    };
  }
  const blanks = blankRequiredFields(data as Record<string, unknown>);
  if (blanks.length === 0)
    return { ...base, status: "pass", message: null, fix: null };
  const list = blanks.map((b) => `\`${b}\``).join(", ");
  return {
    ...base,
    status: "fail",
    message: `These required code.json fields are still blank: ${list}.`,
    fix: {
      summary: "Fill in the blank required fields in code.json.",
      steps: [
        `In code.json, fill in ${list} with details about this project.`,
        "If a field truly doesn't apply, a person can override this warning with a reason.",
      ],
      file: "code.json",
      snippet: null,
    },
  };
}

/** The `codejson.valid` and `codejson.complete` checks. */
export function validityChecks(codeJson: CodeJson): CheckInput[] {
  return [validCheck(codeJson), completeCheck(codeJson)];
}
