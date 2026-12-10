import type { GitHubClient } from "../../src/github/client.ts";

/** A GitHub client that answers from fixed data, or is unavailable with `reason`. */
export function fakeGitHub(
  data: { topics: string[]; pullRequests: number } | { reason: string },
): GitHubClient {
  if ("reason" in data) {
    const unavailable = { available: false, reason: data.reason } as const;
    return {
      getRepo: () => Promise.resolve(unavailable),
      countPullRequests: () => Promise.resolve(unavailable),
      rateLimit: () => Promise.resolve(unavailable),
    };
  }
  return {
    getRepo: () =>
      Promise.resolve({ available: true, value: { topics: data.topics } }),
    countPullRequests: () =>
      Promise.resolve({ available: true, value: data.pullRequests }),
    rateLimit: () =>
      Promise.resolve({
        available: true,
        value: { limit: 5000, remaining: 4999 },
      }),
  };
}
