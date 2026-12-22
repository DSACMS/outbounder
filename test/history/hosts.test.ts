import { parse } from "tldts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acquire } from "../../src/git/acquire.ts";
import { evaluateHistory } from "../../src/history/evaluate.ts";
import { toolRuleRegExp } from "../../src/history/gitleaks-config.ts";
import type { Leak } from "../../src/history/gitleaks-run.ts";
import {
  classifyHost,
  dedupeHostLeaks,
  HOST_RULES,
  hostOf,
} from "../../src/history/hosts.ts";
import { withRunDir } from "../../src/run/tempdir.ts";
import { findGitleaks } from "../../src/tools/gitleaks.ts";
import type { FixtureRepo } from "../helpers/fixture-repo.ts";
import { createFixtureRepo } from "../helpers/fixture-repo.ts";
import { itWithGitleaks } from "../helpers/gitleaks.ts";

/** The hosts the rules extract from one line, as the commit-message pass sees it. */
function extract(text: string): string[] {
  const hosts = HOST_RULES.flatMap((rule) =>
    [...text.matchAll(toolRuleRegExp(rule))].map((m) => ({
      rule: rule.id,
      secret: m[1] ?? "",
    })),
  ).flatMap((leak) => hostOf(leak) ?? []);
  return [...new Set(hosts)].sort();
}

describe("extraction", () => {
  it.each([
    ["a URL host", "see http://buildserver:8080/job", ["buildserver"]],
    [
      "a URL with a user and password",
      "redis://u:pw@cache01:6379",
      ["cache01"],
    ],
    ["a JDBC URL", "jdbc:postgresql://db.corp:5432/x", ["db.corp"]],
    ["a bare internal name", "ssh to jump.corp now", ["jump.corp"]],
    [
      "three labels for .internal",
      "db01.prod.internal",
      ["db01.prod.internal"],
    ],
    ["two labels for .local", "this.local", []],
    ["a name that continues as a public host", "x.corp.example.org", []],
    ["a longer word", "x.corporate", []],
    ["two IPs on one line", "10.0.0.1 10.0.0.2", ["10.0.0.1", "10.0.0.2"]],
    ["an IP at the end of a sentence", "use 10.0.0.1.", ["10.0.0.1"]],
    ["a five-part version", "version 1.2.3.4.5", []],
    ["a three-part version", "version 1.2.3", []],
    ["a version with a v", "v10.0.0.1", []],
    ["an octet over 255", "10.0.0.256", []],
    ["a leading zero", "010.0.0.1", []],
    ["mixed case", "HTTP://BuildServer/", ["buildserver"]],
    [
      "a camelCase property chain",
      'repoData.data.private ? "private" : "public"',
      [],
    ],
    ["a camelCase label after the first", "this.appConfig.internal", []],
    ["a name in capitals", "DB01.PROD.INTERNAL", ["db01.prod.internal"]],
    ["a PascalCase name", "BuildServer.prod.local", ["buildserver.prod.local"]],
    [
      "a camelCase host in a URL",
      "http://buildServer.prod.local/x",
      ["buildserver.prod.local"],
    ],
  ])("%s", (_name, text, hosts) => {
    expect(extract(text)).toEqual(hosts);
  });
});

describe("classifyHost", () => {
  it.each([
    // SPEC §5 table, row by row.
    ["10.1.2.3", "flagged"],
    ["172.16.0.1", "flagged"],
    ["172.31.255.255", "flagged"],
    ["192.168.1.1", "flagged"],
    ["jenkins.corp", "flagged"],
    ["db01.local", "flagged"],
    ["api.internal", "flagged"],
    ["buildserver", "flagged"],
    ["ip-10-0-0-1.ec2.compute.internal", "flagged"],
    ["mydb.abc123.us-east-1.rds.amazonaws.com", "flagged"],
    ["jira.cms.gov", "flagged"],
    ["dev.portal.cms.gov", "flagged"],
    ["github.com", "ignored"],
    ["registry.npmjs.com", "ignored"],
    ["www.cms.gov", "ignored"],
    ["localhost", "ignored"],
    ["127.0.0.1", "ignored"],
    ["example.com", "ignored"],
    ["data.cms.gov", "skim"],
    ["github.cms.gov", "flagged"],
    ["impl.portal.cms.gov", "flagged"],
    ["jenkins.io", "skim"],
    ["db01.prod.internal", "flagged"],
    ["169.254.169.254", "ignored"],
    // The rest of the rules.
    ["169.254.1.1", "flagged"],
    ["100.64.0.1", "flagged"],
    ["0.0.0.0", "ignored"],
    ["255.255.255.255", "ignored"],
    ["192.0.2.10", "ignored"],
    ["198.51.100.10", "ignored"],
    ["203.0.113.10", "ignored"],
    ["8.8.8.8", "skim"],
    // Just outside a range's edge.
    ["172.32.0.1", "skim"],
    ["100.128.0.1", "skim"],
    ["169.255.0.1", "skim"],
    ["127.255.255.254", "ignored"],
    ["printer.home.arpa", "flagged"],
    ["app.localhost", "ignored"],
    ["api.example.net", "ignored"],
    ["thing.test", "ignored"],
    ["yourserver", "ignored"],
    ["internal-app-1.us-east-1.elb.amazonaws.com", "flagged"],
    ["x.database.windows.net", "flagged"],
    ["dev2-api.cms.gov", "flagged"],
    ["vpn.agency.fed.us", "flagged"],
    ["uat.example.mil", "flagged"],
    ["portal.cms.gov", "skim"],
    ["dev.example.co.uk", "skim"],
    ["dsacms.github.io", "ignored"],
    ["bucket.s3.amazonaws.com", "skim"],
  ])("%s is %s", (host, kind) => {
    expect(classifyHost(host).kind).toBe(kind);
  });

  // The classification relies on these, so a tldts update can't change
  // them silently.
  it.each([
    ["db.corp", false],
    ["x.y.local", false],
    ["x.y.internal", false],
    ["cms.gov", true],
    ["x.co.uk", true],
  ])("tldts says %s has a public ending: %s", (host, isPublic) => {
    const { isIcann, isPrivate } = parse(host, { allowPrivateDomains: true });
    expect(isIcann === true || isPrivate === true).toBe(isPublic);
  });
});

describe("dedupeHostLeaks", () => {
  const leak = (rule: string, secret: string, line = 1): Leak => ({
    rule,
    path: "a.txt",
    commit: "c".repeat(40),
    line,
    secret,
    match: secret,
  });

  it("keeps one match per host per line, the same one whatever the order", () => {
    const leaks = [
      leak("outbounder-host-url", "10.0.0.1"),
      leak("outbounder-host-ipv4", "10.0.0.1"),
      leak("outbounder-host-name", "DB.corp"),
      leak("outbounder-host-url", "db.corp"),
      leak("outbounder-host-url", "db.corp", 2),
      leak("outbounder-host-ipv4", "1.2.3.4.5"),
    ];
    const kept = (input: Leak[]) =>
      dedupeHostLeaks(input).map(
        (l) => `${l.leak.rule}:${l.host}:${l.leak.line}`,
      );
    expect(kept(leaks)).toEqual([
      "outbounder-host-ipv4:10.0.0.1:1",
      "outbounder-host-name:db.corp:1",
      "outbounder-host-url:db.corp:2",
    ]);
    expect(kept([...leaks].reverse())).toEqual(kept(leaks));
  });
});

describe("history.internal-hosts", () => {
  let fixture: FixtureRepo;
  beforeAll(async () => {
    fixture = await createFixtureRepo({
      commits: [
        {
          id: "a",
          message: "Point the build at http://buildserver:8080",
          files: {
            "deploy.md": [
              "# Deploy",
              "The database is db01.prod.internal.",
              "Docs live at https://data.cms.gov/x and https://github.com/x.",
              "Ping 10.1.2.3 and http://10.1.2.3:9000",
              "",
            ].join("\n"),
          },
        },
      ],
      branches: { main: "a" },
      checkout: { branch: "main" },
    });
  });
  afterAll(() => fixture.cleanup());

  function scan(env: NodeJS.ProcessEnv = process.env) {
    return withRunDir(async (runDir) =>
      evaluateHistory({
        repo: await acquire(fixture.path, runDir, {
          allowPartial: false,
        }),
        runDir,
        gitleaks: await findGitleaks(runDir, env),
      }),
    );
  }

  itWithGitleaks(
    "finds hosts in files and commit messages, on the right lines",
    async () => {
      const { checks, findings, hosts } = await scan();
      expect(
        findings
          .filter((f) => f.check === "history.internal-hosts")
          .map((f) => `${f.path}:${f.line ?? 0} ${f.host ?? ""} ${f.location}`)
          .sort(),
      ).toEqual([
        ":1 buildserver history_only",
        "deploy.md:2 db01.prod.internal head",
        "deploy.md:4 10.1.2.3 head",
      ]);
      const byHost = (a: { host: string }, b: { host: string }) =>
        a.host < b.host ? -1 : 1;
      expect({ ...hosts, flagged: hosts?.flagged.sort(byHost) }).toEqual({
        flagged: [
          { host: "10.1.2.3", occurrences: 1, reason: "private IP address" },
          {
            host: "buildserver",
            occurrences: 1,
            reason: "single-word hostname",
          },
          {
            host: "db01.prod.internal",
            occurrences: 1,
            reason: "ending that doesn't exist on the public internet",
          },
        ],
        skim: [{ host: "data.cms.gov", occurrences: 1 }],
        ignored: 1,
      });
      expect(
        checks.find((c) => c.id === "history.internal-hosts")?.status,
      ).toBe("needs_person");
    },
  );

  it("still checks commit messages without gitleaks, but can't pass", async () => {
    const { checks, hosts } = await scan({
      OUTBOUNDER_GITLEAKS: "/nonexistent/gitleaks",
    });
    expect(hosts?.flagged.map((h) => h.host)).toEqual(["buildserver"]);
    expect(checks.find((c) => c.id === "history.internal-hosts")?.status).toBe(
      "needs_person",
    );
  });
});
