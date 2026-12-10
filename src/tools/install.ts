import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, copyFile, mkdir, rename, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { withRunDir } from "../run/tempdir.ts";
import { installedGitleaksPath, PINNED_GITLEAKS_VERSION } from "./gitleaks.ts";

/** The published sha256 of each release asset, from gitleaks_8.30.1_checksums.txt. */
const ASSET_SHA256 = new Map([
  [
    "gitleaks_8.30.1_darwin_arm64.tar.gz",
    "b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5",
  ],
  [
    "gitleaks_8.30.1_darwin_x64.tar.gz",
    "dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709",
  ],
  [
    "gitleaks_8.30.1_linux_arm64.tar.gz",
    "e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080",
  ],
  [
    "gitleaks_8.30.1_linux_x64.tar.gz",
    "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb",
  ],
  [
    "gitleaks_8.30.1_windows_x64.zip",
    "d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e",
  ],
  [
    "gitleaks_8.30.1_windows_arm64.zip",
    "b95f5e4f5c425cedca7ee203d9afd29597e692c4924a12ed42f970537c72cc0f",
  ],
]);

const RELEASE_URL = `https://github.com/gitleaks/gitleaks/releases/download/v${PINNED_GITLEAKS_VERSION}`;
const DOWNLOAD_TIMEOUT_MS = 120_000;

const execFileAsync = promisify(execFile);

/** A failed install, with a message for the person running outbounder. */
export class InstallError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InstallError";
  }
}

/** The pinned release asset for a platform, or null when gitleaks doesn't publish one. */
export function gitleaksAsset(
  platform: NodeJS.Platform,
  arch: string,
): { name: string; sha256: string } | null {
  const os = platform === "win32" ? "windows" : platform;
  const extension = platform === "win32" ? "zip" : "tar.gz";
  const name = `gitleaks_${PINNED_GITLEAKS_VERSION}_${os}_${arch}.${extension}`;
  const sha256 = ASSET_SHA256.get(name);
  return sha256 === undefined ? null : { name, sha256 };
}

async function download(url: string, fetchImpl: typeof fetch): Promise<Buffer> {
  const unreachable = (): never => {
    throw new InstallError(
      "outbounder couldn't download gitleaks from GitHub. Check the network connection and try again.",
    );
  };
  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  }).catch(unreachable);
  if (!response.ok) {
    throw new InstallError(
      `GitHub answered the gitleaks download with HTTP ${response.status}. Try again later.`,
    );
  }
  return Buffer.from(await response.arrayBuffer().catch(unreachable));
}

/** Unpacks one file with the system tar, which also reads .zip on Windows. */
async function extract(
  archive: string,
  into: string,
  file: string,
): Promise<void> {
  try {
    await execFileAsync("tar", ["-xf", archive, "-C", into, file]);
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim();
    throw new InstallError(
      stderr
        ? `outbounder couldn't unpack the gitleaks download with tar: ${stderr}`
        : "outbounder couldn't unpack the gitleaks download. Check that tar is installed.",
    );
  }
}

export interface InstallOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  arch?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Downloads the pinned gitleaks, checks its sha256, and installs it where
 * `findGitleaks` looks. Returns the installed path. Never touches PATH.
 */
export async function installGitleaks({
  env = process.env,
  platform = process.platform,
  arch = process.arch,
  fetchImpl = fetch,
}: InstallOptions = {}): Promise<string> {
  const asset = gitleaksAsset(platform, arch);
  if (asset === null) {
    throw new InstallError(
      `gitleaks ${PINNED_GITLEAKS_VERSION} isn't published for this computer (${platform} ${arch}). Install gitleaks yourself and set OUTBOUNDER_GITLEAKS to its full path.`,
    );
  }
  // Checked in memory, so a bad download never reaches the disk.
  const archive = await download(`${RELEASE_URL}/${asset.name}`, fetchImpl);
  const sha256 = createHash("sha256").update(archive).digest("hex");
  if (sha256 !== asset.sha256) {
    throw new InstallError(
      `The download of ${asset.name} didn't match its published checksum, so outbounder threw it away and installed nothing. Try again later, and tell the outbounder maintainers if it keeps happening.`,
    );
  }

  const destination = installedGitleaksPath(env, platform);
  await withRunDir(async (runDir) => {
    const archivePath = join(runDir.path, asset.name);
    await writeFile(archivePath, archive);
    const file = basename(destination);
    await extract(archivePath, runDir.path, file);
    await mkdir(dirname(destination), { recursive: true });
    // Copy next to the destination, then rename, so an interrupted install
    // never leaves a half-written gitleaks where findGitleaks would use it.
    const partial = `${destination}.partial`;
    await copyFile(join(runDir.path, file), partial);
    await chmod(partial, 0o755);
    await rename(partial, destination);
  });
  return destination;
}
