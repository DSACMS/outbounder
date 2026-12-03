import { describe, expect, it } from "vitest";
import {
  canonicalJson,
  fingerprintReport,
  sha256Hex,
} from "../../src/core/canonical.ts";

describe("canonicalJson", () => {
  it("sorts keys at every level and keeps array order", () => {
    expect(canonicalJson({ b: 1, a: { d: [3, 1, 2], c: null } })).toBe(
      '{"a":{"c":null,"d":[3,1,2]},"b":1}',
    );
  });

  it("sorts integer-like keys as strings, unlike JSON.stringify", () => {
    const value = { b: 1, "10": 2, "9": 3, a: 4 };
    expect(canonicalJson(value)).toBe('{"10":2,"9":3,"a":4,"b":1}');
    expect(JSON.stringify(value)).toBe('{"9":3,"10":2,"b":1,"a":4}');
  });

  it("escapes strings the same way JSON does", () => {
    expect(canonicalJson({ s: 'quote " and \n and é' })).toBe(
      '{"s":"quote \\" and \\n and é"}',
    );
  });

  it("writes an indented form with sorted keys", () => {
    expect(canonicalJson({ b: [1, {}], a: [] }, 2)).toBe(
      '{\n  "a": [],\n  "b": [\n    1,\n    {}\n  ]\n}',
    );
  });

  it("refuses values that can't round-trip", () => {
    expect(() => canonicalJson({ a: undefined })).toThrow(/\$\.a/);
    expect(() => canonicalJson([Number.NaN])).toThrow(/\$\[0\]/);
    expect(() => canonicalJson(Infinity)).toThrow();
    expect(() => canonicalJson(new Map())).toThrow(/non-plain/);
  });
});

describe("sha256Hex", () => {
  it("hashes UTF-8 text", () => {
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("fingerprintReport", () => {
  const report = {
    schema: "outbounder-report/v1",
    summary: { result: "blocked", fail: 1 },
    checks: [{ id: "a", status: "fail" }],
    fingerprint: "sha256:ignored",
  };

  it("doesn't change when key order changes", () => {
    const reordered = {
      fingerprint: "sha256:ignored",
      checks: [{ status: "fail", id: "a" }],
      summary: { fail: 1, result: "blocked" },
      schema: "outbounder-report/v1",
    };
    expect(fingerprintReport(reordered)).toBe(fingerprintReport(report));
  });

  it("ignores the existing fingerprint field", () => {
    expect(fingerprintReport({ ...report, fingerprint: "sha256:other" })).toBe(
      fingerprintReport(report),
    );
    const withoutFingerprint: Partial<typeof report> = { ...report };
    delete withoutFingerprint.fingerprint;
    expect(fingerprintReport(withoutFingerprint)).toBe(
      fingerprintReport(report),
    );
  });

  it("changes when a status changes", () => {
    const changed = { ...report, checks: [{ id: "a", status: "pass" }] };
    expect(fingerprintReport(changed)).not.toBe(fingerprintReport(report));
  });

  it("has the sha256: prefix and 64 hex characters", () => {
    expect(fingerprintReport(report)).toMatch(/^sha256:[0-9a-f]{64}$/);
  });
});
