import { statSync } from "node:fs";
import { resolve } from "node:path";

/**
 * What to check. `url` is for tests only: it lets them clone over `file://`
 * through the same path GitHub repos take, without the network. The CLI
 * never produces it.
 */
export type Target =
  | { kind: "local"; path: string }
  | { kind: "github"; owner: string; repo: string }
  | { kind: "url"; url: string };

export type TargetResult =
  { ok: true; target: Target } | { ok: false; message: string };

const OWNER = "[A-Za-z0-9-]+";
const REPO = "[A-Za-z0-9._-]+";
const SHORT_FORM = new RegExp(`^(${OWNER})/(${REPO})$`);
const URL_FORM = new RegExp(
  `^https://github\\.com/(${OWNER})/(${REPO}?)(?:\\.git)?/?$`,
  "i",
);

/** Parses the `check` target (BUILD_PLAN §5.8). Anything on disk is local. */
export function parseTarget(raw: string): TargetResult {
  const stats = statSync(raw, { throwIfNoEntry: false });
  if (stats?.isDirectory()) {
    return { ok: true, target: { kind: "local", path: resolve(raw) } };
  }
  if (stats) {
    return {
      ok: false,
      message: `${raw} is a file. Point outbounder at the repo's folder.`,
    };
  }
  const match = SHORT_FORM.exec(raw) ?? URL_FORM.exec(raw);
  const [, owner, repo] = match ?? [];
  // GitHub doesn't allow repo names made only of dots, and "ORG/.." would
  // build a URL outside the owner.
  if (owner && repo && !/^\.+$/.test(repo)) {
    return { ok: true, target: { kind: "github", owner, repo } };
  }
  return {
    ok: false,
    message: `${raw} isn't a folder on this computer or a GitHub repo. Use a local path, ORG/REPO, or https://github.com/ORG/REPO.`,
  };
}
