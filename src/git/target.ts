import { statSync } from "node:fs";
import { resolve } from "node:path";
import { FETCH_PULL_REQUESTS } from "./repo.ts";

export type TargetResult =
  { ok: true; path: string } | { ok: false; message: string };

const OWNER = "[A-Za-z0-9-]+";
const REPO = "[A-Za-z0-9._-]+";
const SHORT_FORM = new RegExp(`^(${OWNER})/(${REPO})$`);
const URL_FORM = new RegExp(
  `^https://github\\.com/(${OWNER})/(${REPO}?)(?:\\.git)?/?$`,
  "i",
);

/** Parses the `check` target: a folder on this computer (BUILD_PLAN §5.8, D18). */
export function parseTarget(raw: string): TargetResult {
  const stats = statSync(raw, { throwIfNoEntry: false });
  if (stats?.isDirectory()) return { ok: true, path: resolve(raw) };
  if (stats) {
    return {
      ok: false,
      message: `${raw} is a file. Point outbounder at the repo's folder.`,
    };
  }
  const missing = `${raw} isn't a folder on this computer. outbounder checks a copy of the repo on your computer.`;
  const [, owner, repo] = SHORT_FORM.exec(raw) ?? URL_FORM.exec(raw) ?? [];
  // GitHub doesn't allow repo names made only of dots, and "ORG/.." would
  // build a clone URL outside the owner.
  if (!owner || !repo || /^\.+$/.test(repo)) {
    return { ok: false, message: `${missing} Point outbounder at its folder.` };
  }
  return {
    ok: false,
    message: [
      `${missing} If you meant ${owner}/${repo} on GitHub, clone it and fetch its old pull requests first:`,
      "",
      `  git clone https://github.com/${owner}/${repo}.git`,
      `  cd ${repo}`,
      `  ${FETCH_PULL_REQUESTS}`,
      "",
      "Then run outbounder again on the folder that git clone made.",
    ].join("\n"),
  };
}
