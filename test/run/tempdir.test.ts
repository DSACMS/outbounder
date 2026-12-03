import { spawn } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { describe, expect, it } from "vitest";
import { withRunDir } from "../../src/run/tempdir.ts";

describe("withRunDir", () => {
  it("makes a private outbounder- folder with an empty git config, then removes it", async () => {
    const path = await withRunDir(async (runDir) => {
      expect(basename(runDir.path)).toMatch(/^outbounder-/);
      expect(statSync(runDir.path).mode & 0o777).toBe(0o700);
      expect(readFileSync(runDir.gitConfig, "utf8")).toBe("");
      return runDir.path;
    });
    expect(existsSync(path)).toBe(false);
  });

  it("removes the folder when the run throws", async () => {
    let path = "";
    await expect(
      withRunDir(async (runDir) => {
        path = runDir.path;
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(existsSync(path)).toBe(false);
  });

  it.each([
    ["SIGINT", 130],
    ["SIGTERM", 143],
  ] as const)("removes the folder on %s", async (signal, exitCode) => {
    const module = new URL("../../src/run/tempdir.ts", import.meta.url).href;
    const script = `
      const { withRunDir } = await import(${JSON.stringify(module)});
      await withRunDir(async (runDir) => {
        console.log(runDir.path);
        await new Promise(() => setInterval(() => {}, 1000));
      });
    `;
    const child = spawn(
      process.execPath,
      ["--input-type=module", "-e", script],
      {
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    const exited = once(child, "exit");
    const [path] = (await once(
      createInterface({ input: child.stdout }),
      "line",
    )) as [string];
    expect(existsSync(path)).toBe(true);

    child.kill(signal);
    const [code] = (await exited) as [number | null];
    expect(code).toBe(exitCode);
    expect(existsSync(path)).toBe(false);
  });
});
