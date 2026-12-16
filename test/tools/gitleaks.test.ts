import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { withRunDir } from "../../src/run/tempdir.ts";
import { findGitleaks } from "../../src/tools/gitleaks.ts";

describe("findGitleaks", () => {
  it.skipIf(process.platform === "win32")(
    "uses OUTBOUNDER_GITLEAKS, and says so when it can't run",
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "outbounder-find-test-"));
      try {
        const binary = join(dir, "gitleaks");
        await writeFile(binary, "#!/bin/sh\necho 8.30.1\n");
        await chmod(binary, 0o755);
        await withRunDir(async (runDir) => {
          expect(
            await findGitleaks(runDir, { OUTBOUNDER_GITLEAKS: binary }),
          ).toEqual({
            found: true,
            tool: { binary, version: "8.30.1", pinned: true },
          });
          expect(
            await findGitleaks(runDir, {
              OUTBOUNDER_GITLEAKS: "/nonexistent/gitleaks",
            }),
          ).toEqual({
            found: false,
            reason:
              "The gitleaks program that OUTBOUNDER_GITLEAKS points to couldn't run.",
          });
        });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
});
