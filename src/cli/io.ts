/** Where the CLI writes its text. Injectable so tests can capture output. */
export interface CliIo {
  out(text: string): void;
  err(text: string): void;
  /** Whether `out` may use color. */
  color: boolean;
}

export const processIo: CliIo = {
  out: (text) => {
    process.stdout.write(text);
  },
  err: (text) => {
    process.stderr.write(text);
  },
  // https://no-color.org: any non-empty NO_COLOR turns color off.
  color: process.stdout.isTTY === true && !process.env.NO_COLOR,
};
