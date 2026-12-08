// Fake secrets and PII, built at runtime from pieces so no realistic value
// ever appears as a literal in this repo (CLAUDE.md, "Test-data safety").
import { createHash } from "node:crypto";

const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGITS = "0123456789";

/**
 * `length` characters from `alphabet`, the same every time for one seed.
 * They look random enough to pass gitleaks' entropy checks.
 */
export function pseudoRandom(
  seed: string,
  alphabet: string,
  length: number,
): string {
  let out = "";
  for (let round = 0; out.length < length; round++) {
    const bytes = createHash("sha256").update(`${seed}:${round}`).digest();
    for (const byte of bytes) out += alphabet[byte % alphabet.length];
  }
  return out.slice(0, length);
}

/** Matches gitleaks' built-in aws-access-token rule. */
export function fakeAwsKeyId(seed = "aws"): string {
  return ["AK", "IA"].join("") + pseudoRandom(seed, `${UPPER}234567`, 16);
}

/** Matches gitleaks' built-in github-pat rule. */
export function fakeGitHubToken(seed = "github"): string {
  const alphabet = `${UPPER}${UPPER.toLowerCase()}${DIGITS}`;
  return ["gh", "p_"].join("") + pseudoRandom(seed, alphabet, 36);
}
