import { fakeAwsKeyId, fakeGitHubToken } from "./fake-data.ts";
import type { FixtureSpec } from "./fixture-repo.ts";

/** A secret in each kind of place the scan has to reach. */
export function plantedSecretsSpec(): FixtureSpec {
  const key = (seed: string) => `const id = "${fakeAwsKeyId(seed)}";\n`;
  return {
    commits: [
      { id: "root", message: "start", files: { "README.md": "# Planted\n" } },
      {
        id: "add",
        message: "add config",
        files: {
          "config/current.ts": `// settings\n${key("current")}`,
          "old/deleted.ts": `token: ${fakeGitHubToken("deleted")}\n`,
          "allowed.ts": `const id = "${fakeAwsKeyId("allowed")}"; // gitleaks:allow\n`,
        },
      },
      { id: "main", message: "clean up", files: { "old/deleted.ts": null } },
      {
        id: "side",
        parent: "root",
        message: "side",
        files: { "side.txt": key("side") },
      },
      {
        id: "tagged",
        parent: "root",
        message: "release",
        files: { "release.txt": key("tagged") },
      },
      {
        id: "pr",
        parent: "main",
        message: "pr",
        files: { "pr.txt": key("pr") },
      },
    ],
    branches: { main: "main", side: "side" },
    tags: { "v1.0": "tagged" },
    pullRequests: { 4: "pr" },
    checkout: { branch: "main" },
  };
}

/** Every raw secret plantedSecretsSpec commits. */
export function plantedSecrets(): string[] {
  return [
    ...["current", "allowed", "side", "tagged", "pr"].map((s) =>
      fakeAwsKeyId(s),
    ),
    fakeGitHubToken("deleted"),
  ];
}
