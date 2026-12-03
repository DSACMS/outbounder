import { spawn } from "node:child_process";
import { StringDecoder } from "node:string_decoder";
import type { RunDir } from "../run/tempdir.ts";

/** Settings that a user's or repo's config must not change. */
const FIXED_SETTINGS = [
  "-c",
  "core.quotepath=off",
  "-c",
  "color.ui=never",
  "-c",
  "core.autocrlf=false",
  // With no global config there's no identity, so anything that writes a
  // reflog makes git guess one from the machine's hostname. That DNS lookup
  // can block for seconds, and the hostname would land in the mirror.
  "-c",
  "user.name=outbounder",
  "-c",
  "user.email=outbounder@invalid",
];

export interface GitOptions {
  cwd?: string;
  /** Extra environment variables, set after isolation. */
  env?: Record<string, string>;
}

/** A failed git command. The message has git's stderr, never its stdout. */
export class GitError extends Error {
  /** null when git couldn't start or was stopped by a signal. */
  readonly exitCode: number | null;

  constructor(message: string, exitCode: number | null) {
    super(message);
    this.name = "GitError";
    this.exitCode = exitCode;
  }
}

/**
 * The environment git runs with: no system or global config, no prompts,
 * and messages in English (BUILD_PLAN §3.4).
 */
function isolatedEnv(
  runDir: RunDir,
  extra: Record<string, string> = {},
): NodeJS.ProcessEnv {
  // Inherited GIT_* variables (GIT_DIR from a hook, GIT_CONFIG_PARAMETERS,
  // GIT_TRACE_CURL, …) could point git at another repo, inject config, or
  // print an auth header, so none of them get through.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  );
  // git falls back to SSH_ASKPASS to ask for HTTPS credentials, which can
  // pop up a dialog even with prompts turned off.
  delete env.SSH_ASKPASS;
  return {
    ...env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: runDir.gitConfig,
    GIT_TERMINAL_PROMPT: "0",
    LC_ALL: "C",
    ...extra,
  };
}

function spawnGit(
  runDir: RunDir,
  args: readonly string[],
  options: GitOptions,
  onStdout: (chunk: Buffer) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", [...FIXED_SETTINGS, ...args], {
      cwd: options.cwd,
      env: isolatedEnv(runDir, options.env),
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stderr: Buffer[] = [];
    child.stdout.on("data", onStdout);
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") return reject(error);
      reject(
        new GitError(
          "git isn't installed, or it isn't on your PATH. Install git and try again.",
          null,
        ),
      );
    });
    child.on("close", (code, signal) => {
      if (code === 0) return resolve();
      const how =
        code === null ? `was stopped by ${signal}` : `failed (exit ${code})`;
      const detail = Buffer.concat(stderr).toString("utf8").trim();
      reject(new GitError(`git ${args[0]} ${how}: ${detail}`, code));
    });
  });
}

export interface Git {
  /** Runs git and returns stdout as text, without trailing whitespace. */
  run(args: readonly string[], options?: GitOptions): Promise<string>;
  /** Runs git and returns stdout as bytes. */
  runBuffer(args: readonly string[], options?: GitOptions): Promise<Buffer>;
  /** Runs git and calls `onRecord` for each record of stdout as it arrives. */
  records(
    args: readonly string[],
    separator: string,
    onRecord: (record: string) => void,
    options?: GitOptions,
  ): Promise<void>;
}

/** The only way to run git (BUILD_PLAN §3.4). */
export function createGit(runDir: RunDir): Git {
  const runBuffer = async (
    args: readonly string[],
    options: GitOptions = {},
  ): Promise<Buffer> => {
    const chunks: Buffer[] = [];
    await spawnGit(runDir, args, options, (chunk) => chunks.push(chunk));
    return Buffer.concat(chunks);
  };

  return {
    runBuffer,
    run: async (args, options) =>
      (await runBuffer(args, options)).toString("utf8").trimEnd(),
    records: async (args, separator, onRecord, options = {}) => {
      // The decoder keeps multi-byte characters intact across chunks.
      const decoder = new StringDecoder("utf8");
      let pending = "";
      const emit = (text: string): void => {
        const parts = (pending + text).split(separator);
        pending = parts.pop() ?? "";
        parts.forEach(onRecord);
      };
      await spawnGit(runDir, args, options, (chunk) =>
        emit(decoder.write(chunk)),
      );
      emit(decoder.end());
      if (pending !== "") onRecord(pending);
    },
  };
}

/**
 * Returns null when git exits 1, which commands like `config --get` and
 * `symbolic-ref -q` use to mean "not set" rather than an error.
 */
export async function exit1AsNull(
  pending: Promise<string>,
): Promise<string | null> {
  try {
    return await pending;
  } catch (error) {
    if (error instanceof GitError && error.exitCode === 1) return null;
    throw error;
  }
}
