#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { Command, CommanderError } from "commander";
import type { CheckDeps } from "./commands/check.ts";
import { registerCheckCommand } from "./commands/check.ts";
import { registerDecideCommand } from "./commands/decide.ts";
import type { DoctorDeps } from "./commands/doctor.ts";
import { registerDoctorCommand } from "./commands/doctor.ts";
import type { CliIo } from "./io.ts";
import { processIo } from "./io.ts";
import { EXIT_CODES } from "../core/summary.ts";

/**
 * Reads the version from package.json. The relative path is the same from
 * src/cli/ and dist/cli/, and in an installed package.
 */
export function readVersion(): string {
  const url = new URL("../../package.json", import.meta.url);
  const pkg = JSON.parse(readFileSync(url, "utf8")) as { version: string };
  return pkg.version;
}

/** Runs the CLI with the given arguments and returns the exit code. */
export async function main(
  args: readonly string[],
  io: CliIo = processIo,
  deps: CheckDeps & DoctorDeps = {},
): Promise<number> {
  const version = readVersion();
  let exitCode = 0;
  const setExitCode = (code: number): void => {
    exitCode = code;
  };

  // exitOverride and configureOutput must come before any .command() call,
  // so subcommands inherit them.
  const program = new Command()
    .name("outbounder")
    .description(
      "Check a repository against the CMS OSPO outbound checklist and get the checklist back with results filled in.",
    )
    .version(version, "-V, --version", "Show the version number.")
    .helpOption("-h, --help", "Show help.")
    .exitOverride()
    .configureOutput({
      writeOut: (text) => io.out(text),
      writeErr: (text) => io.err(text),
    });

  registerCheckCommand(program, io, setExitCode, version, deps);
  registerDecideCommand(program, io, setExitCode);
  registerDoctorCommand(program, io, setExitCode, deps);

  try {
    await program.parseAsync([...args], { from: "user" });
  } catch (error) {
    if (error instanceof CommanderError) {
      // --version and --help exit 0. Every other parse error is bad arguments.
      return error.exitCode === 0 ? 0 : EXIT_CODES.couldntRun;
    }
    throw error;
  }
  return exitCode;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
