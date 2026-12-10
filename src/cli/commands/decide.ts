import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Command } from "commander";
import { Option } from "commander";
import type { CliIo } from "../io.ts";
import { EXIT_CODES } from "../../core/summary.ts";
import type { DecisionEntry } from "../../core/types.ts";
import { DecisionsError, loadDecisions } from "../../decisions/load.ts";
import {
  decisionsFileSchema,
  fileDecisions,
  SECTIONS,
} from "../../decisions/schema.ts";
import { describeEntry, upsertDecision } from "../../decisions/write.ts";

interface SharedOptions {
  reason: string;
  by: string;
  suggest: boolean;
  decisions: string;
}

/** How messages name each field, after the option or argument it came from. */
const FIELD_NAMES: Record<string, string> = {
  finding: "The fingerprint",
  rule: "--rule",
  path: "--path",
  host: "The host",
  check: "The check ID",
  reason: "--reason",
  by: "--by",
};

function withSharedOptions(command: Command): Command {
  return command
    .requiredOption(
      "--reason <text>",
      "why, in a sentence a reviewer can follow",
    )
    .requiredOption("--by <name>", "the name of the person making the decision")
    .option(
      "--suggest",
      "save it unconfirmed, for a person to confirm; for agents",
      false,
    )
    .option(
      "--decisions <file>",
      "the decisions file to change",
      "./outbounder-review/decisions.yaml",
    );
}

export function registerDecideCommand(
  program: Command,
  io: CliIo,
  setExitCode: (code: number) => void,
): void {
  const fail = (message: string, code: number): void => {
    io.err(`${message}\n`);
    setExitCode(code);
  };

  /** Validates the entry like the file loader would, then saves it. */
  async function save(
    fields: Record<string, string | undefined>,
    kind: DecisionEntry["kind"],
    options: SharedOptions,
  ): Promise<void> {
    const parsed = decisionsFileSchema.safeParse({
      version: 1,
      [SECTIONS[kind]]: [
        {
          ...fields,
          reason: options.reason,
          by: options.by,
          confirmed: !options.suggest,
        },
      ],
    });
    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      const field = String(issue?.path.at(-1));
      fail(
        `${FIELD_NAMES[field] ?? "The decision"} ${issue?.message ?? "isn't valid"}.`,
        EXIT_CODES.couldntRun,
      );
      return;
    }
    const [decision] = fileDecisions(parsed.data);
    if (decision === undefined) {
      throw new Error("Internal error: the decision wasn't parsed.");
    }

    let text: string;
    try {
      text = upsertDecision(
        await loadDecisions(options.decisions, false),
        decision,
      );
    } catch (error) {
      if (!(error instanceof DecisionsError)) throw error;
      fail(error.message, EXIT_CODES.invalidDecisions);
      return;
    }
    try {
      await mkdir(dirname(options.decisions), { recursive: true });
      await writeFile(options.decisions, text);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === undefined) throw error;
      fail(
        `Couldn't write ${options.decisions} (${code}). Check that it can be written to, or pick another file with --decisions.`,
        EXIT_CODES.couldntRun,
      );
      return;
    }
    const what = describeEntry(decision.entry);
    io.out(
      decision.confirmed
        ? `Saved to ${options.decisions}: ${what}. outbounder applies it the next time it runs.\n`
        : `Saved a suggestion to ${options.decisions}: ${what}. It isn't applied until a person confirms it, by running the same command without --suggest or setting confirmed: true in the file.\n`,
    );
  }

  const decide = program
    .command("decide")
    .description(
      "Record a person's decision: a false positive, a host, or an override.",
    );

  withSharedOptions(
    decide
      .command("false-positive")
      .description(
        "Dismiss a finding that isn't a real problem, by its fingerprint or by rule and path.",
      )
      .argument("[fingerprint]", "the finding's fingerprint, from report.json")
      .option("--rule <id>", "dismiss every finding from this rule…")
      .option("--path <glob>", "…in files matching this glob"),
  ).action(
    async (
      fingerprint: string | undefined,
      options: SharedOptions & { rule?: string; path?: string },
    ) => {
      const byRule = options.rule !== undefined || options.path !== undefined;
      if ((fingerprint !== undefined) === byRule) {
        fail(
          "Give a finding's fingerprint, or both --rule and --path, but not both.",
          EXIT_CODES.couldntRun,
        );
        return;
      }
      if (
        byRule &&
        (options.rule === undefined || options.path === undefined)
      ) {
        fail(
          "--rule and --path go together. Give both.",
          EXIT_CODES.couldntRun,
        );
        return;
      }
      await save(
        { finding: fingerprint, rule: options.rule, path: options.path },
        "false_positive",
        options,
      );
    },
  );

  withSharedOptions(
    decide
      .command("host")
      .description("Mark a host found in the history as public or internal.")
      .argument("<host>", "the host name or IP address")
      .addOption(
        new Option("--public", "it's a public host").conflicts("internal"),
      )
      .addOption(new Option("--internal", "it's an internal host")),
  ).action(
    async (
      host: string,
      options: SharedOptions & { public?: true; internal?: true },
    ) => {
      if (options.public === undefined && options.internal === undefined) {
        fail("Add --public or --internal.", EXIT_CODES.couldntRun);
        return;
      }
      await save(
        { host, decision: options.public ? "public" : "internal" },
        "host",
        options,
      );
    },
  );

  withSharedOptions(
    decide
      .command("override")
      .description("Set a check's result to Pass or Fail, with a reason.")
      .argument("<check-id>", "the check's ID, like codejson.repository-url")
      .addOption(
        new Option("--status <status>", "the result to use")
          .choices(["pass", "fail"])
          .makeOptionMandatory(),
      ),
  ).action(
    async (check: string, options: SharedOptions & { status: string }) => {
      await save({ check, status: options.status }, "override", options);
    },
  );
}
