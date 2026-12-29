import { spawn } from "node:child_process";
import { StringDecoder } from "node:string_decoder";
import type { RunDir } from "../run/tempdir.ts";

/** Settings that a user's or repo's config must not change. */
const FIXED_SETTINGS: readonly [string, string][] = [
  ["core.quotepath", "off"],
  ["color.ui", "never"],
  ["core.autocrlf", "false"],
  // With no global config there's no identity, so anything that writes a
  // reflog makes git guess one from the machine's hostname. That DNS lookup
  // can block for seconds, and the hostname would land in the mirror.
  ["user.name", "outbounder"],
  ["user.email", "outbounder@invalid"],
];

export interface GitOptions {
  cwd?: string;
  /** Extra environment variables, set after isolation. */
  env?: Record<string, string>;
  /** Text to send to stdin. */
  input?: string;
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

/** A failed gitleaks run. The message has its stderr, never its stdout or report. */
export class GitleaksError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GitleaksError";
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

/** What an stdout handler returns to stop the command early, once it has all it needs. */
const STOP = "stop";

function spawnIsolated(
  command: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  options: GitOptions,
  onStdout: (chunk: Buffer) => void | typeof STOP,
  /** `how` is null when the command isn't installed. */
  fail: (how: string | null, exitCode: number | null) => Error,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env,
      stdio: "pipe",
    });
    // With no input, stdin closes at once, just as if it were ignored.
    child.stdin.end(options.input);
    const stderr: Buffer[] = [];
    let stopped = false;
    child.stdout.on("data", (chunk: Buffer) => {
      if (stopped) return;
      try {
        if (onStdout(chunk) !== STOP) return;
      } catch (error) {
        // A streaming consumer can fail (for example, a full temp volume).
        // Reject the scan instead of throwing from the event handler.
        reject(error);
      }
      stopped = true;
      child.stdout.destroy();
      child.kill();
    });
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") return reject(error);
      reject(fail(null, null));
    });
    child.on("close", (code, signal) => {
      if (code === 0 || stopped) return resolve();
      const how =
        code === null ? `was stopped by ${signal}` : `failed (exit ${code})`;
      const detail = Buffer.concat(stderr).toString("utf8").trim();
      reject(fail(`${how}: ${detail}`, code));
    });
  });
}

function spawnGit(
  runDir: RunDir,
  args: readonly string[],
  options: GitOptions,
  onStdout: (chunk: Buffer) => void | typeof STOP,
): Promise<void> {
  return spawnIsolated(
    "git",
    [
      ...FIXED_SETTINGS.flatMap(([key, value]) => ["-c", `${key}=${value}`]),
      ...args,
    ],
    isolatedEnv(runDir, options.env),
    options,
    onStdout,
    (how, exitCode) =>
      new GitError(
        how === null
          ? "git isn't installed, or it isn't on your PATH. Install git and try again."
          : `git ${args[0]} ${how}`,
        exitCode,
      ),
  );
}

/**
 * Runs gitleaks with the same isolated git config as git itself. gitleaks
 * runs git on its own, so the fixed settings go in through the environment.
 * Returns stdout as text.
 */
export async function runGitleaks(
  runDir: RunDir,
  binary: string,
  args: readonly string[],
  options: GitOptions = {},
): Promise<string> {
  const config: Record<string, string> = {
    GIT_CONFIG_COUNT: String(FIXED_SETTINGS.length),
  };
  FIXED_SETTINGS.forEach(([key, value], i) => {
    config[`GIT_CONFIG_KEY_${i}`] = key;
    config[`GIT_CONFIG_VALUE_${i}`] = value;
  });
  const env = isolatedEnv(runDir, { ...config, ...options.env });
  // A config from the environment would replace the one outbounder writes.
  delete env.GITLEAKS_CONFIG;
  delete env.GITLEAKS_CONFIG_TOML;
  const chunks: Buffer[] = [];
  await spawnIsolated(
    binary,
    args,
    env,
    options,
    (chunk) => {
      chunks.push(chunk);
    },
    (how) =>
      new GitleaksError(
        how === null
          ? "gitleaks isn't installed, or it isn't on your PATH."
          : `gitleaks ${how}`,
      ),
  );
  return Buffer.concat(chunks).toString("utf8");
}

export interface Git {
  /** Runs git and returns stdout as text, without trailing whitespace. */
  run(args: readonly string[], options?: GitOptions): Promise<string>;
  /** Runs git and returns stdout as bytes. */
  runBuffer(args: readonly string[], options?: GitOptions): Promise<Buffer>;
  /**
   * Runs git and returns at most the first `limit` bytes of stdout, stopping
   * git as soon as it has them, so a huge file is never read whole.
   */
  head(
    args: readonly string[],
    limit: number,
    options?: GitOptions,
  ): Promise<Buffer>;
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
    await spawnGit(runDir, args, options, (chunk) => {
      chunks.push(chunk);
    });
    return Buffer.concat(chunks);
  };

  return {
    runBuffer,
    head: async (args, limit, options = {}) => {
      const chunks: Buffer[] = [];
      let length = 0;
      await spawnGit(runDir, args, options, (chunk) => {
        chunks.push(chunk);
        length += chunk.length;
        return length >= limit ? STOP : undefined;
      });
      return Buffer.concat(chunks).subarray(0, limit);
    },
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
