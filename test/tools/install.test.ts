import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withRunDir } from "../../src/run/tempdir.ts";
import { findGitleaks } from "../../src/tools/gitleaks.ts";
import {
  gitleaksAsset,
  InstallError,
  installGitleaks,
} from "../../src/tools/install.ts";

describe("gitleaksAsset", () => {
  it.each<[NodeJS.Platform, string, string | null]>([
    ["darwin", "arm64", "gitleaks_8.30.1_darwin_arm64.tar.gz"],
    ["darwin", "x64", "gitleaks_8.30.1_darwin_x64.tar.gz"],
    ["linux", "arm64", "gitleaks_8.30.1_linux_arm64.tar.gz"],
    ["linux", "x64", "gitleaks_8.30.1_linux_x64.tar.gz"],
    ["win32", "x64", "gitleaks_8.30.1_windows_x64.zip"],
    ["win32", "arm64", "gitleaks_8.30.1_windows_arm64.zip"],
    ["linux", "ia32", null],
    ["freebsd", "x64", null],
  ])("maps %s %s to %s", (platform, arch, name) => {
    const asset = gitleaksAsset(platform, arch);
    expect(asset?.name ?? null).toBe(name);
    if (asset) expect(asset.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("installGitleaks", () => {
  let cache: string;
  beforeEach(async () => {
    cache = await mkdtemp(join(tmpdir(), "outbounder-install-test-"));
  });
  afterEach(() => rm(cache, { recursive: true, force: true }));

  const install = (response: Response) =>
    installGitleaks({
      env: { XDG_CACHE_HOME: cache },
      platform: "linux",
      arch: "x64",
      fetchImpl: () => Promise.resolve(response),
    });

  it.each([
    [
      new Response("not the real gitleaks"),
      "didn't match its published checksum",
    ],
    [new Response("", { status: 404 }), "HTTP 404"],
  ])("aborts without installing anything (%#)", async (response, message) => {
    const result = install(response);
    await expect(result).rejects.toThrow(InstallError);
    await expect(result).rejects.toThrow(message);
    expect(existsSync(join(cache, "outbounder"))).toBe(false);
  });

  it("refuses a platform gitleaks doesn't publish", async () => {
    await expect(
      installGitleaks({ platform: "freebsd", arch: "x64" }),
    ).rejects.toThrow("isn't published for this computer");
  });

  it.skipIf(process.env.OUTBOUNDER_NETWORK_TESTS !== "1")(
    "installs the real release where findGitleaks looks (network)",
    async () => {
      const env = { XDG_CACHE_HOME: cache };
      const path = await installGitleaks({ env });
      const lookup = await withRunDir((runDir) => findGitleaks(runDir, env));
      expect(lookup).toEqual({
        found: true,
        tool: { binary: path, version: "8.30.1", pinned: true },
      });
    },
    120_000,
  );
});
