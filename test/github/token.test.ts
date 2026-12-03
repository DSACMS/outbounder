import { describe, expect, it, vi } from "vitest";
import { findGitHubToken } from "../../src/github/token.ts";

describe("findGitHubToken", () => {
  it.each([
    [
      { GITHUB_TOKEN: "from-github-token", GH_TOKEN: "from-gh-token" },
      "from-github-token",
    ],
    [{ GH_TOKEN: "from-gh-token" }, "from-gh-token"],
    [{ GITHUB_TOKEN: "  ", GH_TOKEN: "from-gh-token" }, "from-gh-token"],
    [{}, "from-gh-cli"],
  ])("with %j finds %s", async (env, expected) => {
    expect(
      await findGitHubToken(env, () => Promise.resolve("from-gh-cli")),
    ).toBe(expected);
  });

  it("doesn't ask gh when the environment has a token", async () => {
    const gh = vi.fn(() => Promise.resolve("from-gh-cli"));
    await findGitHubToken({ GITHUB_TOKEN: "from-github-token" }, gh);
    expect(gh).not.toHaveBeenCalled();
  });

  it("returns null when there's no token anywhere", async () => {
    expect(await findGitHubToken({}, () => Promise.resolve(null))).toBeNull();
  });
});
