import { describe, expect, it, vi } from "vitest";
import {
  extendsPath,
  resolveRuleset,
  type FetchFile,
} from "../../scripts/sync-rules.ts";

const existence = (file: string) => ({
  type: "file-existence",
  options: { globsAny: [file], "file-name": file, "file-content": "" },
});

const parent = {
  version: 2,
  rules: {
    "readme-file-exists": { level: "error", rule: existence("README.md") },
    "security-file-exists": {
      level: "warning",
      rule: existence("SECURITY.md"),
    },
    "license-file-exists": { level: "error", rule: existence("LICENSE") },
  },
};

const child = {
  extends:
    "https://raw.githubusercontent.com/DSACMS/repo-scaffolder/main/tier0/%7B%7Bcookiecutter.project_slug%7D%7D/repolinter.json",
  version: 2,
  rules: {
    "security-file-exists": { level: "error" },
    "license-file-exists": { level: "warning", rule: existence("LICENSE.md") },
    "community-file-exists": {
      level: "error",
      rule: existence("COMMUNITY.md"),
    },
  },
};

const files: Record<string, unknown> = {
  "tier0/{{cookiecutter.project_slug}}/repolinter.json": parent,
  "tier1/{{cookiecutter.project_slug}}/repolinter.json": child,
};

const fetchFile: FetchFile = (path) => {
  if (!(path in files)) throw new Error(`unexpected fetch: ${path}`);
  return Promise.resolve(Buffer.from(JSON.stringify(files[path])));
};

describe("resolveRuleset", () => {
  it("merges the parent's rules into the child's by ID", async () => {
    const resolved = await resolveRuleset(
      "tier1/{{cookiecutter.project_slug}}/repolinter.json",
      fetchFile,
    );
    expect(resolved).not.toHaveProperty("extends");
    expect(resolved.rules).toEqual({
      // Parent only: kept as is.
      "readme-file-exists": parent.rules["readme-file-exists"],
      // The child sets only the level: the parent's rule is kept.
      "security-file-exists": {
        level: "error",
        rule: existence("SECURITY.md"),
      },
      // The child sets both: the child wins.
      "license-file-exists": child.rules["license-file-exists"],
      // Child only: added.
      "community-file-exists": child.rules["community-file-exists"],
    });
  });

  it("fetches the parent through the same fetcher, not from the URL's ref", async () => {
    const spy = vi.fn(fetchFile);
    await resolveRuleset(
      "tier1/{{cookiecutter.project_slug}}/repolinter.json",
      spy,
    );
    expect(spy.mock.calls.map(([path]) => path)).toEqual([
      "tier1/{{cookiecutter.project_slug}}/repolinter.json",
      "tier0/{{cookiecutter.project_slug}}/repolinter.json",
    ]);
  });
});

describe("extendsPath", () => {
  it("refuses a parent outside repo-scaffolder", () => {
    expect(() =>
      extendsPath("https://example.com/other/repo/main/repolinter.json"),
    ).toThrow("outside DSACMS/repo-scaffolder");
  });
});
