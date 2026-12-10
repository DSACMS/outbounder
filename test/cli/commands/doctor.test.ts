import { describe, expect, it } from "vitest";
import { main } from "../../../src/cli/main.ts";
import type { GitHubClient } from "../../../src/github/client.ts";
import { fakeGitHub } from "../../helpers/fake-github.ts";
import { fakeGitHubToken } from "../../helpers/fake-data.ts";

async function doctor(env: NodeJS.ProcessEnv, github: GitHubClient) {
  let out = "";
  let err = "";
  const io = {
    out: (text: string) => {
      out += text;
    },
    err: (text: string) => {
      err += text;
    },
    color: false,
  };
  const code = await main(["doctor"], io, { env, github });
  return { code, out, err };
}

describe("outbounder doctor", () => {
  it("says a token was found without ever printing it", async () => {
    const token = fakeGitHubToken("doctor");
    const { out, err } = await doctor(
      { ...process.env, GITHUB_TOKEN: token },
      fakeGitHub({ topics: [], pullRequests: 0 }),
    );
    expect(out).toContain("✅ GitHub token found");
    expect(out).toContain("4,999 of 5,000 requests left this hour");
    expect(out + err).not.toContain(token);
  });

  it("reports a missing gitleaks as a problem and an unreachable API as a warning", async () => {
    const { code, out } = await doctor(
      { ...process.env, OUTBOUNDER_GITLEAKS: "/nonexistent/gitleaks" },
      fakeGitHub({ reason: "Offline." }),
    );
    expect(code).toBe(1);
    expect(out).toContain(
      "❌ The gitleaks program that OUTBOUNDER_GITLEAKS points to couldn't run. Run `outbounder doctor --install-gitleaks`",
    );
    expect(out).toContain("⚠️ api.github.com isn't reachable: Offline.");
  });
});
