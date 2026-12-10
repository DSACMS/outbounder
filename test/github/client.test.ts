import { describe, expect, it, vi } from "vitest";
import {
  createGitHubClient,
  lastPage,
  takePlatformSnapshot,
} from "../../src/github/client.ts";
import { fakeGitHub } from "../helpers/fake-github.ts";

function fetchReturning(body: unknown, init: ResponseInit = {}): typeof fetch {
  return vi.fn(
    async () => new Response(JSON.stringify(body), init),
  ) as unknown as typeof fetch;
}

describe("lastPage", () => {
  it.each([
    [
      '<https://api.github.com/x?state=all&per_page=1&page=2>; rel="next", <https://api.github.com/x?state=all&per_page=1&page=57>; rel="last"',
      57,
    ],
    ['<https://api.github.com/x?page=1>; rel="prev"', null],
    [null, null],
  ])("reads %j", (link, expected) => {
    expect(lastPage(link)).toBe(expected);
  });
});

describe("createGitHubClient", () => {
  it("sends the API version and token, and sorts topics", async () => {
    const fetchImpl = fetchReturning({ topics: ["zeta", "Alpha", "beta"] });
    const client = createGitHubClient("t0ken", fetchImpl);
    expect(await client.getRepo("DSACMS", "example")).toEqual({
      available: true,
      value: { topics: ["Alpha", "beta", "zeta"] },
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.github.com/repos/DSACMS/example",
      expect.objectContaining({
        headers: expect.objectContaining({
          "X-GitHub-Api-Version": "2022-11-28",
          Authorization: "Bearer t0ken",
        }),
      }),
    );
  });

  it.each([[{ topics: [] }], [{ topics: null }], [{}]])(
    "treats %j as no topics",
    async (body) => {
      const client = createGitHubClient(null, fetchReturning(body));
      expect(await client.getRepo("o", "r")).toEqual({
        available: true,
        value: { topics: [] },
      });
    },
  );

  it.each<[unknown[], string | null, number]>([
    [
      [{}],
      '<https://api.github.com/x?state=all&per_page=1&page=12>; rel="last"',
      12,
    ],
    [[{}], null, 1],
    [[], null, 0],
  ])("counts pull requests from %j and Link %j", async (body, link, count) => {
    const headers = link === null ? undefined : { link };
    const client = createGitHubClient(null, fetchReturning(body, { headers }));
    expect(await client.countPullRequests("o", "r")).toEqual({
      available: true,
      value: count,
    });
  });

  it("reads the rate limit", async () => {
    const client = createGitHubClient(
      null,
      fetchReturning({ rate: { limit: 60, remaining: 59, used: 1 } }),
    );
    expect(await client.rateLimit()).toEqual({
      available: true,
      value: { limit: 60, remaining: 59 },
    });
  });

  it("explains a 404 without throwing", async () => {
    const client = createGitHubClient(
      null,
      fetchReturning({ message: "Not Found" }, { status: 404 }),
    );
    const result = await client.getRepo("o", "r");
    expect(result.available).toBe(false);
    expect(!result.available && result.reason).toContain("HTTP 404");
  });

  it("gives up after the timeout", async () => {
    const timeout = new DOMException(
      "The operation timed out.",
      "TimeoutError",
    );
    const client = createGitHubClient(
      null,
      vi.fn(async () => Promise.reject(timeout)) as unknown as typeof fetch,
    );
    expect(await client.countPullRequests("o", "r")).toEqual({
      available: false,
      reason: "GitHub didn't answer within 10 seconds.",
    });
  });

  it("reports an answer it can't read", async () => {
    const client = createGitHubClient(null, fetchReturning({ topics: "cms" }));
    expect((await client.getRepo("o", "r")).available).toBe(false);
  });
});

describe("takePlatformSnapshot", () => {
  it("records topics and the pull request count", async () => {
    const client = fakeGitHub({ topics: ["cms"], pullRequests: 4 });
    expect(
      await takePlatformSnapshot(client, "github.com/DSACMS/example"),
    ).toEqual({
      available: true,
      reason: null,
      topics: ["cms"],
      pullRequests: 4,
    });
  });

  it("is unavailable without a GitHub origin, and doesn't call GitHub", async () => {
    const client = {
      getRepo: vi.fn(),
      countPullRequests: vi.fn(),
      rateLimit: vi.fn(),
    };
    const snapshot = await takePlatformSnapshot(client, null);
    expect(snapshot).toMatchObject({
      available: false,
      topics: null,
      pullRequests: null,
    });
    expect(client.getRepo).not.toHaveBeenCalled();
  });

  it("is unavailable when GitHub is", async () => {
    const snapshot = await takePlatformSnapshot(
      fakeGitHub({ reason: "Offline." }),
      "github.com/o/r",
    );
    expect(snapshot).toEqual({
      available: false,
      reason: "Offline.",
      topics: null,
      pullRequests: null,
    });
  });
});
