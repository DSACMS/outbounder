/** Where the CLI writes its text. Injectable so tests can capture output. */
export interface CliIo {
  out(text: string): void;
  err(text: string): void;
}

export const processIo: CliIo = {
  out: (text) => {
    process.stdout.write(text);
  },
  err: (text) => {
    process.stderr.write(text);
  },
};

/** Couldn't run: bad arguments, an unsupported tier, and so on (§5.8). */
export const EXIT_COULDNT_RUN = 2;
