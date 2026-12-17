/** Where the CLI writes its text. Injectable so tests can capture output. */
export interface CliIo {
  out(text: string): void;
  err(text: string): void;
  /**
   * Shows what the CLI is working on, or clears it with null. Status only:
   * it never carries results, so it can be dropped without losing anything.
   */
  progress(text: string | null): void;
  /** Whether `out` may use color. */
  color: boolean;
}

/** The parts of a terminal stream that a progress line needs. */
export interface ProgressStream {
  isTTY?: boolean;
  columns?: number;
  write(text: string): unknown;
}

const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
// Carriage return, then erase the whole line.
const CLEAR_LINE = "\r\x1b[2K";

/**
 * A spinner line that rewrites itself in place. Draws nothing unless the
 * stream is a terminal, so piped output and CI logs stay clean.
 */
export function terminalProgress(
  stream: ProgressStream,
): (text: string | null) => void {
  if (stream.isTTY !== true) return () => {};
  let timer: NodeJS.Timeout | undefined;
  let frame = 0;
  let line = "";
  const draw = (): void => {
    stream.write(`${CLEAR_LINE}${FRAMES[frame % FRAMES.length]} ${line}`);
    frame += 1;
  };
  return (text) => {
    if (text === null) {
      if (timer === undefined) return;
      clearInterval(timer);
      timer = undefined;
      stream.write(CLEAR_LINE);
      return;
    }
    // A line that wraps can't be erased with \r, so keep it to one row. A
    // terminal with no window size reports 0 columns: assume 80.
    const columns =
      stream.columns !== undefined && stream.columns > 0 ? stream.columns : 80;
    line = text.slice(0, Math.max(0, columns - 3));
    draw();
    // unref: a line someone forgot to clear must never keep the process alive.
    timer ??= setInterval(draw, 80).unref();
  };
}

const progress = terminalProgress(process.stderr);

export const processIo: CliIo = {
  // stdout and stderr usually share the terminal, so clear the progress line
  // before writing anything else.
  out: (text) => {
    progress(null);
    process.stdout.write(text);
  },
  err: (text) => {
    progress(null);
    process.stderr.write(text);
  },
  progress,
  // https://no-color.org: any non-empty NO_COLOR turns color off.
  color: process.stdout.isTTY === true && !process.env.NO_COLOR,
};
