import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { main } from "../../src/cli/main.ts";

const execFileAsync = promisify(execFile);

const packageVersion = (
  JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  ) as { version: string }
).version;

async function run(
  ...args: string[]
): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const code = await main(args, {
    out: (text) => {
      out += text;
    },
    err: (text) => {
      err += text;
    },
    progress: () => {},
    color: false,
  });
  return { code, out, err };
}

describe("outbounder CLI", () => {
  it("prints the package.json version for --version", async () => {
    const result = await run("--version");
    expect(result).toEqual({ code: 0, out: `${packageVersion}\n`, err: "" });
  });

  it("exits 2 and asks for --tier when it's missing", async () => {
    const result = await run("check", ".");
    expect(result.code).toBe(2);
    expect(result.err).toBe("Add --tier. This version supports Tiers 1–4.\n");
  });

  it.each(["0", "5"])("exits 2 for tier %s", async (tier) => {
    const result = await run("check", ".", "--tier", tier);
    expect(result.code).toBe(2);
    expect(result.err).toBe(
      `There's no outbound checklist for Tier ${tier}. This version supports Tiers 1–4.\n`,
    );
  });

  it.each([
    ["ORG/REPO", "DSACMS/example", true],
    ["a GitHub URL", "https://github.com/DSACMS/example", true],
    ["a missing path", "not/a/target", false],
  ])(
    "exits 2 for %s (%s), with clone commands: %s",
    async (_name, target, clone) => {
      const result = await run("check", target, "--tier", "1");
      expect(result.code).toBe(2);
      expect(result.err).toContain("isn't a folder on this computer.");
      expect(result.err.includes("git clone https://github.com/")).toBe(clone);
    },
  );

  it("exits 2 when check has no target", async () => {
    const result = await run("check", "--tier", "1");
    expect(result.code).toBe(2);
    expect(result.err).toContain("missing required argument 'target'");
  });

  it("exits 2 for an unknown command", async () => {
    const result = await run("nope");
    expect(result.code).toBe(2);
  });

  it("exits 0 for --help", async () => {
    const result = await run("--help");
    expect(result.code).toBe(0);
    expect(result.out).toContain("Usage: outbounder");
  });

  it("runs as a script with Node and no build step", async () => {
    const entry = fileURLToPath(
      new URL("../../src/cli/main.ts", import.meta.url),
    );
    const { stdout } = await execFileAsync(process.execPath, [
      entry,
      "--version",
    ]);
    expect(stdout).toBe(`${packageVersion}\n`);
  });
});
