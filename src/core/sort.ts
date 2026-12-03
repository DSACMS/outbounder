import type { ChecklistSectionId } from "./types.ts";
import { CHECKLIST_SECTION_IDS } from "./types.ts";

/**
 * Maps a UTF-16 code unit so that comparing mapped units gives code-point
 * order. Surrogates (U+D800–U+DFFF) encode code points above U+FFFF, so they
 * must sort after U+E000–U+FFFF, not before.
 */
function codePointRank(unit: number): number {
  if (unit >= 0xd800 && unit <= 0xdfff) return unit + 0x2000;
  if (unit >= 0xe000) return unit - 0x800;
  return unit;
}

/**
 * Compares two strings by Unicode code point. Never depends on the locale.
 * Plain `<` compares UTF-16 code units, which puts characters above U+FFFF
 * before U+E000–U+FFFF; this doesn't.
 */
export function compareCodePoints(a: string, b: string): number {
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const x = a.charCodeAt(i);
    const y = b.charCodeAt(i);
    if (x !== y) return codePointRank(x) - codePointRank(y);
  }
  return a.length - b.length;
}

/** Compares numbers, with null before every number. */
export function compareNullableNumbers(
  a: number | null,
  b: number | null,
): number {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return a - b;
}

/** Position of a section in checklist order, as listed in BUILD_PLAN §4. */
export function sectionRank(section: ChecklistSectionId): number {
  return CHECKLIST_SECTION_IDS.indexOf(section);
}

/** Orders checks by checklist section, then by ID. */
export function compareChecks(
  a: { section: ChecklistSectionId; id: string },
  b: { section: ChecklistSectionId; id: string },
): number {
  return (
    sectionRank(a.section) - sectionRank(b.section) ||
    compareCodePoints(a.id, b.id)
  );
}
