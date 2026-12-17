import { describe, expect, it } from "vitest";
import { terminalProgress } from "../../src/cli/io.ts";

function stream(isTTY: boolean, columns = 20) {
  const writes: string[] = [];
  return {
    writes,
    isTTY,
    columns,
    write: (text: string) => {
      writes.push(text);
    },
  };
}

const TEXT = "Scanning 1,234 commits for secrets and personal data…";

describe("terminalProgress", () => {
  it("writes nothing when the stream isn't a terminal", () => {
    const fake = stream(false);
    const progress = terminalProgress(fake);
    progress("Copying the repo…");
    progress(null);
    expect(fake.writes).toEqual([]);
  });

  it.each([
    [20, "Scanning 1,234 co"],
    // A terminal with no window size reports 0 columns.
    [0, TEXT],
  ])(
    "draws one line that fits %i columns, then erases it",
    (columns, shown) => {
      const fake = stream(true, columns);
      const progress = terminalProgress(fake);
      progress(TEXT);
      progress(null);
      progress(null);
      expect(fake.writes).toEqual([`\r\x1b[2K⠋ ${shown}`, "\r\x1b[2K"]);
    },
  );
});
