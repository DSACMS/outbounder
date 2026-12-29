import { execFile } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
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
const METADATA = ["package.json", "README.md", "LICENSE"];

async function expectedFiles(): Promise<string[]> {
  const sources = await readdir(join(ROOT, "src"), { recursive: true });
  const source = JSON.parse(
    await readFile(join(ROOT, "rules/SOURCE.json"), "utf8"),
  ) as {
    files: Record<string, string>;
  };
  return [
    ...METADATA,
    ...sources
      .filter((p) => p.endsWith(".ts"))
      .map((p) => `dist/${p.slice(0, -3)}.js`),
    ...Object.keys(source.files).map((p) => `rules/${p}`),
    "rules/SOURCE.json",
    "rules/cloud-internal-hosts.txt",
    "rules/internal-host-words.txt",
    "rules/public-hosts.txt",
    "rules/sensitive-files.json",
  ].sort();
}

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

      // No compiled CLI and one orphan from a prior build. Packing alone
      // must build the current source and discard the orphan.
      const project = join(temp, "project");
      await mkdir(join(project, "dist"), { recursive: true });
      await writeFile(join(project, "dist/obsolete.js"), "// removed command");
      for (const name of [...METADATA, "tsconfig.json", "src", "rules"]) {
        await cp(join(ROOT, name), join(project, name), { recursive: true });
      }
      await symlink(
        join(ROOT, "node_modules"),
        join(project, "node_modules"),
        "dir",
      );
      const { stdout } = await run(
        "npm",
        ["pack", "--json", "--pack-destination", temp],
        { cwd: project },
      );
      const [packed] = JSON.parse(stdout) as {
        filename: string;
        files: { path: string }[];
      }[];
      if (packed === undefined) throw new Error("npm pack listed no package.");
      expect(packed.files.map((f) => f.path).sort()).toEqual(
        await expectedFiles(),
      );

      const prefix = join(temp, "install");
      await run(
        "npm",
        [
          "install",
          "--prefix",
          prefix,
          "--no-audit",
          "--no-fund",
          "--ignore-scripts",
          join(temp, packed.filename),
        ],
        { cwd: temp },
      );
      const bin = join(prefix, "node_modules", ".bin", "outbounder");
      expect((await run(bin, ["--version"])).stdout.trim()).toBe(readVersion());

      // This local clone has neither an origin nor old pull request refs.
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
