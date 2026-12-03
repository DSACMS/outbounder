import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { main } from "../../src/cli/main.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";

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
    expect(result.err).toBe("Add --tier. This version supports Tier 1.\n");
  });

  it("exits 2 for a tier that isn't supported", async () => {
    const result = await run("check", ".", "--tier", "2");
    expect(result.code).toBe(2);
    expect(result.err).toBe(
      "Tier 2 isn't supported yet. This version supports Tier 1.\n",
    );
  });

  it("acquires a local repo and prints its facts for --tier 1", async () => {
    const repo = await createFixtureRepo({
      commits: [{ id: "a", message: "a", files: { "a.txt": "a\n" } }],
      branches: { main: "a" },
      checkout: { branch: "main" },
    });
    try {
      const result = await run("check", repo.path, "--tier", "1");
      expect(result).toEqual({
        code: 0,
        out: `Local repo with no GitHub origin at ${repo.shas.a?.slice(0, 12)} (main): commits 1, branches 1, tags 0, old pull requests 0\n`,
        err: "",
      });
    } finally {
      await repo.cleanup();
    }
  });

  it("exits 2 for a target it can't use", async () => {
    const result = await run("check", "not/a/target", "--tier", "1");
    expect(result.code).toBe(2);
    expect(result.err).toContain(
      "isn't a folder on this computer or a GitHub repo",
    );
  });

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
