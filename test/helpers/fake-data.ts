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

// Fake PII numbers. Each passes its number's rules, so check digits are
// worked out here, independently of the code under test.

/** The digit that makes `body` + digit pass the Luhn check. */
function luhnCheckDigit(body: string): string {
  let sum = 0;
  [...body].reverse().forEach((char, i) => {
    let digit = Number(char) * (i % 2 === 0 ? 2 : 1);
    if (digit > 9) digit -= 9;
    sum += digit;
  });
  return String((10 - (sum % 10)) % 10);
}

/** `value` with its last digit changed, so its check digit is wrong. */
export function breakCheckDigit(value: string): string {
  return value.slice(0, -1) + String((Number(value.slice(-1)) + 1) % 10);
}

/** Area 200–299, group 10–19, serial 1000–1999: always valid, never a known test value. */
export function fakeSsn(seed = "ssn"): string {
  const d = pseudoRandom(seed, DIGITS, 6);
  return `2${d.slice(0, 2)}-1${d[2]}-1${d.slice(3)}`;
}

const MBI_LETTERS = "ACDEFGHJKMNPQRTUVWXY";

export function fakeMbi(seed = "mbi"): string {
  const pick = (i: number, alphabet: string) =>
    pseudoRandom(`${seed}${i}`, alphabet, 1);
  const letter = (i: number) => pick(i, MBI_LETTERS);
  const alnum = (i: number) => pick(i, MBI_LETTERS + DIGITS);
  const digit = (i: number) => pick(i, DIGITS);
  return [
    pick(1, "123456789"),
    letter(2),
    alnum(3),
    digit(4),
    "-",
    letter(5),
    alnum(6),
    digit(7),
    "-",
    letter(8),
    letter(9),
    digit(10),
    digit(11),
  ].join("");
}

export function fakeHicn(seed = "hicn"): string {
  return `${fakeSsn(seed).replace(/-/g, "")}A`;
}

export function fakeNpi(seed = "npi"): string {
  const body = `1${pseudoRandom(seed, DIGITS, 8)}`;
  return body + luhnCheckDigit(`80840${body}`);
}

/** A 16-digit Visa-shaped number. */
export function fakeCreditCard(seed = "card"): string {
  const body = `4${pseudoRandom(seed, DIGITS, 14)}`;
  return body + luhnCheckDigit(body);
}

/** Group 70–79, which is in the IRS's ITIN ranges. */
export function fakeItin(seed = "itin"): string {
  const d = pseudoRandom(seed, DIGITS, 7);
  return `9${d.slice(0, 2)}-7${d[2]}-${d.slice(3)}`;
}

/** Registrant letter A, then the last name's initial, six digits and the check digit. */
export function fakeDea(seed = "dea"): string {
  const d = [...pseudoRandom(seed, DIGITS, 6)].map(Number);
  const [d1 = 0, d2 = 0, d3 = 0, d4 = 0, d5 = 0, d6 = 0] = d;
  return `AB${d.join("")}${(d1 + d3 + d5 + 2 * (d2 + d4 + d6)) % 10}`;
}
