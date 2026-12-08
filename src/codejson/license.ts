import type { CMSCodeJSON } from "codejson-core";

/** The licenses outbounder recognizes, by SPDX ID. */
export type LicenseId =
  | "CC0-1.0"
  | "MIT"
  | "Apache-2.0"
  | "BSD-2-Clause"
  | "BSD-3-Clause"
  | "GPL-2.0"
  | "GPL-3.0"
  | "LGPL-2.1"
  | "LGPL-3.0"
  | "AGPL-3.0"
  | "MPL-2.0"
  | "Unlicense"
  | "ISC";

/**
 * Phrases from each license's standard text, lowercased with whitespace
 * collapsed. Every phrase must appear, and the first match wins. The GNU
 * licenses mention each other in their text, so they're matched on the full
 * title-and-version header line. BSD-3 comes before BSD-2, which it contains.
 */
const PHRASES: readonly (readonly [LicenseId, readonly string[]])[] = [
  [
    "AGPL-3.0",
    ["gnu affero general public license version 3, 19 november 2007"],
  ],
  ["LGPL-3.0", ["gnu lesser general public license version 3, 29 june 2007"]],
  [
    "LGPL-2.1",
    ["gnu lesser general public license version 2.1, february 1999"],
  ],
  ["GPL-3.0", ["gnu general public license version 3, 29 june 2007"]],
  ["GPL-2.0", ["gnu general public license version 2, june 1991"]],
  ["CC0-1.0", ["cc0 1.0 universal"]],
  ["Apache-2.0", ["apache license version 2.0, january 2004"]],
  ["MPL-2.0", ["mozilla public license version 2.0"]],
  [
    "MIT",
    [
      "permission is hereby granted, free of charge, to any person obtaining a copy",
    ],
  ],
  [
    "BSD-3-Clause",
    [
      "redistribution and use in source and binary forms",
      "neither the name of",
    ],
  ],
  ["BSD-2-Clause", ["redistribution and use in source and binary forms"]],
  [
    "Unlicense",
    ["this is free and unencumbered software released into the public domain"],
  ],
  [
    "ISC",
    [
      "distribute this software for any purpose with or without fee is hereby granted",
    ],
  ],
];

/** Detects a LICENSE file's license from its text. null if it isn't recognized. */
export function detectLicense(text: string): LicenseId | null {
  const normalized = text.toLowerCase().replace(/\s+/g, " ");
  for (const [id, phrases] of PHRASES) {
    if (phrases.every((p) => normalized.includes(p))) return id;
  }
  return null;
}

type CodeJsonLicenseName =
  CMSCodeJSON["permissions"]["licenses"][number]["name"];

/**
 * What each code.json license name means. The CMS schema only allows these
 * names, so a name like "CC0 1.0 Universal" fails `codejson.valid` before it
 * gets here. "Other" covers recognized licenses the schema has no name for.
 */
const CODEJSON_NAMES: Record<CodeJsonLicenseName, LicenseId | "Other" | null> =
  {
    "CC0-1.0": "CC0-1.0",
    "Apache-2.0": "Apache-2.0",
    MIT: "MIT",
    "MPL-2.0": "MPL-2.0",
    "GPL-2.0-only": "GPL-2.0",
    // "or later" is stated in each file's notice, not in the license text.
    "GPL-3.0-only": "GPL-3.0",
    "GPL-3.0-or-later": "GPL-3.0",
    "LGPL-2.1-only": "LGPL-2.1",
    "LGPL-3.0-only": "LGPL-3.0",
    "BSD-2-Clause": "BSD-2-Clause",
    "BSD-3-Clause": "BSD-3-Clause",
    // outbounder doesn't detect EPL-2.0, so this never matches a LICENSE file.
    "EPL-2.0": null,
    Other: "Other",
    None: null,
  };

/** Recognized licenses that code.json can only list as "Other". */
const NEEDS_OTHER = new Set<LicenseId>(["AGPL-3.0", "Unlicense", "ISC"]);

/** Whether a code.json license name describes the detected license. */
export function codeJsonNameMatches(
  name: CodeJsonLicenseName,
  detected: LicenseId,
): boolean {
  const meaning = CODEJSON_NAMES[name];
  return (
    meaning === detected || (meaning === "Other" && NEEDS_OTHER.has(detected))
  );
}
