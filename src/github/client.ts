import { z } from "zod";
import { compareCodePoints } from "../core/sort.ts";
import type { PlatformSnapshot } from "../core/types.ts";

export type ApiResult<T> =
  { available: true; value: T } | { available: false; reason: string };

/** The GitHub API calls outbounder makes. Injectable, so tests never use the network. */
export interface GitHubClient {
  /** The repo's topics, sorted. */
  getRepo(
    owner: string,
    repo: string,
  ): Promise<ApiResult<{ topics: string[] }>>;
  /** How many pull requests the repo has had, open or closed. */
  countPullRequests(owner: string, repo: string): Promise<ApiResult<number>>;
  /** The token's hourly request allowance. `outbounder doctor` uses it to test the connection. */
  rateLimit(): Promise<ApiResult<{ limit: number; remaining: number }>>;
}

const TIMEOUT_MS = 10_000;

// An empty or missing topic list means no topics, not "unavailable"
// (docs/LESSONS_LEARNED.md, "Empty topics look different…").
const repoResponse = z.object({ topics: z.array(z.string()).nullish() });
const pullsResponse = z.array(z.unknown());
const rateLimitResponse = z.object({
  rate: z.object({ limit: z.number(), remaining: z.number() }),
});

/** The last page number in a `Link` header, or null when there isn't one. */
export function lastPage(link: string | null): number | null {
  const last = link
    ?.split(",")
    .find((part) => /;\s*rel="last"/.test(part))
    ?.match(/[?&]page=(\d+)/);
  return last ? Number(last[1]) : null;
}

function describeStatus(status: number): string {
  if (status === 404) {
    return "GitHub says the repo doesn't exist, or the token can't see it (HTTP 404). For a private repo, set GITHUB_TOKEN or GH_TOKEN, or sign in with `gh auth login`.";
  }
  if (status === 401) return "GitHub didn't accept the token (HTTP 401).";
  if (status === 403 || status === 429) {
    return `GitHub refused the request, probably because of its rate limit (HTTP ${status}). Set GITHUB_TOKEN or GH_TOKEN for a higher limit.`;
  }
  return `GitHub answered with HTTP ${status}.`;
}

/** Talks to api.github.com with Node's fetch. Every failure comes back as a reason; nothing throws. */
export function createGitHubClient(
  token: string | null,
  fetchImpl: typeof fetch = fetch,
): GitHubClient {
  const get = async <T>(
    path: string,
    read: (response: Response) => Promise<T>,
  ): Promise<ApiResult<T>> => {
    let response: Response;
    try {
      response = await fetchImpl(`https://api.github.com${path}`, {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      return {
        available: false,
        reason: timedOut
          ? `GitHub didn't answer within ${TIMEOUT_MS / 1000} seconds.`
          : "outbounder couldn't reach GitHub. Check the network connection.",
      };
    }
    if (!response.ok) {
      return { available: false, reason: describeStatus(response.status) };
    }
    try {
      return { available: true, value: await read(response) };
    } catch {
      return {
        available: false,
        reason: "GitHub sent an answer outbounder couldn't read.",
      };
    }
  };

  const repoPath = (owner: string, repo: string): string =>
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  return {
    getRepo: (owner, repo) =>
      get(repoPath(owner, repo), async (response) => {
        const { topics } = repoResponse.parse(await response.json());
        return { topics: [...(topics ?? [])].sort(compareCodePoints) };
      }),
    countPullRequests: (owner, repo) =>
      get(
        `${repoPath(owner, repo)}/pulls?state=all&per_page=1`,
        async (response) => {
          const page = pullsResponse.parse(await response.json());
          return lastPage(response.headers.get("link")) ?? page.length;
        },
      ),
    rateLimit: () =>
      get("/rate_limit", async (response) => {
        const { rate } = rateLimitResponse.parse(await response.json());
        return { limit: rate.limit, remaining: rate.remaining };
      }),
  };
}

/**
 * Reads the repo's topics and pull request count once per run (BUILD_PLAN
 * §3.3). Unavailable when there's no GitHub origin or either call fails.
 */
export async function takePlatformSnapshot(
  client: GitHubClient,
  origin: string | null,
): Promise<PlatformSnapshot> {
  const unavailable = (reason: string): PlatformSnapshot => ({
    available: false,
    reason,
    topics: null,
    pullRequests: null,
  });
  if (origin === null) {
    return unavailable(
      "The repo has no GitHub origin, so there's nothing to look up on GitHub.",
    );
  }
  const [, owner = "", repo = ""] = origin.split("/");
  const [details, pulls] = await Promise.all([
    client.getRepo(owner, repo),
    client.countPullRequests(owner, repo),
  ]);
  if (!details.available) return unavailable(details.reason);
  if (!pulls.available) return unavailable(pulls.reason);
  return {
    available: true,
    reason: null,
    topics: details.value.topics,
    pullRequests: pulls.value,
  };
}
