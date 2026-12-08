import { describe, expect, it } from "vitest";
import type { LicenseId } from "../../src/codejson/license.ts";
import {
  codeJsonNameMatches,
  detectLicense,
} from "../../src/codejson/license.ts";

describe("detectLicense", () => {
  it.each<[string, LicenseId | null]>([
    ["Creative Commons Legal Code\n\nCC0 1.0\nUniversal", "CC0-1.0"],
    [
      "MIT License\nPermission is hereby granted, free of charge, to any person\nobtaining a copy",
      "MIT",
    ],
    ["Apache License\n  Version 2.0, January 2004", "Apache-2.0"],
    [
      "Redistribution and use in source and binary forms ... Neither the name of",
      "BSD-3-Clause",
    ],
    [
      "Redistribution and use in source and binary forms, with or without",
      "BSD-2-Clause",
    ],
    ["GNU GENERAL PUBLIC LICENSE\nVersion 2, June 1991", "GPL-2.0"],
    // GPL-3's text recommends the Lesser GPL, which mustn't make it the LGPL.
    [
      "GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007 ... use the GNU Lesser General Public License instead",
      "GPL-3.0",
    ],
    [
      "GNU LESSER GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007 ... the GNU General Public License",
      "LGPL-3.0",
    ],
    [
      "GNU LESSER GENERAL PUBLIC LICENSE\nVersion 2.1, February 1999",
      "LGPL-2.1",
    ],
    [
      "GNU AFFERO GENERAL PUBLIC LICENSE\nVersion 3, 19 November 2007",
      "AGPL-3.0",
    ],
    ["Mozilla Public License Version 2.0", "MPL-2.0"],
    [
      "This is free and unencumbered software released into the public domain.",
      "Unlicense",
    ],
    [
      "Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted",
      "ISC",
    ],
    ["# License\nAll rights reserved.", null],
  ])("detects %j", (text, expected) => {
    expect(detectLicense(text)).toBe(expected);
  });
});

describe("codeJsonNameMatches", () => {
  it.each<[Parameters<typeof codeJsonNameMatches>[0], LicenseId, boolean]>([
    ["CC0-1.0", "CC0-1.0", true],
    ["GPL-3.0-only", "GPL-3.0", true],
    ["GPL-3.0-or-later", "GPL-3.0", true],
    ["LGPL-2.1-only", "LGPL-2.1", true],
    ["Other", "ISC", true],
    ["Other", "MIT", false],
    ["None", "CC0-1.0", false],
    ["MIT", "CC0-1.0", false],
  ])("%s describes %s: %s", (name, detected, expected) => {
    expect(codeJsonNameMatches(name, detected)).toBe(expected);
  });
});
