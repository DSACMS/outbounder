import { readFileSync } from "node:fs";
import { BlockList, isIPv4 } from "node:net";
import { getSubdomain, parse } from "tldts";
import { compareCodePoints } from "../core/sort.ts";
import type { Hosts } from "../core/types.ts";
import { RULES_DIR } from "../rules/load.ts";
import type { ToolRule } from "./gitleaks-config.ts";
import type { Leak } from "./gitleaks-run.ts";

// Internal URLs and IP addresses (SPEC §5). gitleaks
// and the commit-message pass find candidates with these rules; each one is
// then classified here without any network lookup.

const LABEL = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
const HOSTNAME = `${LABEL}(?:\\.${LABEL})*`;
const SCHEMES =
  "https?|wss?|s?ftp|ssh|ldaps?|redis|mongodb(?:\\+srv)?|postgres(?:ql)?|mysql|amqps?|jdbc:[a-z0-9]+";
// What may follow a bare hostname or IP: not another label character, and
// not a dot that starts another label (so x.corp.example.com isn't x.corp).
// RE2 has no lookahead, so this is matched, and the value is a capture group.
const END = "(?:[^a-z0-9.-]|\\.[^a-z0-9]|\\.?$)";

function hostRule(
  kind: string,
  description: string,
  pattern: string,
  keywords?: readonly string[],
): ToolRule {
  return {
    id: `outbounder-host-${kind}`,
    description,
    pattern,
    caseInsensitive: true,
    secretGroup: 1,
    ...(keywords === undefined ? {} : { keywords }),
  };
}

const ENDINGS_2 = ["corp", "lan", "intranet", "localdomain", "home\\.arpa"];
// These also end many file and package names (app.local, com.x.internal),
// so they need at least 3 labels.
const ENDINGS_3 = ["local", "internal", "private"];

const NAME_RULE = hostRule(
  "name",
  "A hostname with an ending that doesn't exist on the public internet",
  `\\b((?:${LABEL}\\.)+(?:${ENDINGS_2.join("|")})|${LABEL}\\.(?:${LABEL}\\.)+(?:${ENDINGS_3.join("|")}))${END}`,
  [...ENDINGS_2, ...ENDINGS_3].map((e) => `.${e.replace("\\", "")}`),
);

export const HOST_RULES: readonly ToolRule[] = [
  hostRule(
    "url",
    "The host of a URL",
    // A user:password@ part is skipped; the host is what's reported.
    `\\b(?:${SCHEMES})://(?:[^\\s/@?#]+@)?(${HOSTNAME})`,
    ["://"],
  ),
  NAME_RULE,
  hostRule(
    "ipv4",
    "An IPv4 address",
    // The whole dotted run is captured, so 1.2.3.4.5 is one candidate that
    // fails validation instead of yielding 1.2.3.4.
    `\\b([0-9]+(?:\\.[0-9]+){3,})${END}`,
  ),
];

// A label like `repoData`: lowercase first, uppercase later. People don't
// write hostnames that way, but code does, so `repoData.data.private` is a
// property chain. Outside a URL, that's the only thing telling them apart.
const CAMEL_CASE_LABEL = /(?:^|\.)[a-z][a-z0-9-]*[A-Z]/;

/**
 * The host a match names, lowercased, or null when it isn't one: a dotted
 * run of numbers that isn't a valid IPv4 address, like a version string, or
 * a bare name that's a property chain in code.
 */
export function hostOf(leak: Pick<Leak, "rule" | "secret">): string | null {
  if (leak.rule === NAME_RULE.id && CAMEL_CASE_LABEL.test(leak.secret)) {
    return null;
  }
  const host = leak.secret.toLowerCase();
  if (/^[0-9.]+$/.test(host) && !isIPv4(host)) {
    return null;
  }
  return host;
}

export type HostClass =
  { kind: "flagged"; reason: string } | { kind: "skim" } | { kind: "ignored" };

/** Parses a host list: one entry per line, `#` comments. */
function readHostList(name: string): string[] {
  const lines = readFileSync(new URL(name, RULES_DIR), "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
  const bad = lines.find((line) => !/^[a-z0-9*.-]+$/.test(line));
  if (bad !== undefined) {
    throw new Error(
      `Internal error: rules/${name} has an entry that isn't a lowercase host pattern: ${bad}`,
    );
  }
  return lines;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** `*.x` covers x and its subdomains; anything else covers only itself. */
function publicHostMatcher(entries: readonly string[]): (h: string) => boolean {
  const exact = new Set(entries.filter((e) => !e.startsWith("*.")));
  const parents = entries
    .filter((e) => e.startsWith("*."))
    .map((e) => e.slice(2));
  return (host) =>
    exact.has(host) ||
    parents.some((parent) => host === parent || host.endsWith(`.${parent}`));
}

/** `*` stands for any run of characters, dots included. */
function globMatcher(entries: readonly string[]): (h: string) => boolean {
  const patterns = entries.map(
    (e) => new RegExp(`^${e.split("*").map(escapeRegExp).join(".+")}$`),
  );
  return (host) => patterns.some((pattern) => pattern.test(host));
}

const isPublicHost = publicHostMatcher(readHostList("public-hosts.txt"));
const isCloudInternal = globMatcher(readHostList("cloud-internal-hosts.txt"));
const INTERNAL_WORDS: ReadonlySet<string> = new Set(
  readHostList("internal-host-words.txt"),
);

function ipv4Ranges(
  subnets: readonly (readonly [string, number])[],
): BlockList {
  const list = new BlockList();
  for (const [network, prefix] of subnets) {
    list.addSubnet(network, prefix, "ipv4");
  }
  return list;
}

const IPV4_FLAGGED = [
  [
    "private IP address",
    ipv4Ranges([
      ["10.0.0.0", 8],
      ["172.16.0.0", 12],
      ["192.168.0.0", 16],
    ]),
  ],
  ["link-local IP address", ipv4Ranges([["169.254.0.0", 16]])],
  ["carrier-grade NAT IP address", ipv4Ranges([["100.64.0.0", 10]])],
] as const;
// Unspecified, loopback, broadcast, and the documentation ranges (RFC 5737).
const IPV4_IGNORED = ipv4Ranges([
  ["0.0.0.0", 8],
  ["127.0.0.0", 8],
  ["255.255.255.255", 32],
  ["192.0.2.0", 24],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
]);
// Every cloud's instance metadata address. It's public knowledge, not a leak.
const METADATA_ADDRESS = "169.254.169.254";

function classifyIpv4(address: string): HostClass {
  if (address === METADATA_ADDRESS) return { kind: "ignored" };
  const flagged = IPV4_FLAGGED.find(([, ranges]) =>
    ranges.check(address, "ipv4"),
  );
  if (flagged !== undefined) return { kind: "flagged", reason: flagged[0] };
  if (IPV4_IGNORED.check(address, "ipv4")) return { kind: "ignored" };
  return { kind: "skim" };
}

const PLACEHOLDER_HOSTS = new Set([
  "host",
  "hostname",
  "server",
  "yourserver",
  "your-server",
  "domain",
  "myhost",
]);

/** Names that are reserved for local use, examples and tests (RFC 2606, RFC 6761). */
function isReserved(host: string): boolean {
  return (
    host === "localhost" ||
    PLACEHOLDER_HOSTS.has(host) ||
    /(^|\.)example\.(com|net|org)$/.test(host) ||
    /\.(localhost|example|test|invalid)$/.test(host)
  );
}

const GOV_ENDING = /\.(gov|mil|fed\.us)$/;

/** Whether a government host's subdomain names an internal tool or environment. */
function hasInternalWord(host: string): boolean {
  const subdomain = getSubdomain(host) ?? "";
  return subdomain
    .split(/[.-]/)
    .some((label) => INTERNAL_WORDS.has(label.replace(/[0-9]+$/, "")));
}

/**
 * Sorts a lowercased host into flagged, skim or ignored, following the SPEC
 * §5 table. The first rule that matches wins.
 */
export function classifyHost(host: string): HostClass {
  if (isIPv4(host)) return classifyIpv4(host);
  if (isReserved(host) || isPublicHost(host)) return { kind: "ignored" };
  if (!host.includes(".")) {
    return { kind: "flagged", reason: "single-word hostname" };
  }
  const { isIcann, isPrivate } = parse(host, { allowPrivateDomains: true });
  // home.arpa is on the Public Suffix List, but it's for home networks only.
  if ((!isIcann && !isPrivate) || /(^|\.)home\.arpa$/.test(host)) {
    return {
      kind: "flagged",
      reason: "ending that doesn't exist on the public internet",
    };
  }
  if (isCloudInternal(host)) {
    return { kind: "flagged", reason: "cloud-internal address" };
  }
  if (GOV_ENDING.test(host) && hasInternalWord(host)) {
    return {
      kind: "flagged",
      reason: "internal tool or environment name on a government domain",
    };
  }
  return { kind: "skim" };
}

/** A host match, with the host it names. */
export interface HostLeak {
  leak: Leak;
  host: string;
}

/**
 * Keeps one match per host per line. An IP in a URL, or an internal name in
 * a URL, matches two rules; sorting by rule first keeps the same one every
 * run, whatever order the matches came in.
 */
export function dedupeHostLeaks(leaks: readonly Leak[]): HostLeak[] {
  const seen = new Set<string>();
  const kept: HostLeak[] = [];
  const sorted = [...leaks].sort(
    (a, b) =>
      compareCodePoints(a.rule, b.rule) ||
      compareCodePoints(a.secret, b.secret),
  );
  for (const leak of sorted) {
    const host = hostOf(leak);
    if (host === null) continue;
    const key = [leak.path, leak.commit, leak.line, host].join("\0");
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push({ leak, host });
  }
  return kept;
}

export interface GroupedHosts {
  /** Matches of flagged hosts, each with why the host was flagged. */
  flagged: (HostLeak & { reason: string })[];
  hosts: Hosts;
}

/** Groups matches by host for the report's `hosts` field. */
export function groupHosts(leaks: readonly HostLeak[]): GroupedHosts {
  const occurrences = new Map<string, number>();
  for (const { host } of leaks) {
    occurrences.set(host, (occurrences.get(host) ?? 0) + 1);
  }
  const classes = new Map(
    [...occurrences.keys()].map((host) => [host, classifyHost(host)]),
  );
  const hosts: Hosts = { flagged: [], skim: [], ignored: 0 };
  for (const [host, count] of occurrences) {
    const found = classes.get(host);
    if (found?.kind === "flagged") {
      hosts.flagged.push({ host, occurrences: count, reason: found.reason });
    } else if (found?.kind === "skim") {
      hosts.skim.push({ host, occurrences: count });
    } else {
      hosts.ignored++;
    }
  }
  const flagged = leaks.flatMap((leak) => {
    const found = classes.get(leak.host);
    return found?.kind === "flagged" ? [{ ...leak, reason: found.reason }] : [];
  });
  return { flagged, hosts };
}
