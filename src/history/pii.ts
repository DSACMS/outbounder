import type { ToolRule } from "./gitleaks-config.ts";

// PII number detection (BUILD_PLAN chunk 11). gitleaks finds candidates with
// these rules; each candidate then has to pass its number's format or
// checksum rules here, so random digits don't become findings.

/** Every digit in the text, as one string. */
function digitsOf(text: string): string {
  return text.replace(/[^0-9]/g, "");
}

function luhnValid(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/** SSA rules: area isn't 000, 666 or 900–999; group isn't 00; serial isn't 0000. */
export function validSsn(value: string): boolean {
  const digits = digitsOf(value);
  const area = Number(digits.slice(0, 3));
  return (
    digits.length === 9 &&
    area !== 0 &&
    area !== 666 &&
    area < 900 &&
    digits.slice(3, 5) !== "00" &&
    digits.slice(5) !== "0000"
  );
}

// MBI letters leave out S, L, O, I, B and Z.
const MBI_LETTER = "[AC-HJKMNP-RT-Y]";
const MBI_ALNUM = "[AC-HJKMNP-RT-Y0-9]";
const MBI = `[1-9]${MBI_LETTER}${MBI_ALNUM}[0-9]-?${MBI_LETTER}${MBI_ALNUM}[0-9]-?${MBI_LETTER}{2}[0-9]{2}`;

/** CMS's Medicare Beneficiary Identifier position rules. */
export function validMbi(value: string): boolean {
  return new RegExp(`^${MBI}$`).test(value);
}

/** A HICN is an SSN-shaped number plus a beneficiary code. */
export function validHicn(value: string): boolean {
  return validSsn(value.slice(0, 9));
}

/** NPI check digit: Luhn over the number with the 80840 prefix. */
export function validNpi(value: string): boolean {
  return /^[12][0-9]{9}$/.test(value) && luhnValid(`80840${value}`);
}

const CARD_BRANDS: readonly { prefix: RegExp; lengths: readonly number[] }[] =
  [
    { prefix: /^4/, lengths: [13, 16, 19] }, // Visa
    { prefix: /^(5[1-5]|2(2[2-9][1-9]|2[3-9]|[3-6]|7[01]|720))/, lengths: [16] }, // Mastercard
    { prefix: /^3[47]/, lengths: [15] }, // American Express
    {
      prefix: /^(6011|65|64[4-9]|622(12[6-9]|1[3-9]|[2-8]|9[01]|92[0-5]))/,
      lengths: [16, 17, 18, 19],
    }, // Discover
  ];

/** A Visa, Mastercard, American Express or Discover number with a valid Luhn digit. */
export function validCreditCard(value: string): boolean {
  const digits = digitsOf(value);
  return (
    CARD_BRANDS.some(
      (brand) =>
        brand.prefix.test(digits) && brand.lengths.includes(digits.length),
    ) && luhnValid(digits)
  );
}

/** IRS rules: an ITIN starts with 9, and its middle group is 50–65, 70–88, 90–92 or 94–99. */
export function validItin(value: string): boolean {
  const group = Number(digitsOf(value).slice(3, 5));
  return (
    (group >= 50 && group <= 65) ||
    (group >= 70 && group <= 88) ||
    (group >= 90 && group <= 92) ||
    group >= 94
  );
}

/** DEA checksum: (d1 + d3 + d5) + 2 × (d2 + d4 + d6) ends in d7. */
export function validDea(value: string): boolean {
  const d = [...value.slice(2)].map(Number);
  if (d.length !== 7) return false;
  const [d1 = 0, d2 = 0, d3 = 0, d4 = 0, d5 = 0, d6 = 0, d7 = 0] = d;
  return (d1 + d3 + d5 + 2 * (d2 + d4 + d6)) % 10 === d7;
}

export interface PiiKind {
  rule: ToolRule;
  valid(value: string): boolean;
  /** One of these words must be on the same line as the number. */
  context?: readonly string[];
  /** Published test values (digits and letters only), counted but not reported. */
  testValues?: ReadonlySet<string>;
}

function piiRule(
  type: string,
  description: string,
  pattern: string,
  keywords?: readonly string[],
): ToolRule {
  return {
    id: `outbounder-pii-${type}`,
    description,
    pattern: `\\b(${pattern})\\b`,
    caseInsensitive: false,
    secretGroup: 1,
    ...(keywords === undefined ? {} : { keywords }),
  };
}

export const PII_KINDS: readonly PiiKind[] = [
  {
    rule: piiRule(
      "ssn",
      "Social Security number",
      "[0-9]{3}[- ][0-9]{2}[- ][0-9]{4}",
    ),
    valid: validSsn,
    testValues: new Set(["078051120", "219099999", "123456789"]),
  },
  {
    rule: piiRule("mbi", "Medicare Beneficiary Identifier", MBI),
    valid: validMbi,
    testValues: new Set(["1EG4TE5MK73"]),
  },
  {
    rule: piiRule(
      "hicn",
      "Health Insurance Claim Number",
      "[0-9]{9}[ABCDEFJKMTW][0-9]?",
      ["hicn", "hic", "medicare"],
    ),
    valid: validHicn,
    context: ["hicn", "hic", "medicare"],
  },
  {
    rule: piiRule("npi", "National Provider Identifier", "[12][0-9]{9}", [
      "npi",
    ]),
    valid: validNpi,
    context: ["npi"],
  },
  {
    rule: piiRule(
      "credit-card",
      "Credit card number",
      "[0-9](?:[ -]?[0-9]){12,18}",
    ),
    valid: validCreditCard,
    // Test numbers the card networks and payment processors publish.
    testValues: new Set([
      "4111111111111111",
      "4012888888881881",
      "4222222222222",
      "4242424242424242",
      "4000056655665556",
      "5555555555554444",
      "5105105105105100",
      "5200828282828210",
      "2223003122003222",
      "378282246310005",
      "371449635398431",
      "378734493671000",
      "6011111111111117",
      "6011000990139424",
      "6011981111111113",
    ]),
  },
  {
    rule: piiRule(
      "itin",
      "Individual Taxpayer Identification Number",
      "9[0-9]{2}-[0-9]{2}-[0-9]{4}",
    ),
    valid: validItin,
  },
  {
    rule: piiRule("dea", "DEA registration number", "[ABCDEFGHJKLMPRSTUX][A-Z9][0-9]{7}", [
      "dea",
    ]),
    valid: validDea,
    context: ["dea"],
  },
];

/** Whether a context word is on the line, not just inside a longer word ("dea" in "idea"). */
export function hasContext(line: string, words: readonly string[]): boolean {
  return words.some((word) =>
    new RegExp(`(?:^|[^a-z])${word}(?:[^a-z]|$)`, "i").test(line),
  );
}

/** A value with separators removed, for comparing with known test values. */
export function normalizePii(value: string): string {
  return value.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}
