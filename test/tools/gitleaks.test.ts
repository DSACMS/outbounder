import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { withRunDir } from "../../src/run/tempdir.ts";
import {
  findGitleaks,
  installedGitleaksPath,
} from "../../src/tools/gitleaks.ts";

const TAIL = ["outbounder", "bin", "gitleaks-8.30.1"];

describe("installedGitleaksPath", () => {
  it.each<[string, NodeJS.ProcessEnv, NodeJS.Platform, string]>([
    [
      "XDG_CACHE_HOME",
      { XDG_CACHE_HOME: "/xdg" },
      "linux",
      join("/xdg", ...TAIL, "gitleaks"),
    ],
    ["~/.cache", {}, "darwin", join(homedir(), ".cache", ...TAIL, "gitleaks")],
    [
      "~/.cache, ignoring a relative XDG_CACHE_HOME",
      { XDG_CACHE_HOME: "rel" },
      "linux",
      join(homedir(), ".cache", ...TAIL, "gitleaks"),
    ],
    [
      "LOCALAPPDATA",
      { LOCALAPPDATA: "/local", XDG_CACHE_HOME: "/xdg" },
      "win32",
      join("/local", ...TAIL, "gitleaks.exe"),
    ],
  ])("uses %s", (_, env, platform, expected) => {
    expect(installedGitleaksPath(env, platform)).toBe(expected);
  });
});

describe("findGitleaks", () => {
  it.skipIf(process.platform === "win32")(
    "prefers the installed copy to PATH, and OUTBOUNDER_GITLEAKS to both",
    async () => {
      const cache = await mkdtemp(join(tmpdir(), "outbounder-find-test-"));
      try {
        const env = { XDG_CACHE_HOME: cache };
        const installed = installedGitleaksPath(env);
        await mkdir(dirname(installed), { recursive: true });
        await writeFile(installed, "#!/bin/sh\necho 8.30.1\n");
        await chmod(installed, 0o755);
        await withRunDir(async (runDir) => {
          expect(await findGitleaks(runDir, env)).toEqual({
            found: true,
            tool: { binary: installed, version: "8.30.1", pinned: true },
          });
          const lookup = await findGitleaks(runDir, {
            ...env,
            OUTBOUNDER_GITLEAKS: "/nonexistent/gitleaks",
          });
          expect(lookup.found).toBe(false);
        });
      } finally {
        await rm(cache, { recursive: true, force: true });
      }
    },
  );
});
