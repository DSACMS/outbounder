import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vitest";
import { readVersion } from "../src/cli/main.ts";
import type { Report } from "../src/core/types.ts";
import { createFixtureRepo } from "./helpers/fixture-repo.ts";
import { goodFixtureFiles } from "./helpers/good-fixture.ts";

// Packs the package the way `npm publish` would, installs the tarball into a
// temp folder and runs the installed command. It downloads the dependencies,
// so it only runs with OUTBOUNDER_PACK_TEST=1.

const run = promisify(execFile);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SHIPPED = /^(dist|rules|schema)\/|^(package\.json|README\.md|LICENSE)$/;

describe.skipIf(process.env.OUTBOUNDER_PACK_TEST !== "1")(
  "the npm package",
  () => {
    const cleanups: (() => Promise<void>)[] = [];
    afterAll(async () => {
      for (const cleanup of cleanups) await cleanup();
    });

    it("installs from its tarball, and the installed command checks a repo", async () => {
      const temp = await mkdtemp(join(tmpdir(), "outbounder-pack-"));
      cleanups.push(() => rm(temp, { recursive: true, force: true }));

      await run("npm", ["run", "build"], { cwd: ROOT });
      const { stdout } = await run(
        "npm",
        ["pack", "--json", "--pack-destination", temp],
        { cwd: ROOT },
      );
      const [packed] = JSON.parse(stdout) as {
        filename: string;
        files: { path: string }[];
      }[];
      if (packed === undefined) throw new Error("npm pack listed no package.");
      expect(
        packed.files.map((f) => f.path).filter((p) => !SHIPPED.test(p)),
      ).toEqual([]);

      const prefix = join(temp, "install");
      await run(
        "npm",
        [
          "install",
          "--prefix",
          prefix,
          "--no-audit",
          "--no-fund",
          join(temp, packed.filename),
        ],
        { cwd: temp },
      );
      const bin = join(prefix, "node_modules", ".bin", "outbounder");
      expect((await run(bin, ["--version"])).stdout.trim()).toBe(readVersion());

      // No GitHub origin, so the check doesn't call the GitHub API. That makes
      // the repo URL and topics Couldn't check, so the result is Blocked.
      const repo = await createFixtureRepo({
        commits: [
          {
            id: "a",
            message: "Add the project files",
            files: goodFixtureFiles(),
          },
        ],
        branches: { main: "a" },
        checkout: { branch: "main" },
      });
      cleanups.push(repo.cleanup);
      const out = join(temp, "review");
      const exitCode = await run(bin, [
        "check",
        repo.path,
        "--tier",
        "1",
        "--out",
        out,
      ]).then(
        () => 0,
        (error: { code?: number }) => error.code,
      );
      expect(exitCode).toBe(1);
      const report = JSON.parse(
        await readFile(join(out, "report.json"), "utf8"),
      ) as Report;
      expect(report.tool.version).toBe(readVersion());
      expect(report.checks.find((c) => c.id === "codejson.valid")?.status).toBe(
        "pass",
      );
    }, 300_000);
  },
);
