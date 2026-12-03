import { createHash } from "node:crypto";
import { compareCodePoints } from "./sort.ts";

/**
 * Serializes a JSON value with every object's keys sorted by code point.
 * With no indent the output has no whitespace (the form that gets hashed).
 * With an indent it's the pretty form written to report.json.
 *
 * This doesn't use JSON.stringify for objects, because JSON.stringify puts
 * integer-like keys ("10") before all other keys whatever order you give.
 *
 * Throws on values JSON can't represent the same way twice: undefined,
 * NaN, Infinity, functions, and objects that aren't plain.
 */
export function canonicalJson(value: unknown, indent = 0): string {
  return serialize(value, indent, "", "$");
}

function serialize(
  value: unknown,
  indent: number,
  currentIndent: string,
  path: string,
): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "string":
      return JSON.stringify(value);
    case "number":
      if (!Number.isFinite(value)) {
        throw new Error(`Can't write ${String(value)} as JSON at ${path}.`);
      }
      return JSON.stringify(value);
    case "object":
      break;
    default:
      throw new Error(
        `Can't write a value of type ${typeof value} as JSON at ${path}.`,
      );
  }

  const innerIndent = currentIndent + " ".repeat(indent);
  const newline = indent > 0 ? "\n" : "";
  const join = (parts: string[], open: string, close: string): string =>
    parts.length === 0
      ? open + close
      : `${open}${newline}${parts.map((p) => innerIndent + p).join(`,${newline}`)}${newline}${currentIndent}${close}`;

  if (Array.isArray(value)) {
    const items = value.map((item: unknown, i) =>
      serialize(item, indent, innerIndent, `${path}[${i}]`),
    );
    return join(items, "[", "]");
  }

  const proto = Object.getPrototypeOf(value) as unknown;
  if (proto !== Object.prototype && proto !== null) {
    throw new Error(`Can't write a non-plain object as JSON at ${path}.`);
  }
  const record = value as Record<string, unknown>;
  const separator = indent > 0 ? ": " : ":";
  const entries = Object.keys(record)
    .sort(compareCodePoints)
    .map(
      (key) =>
        JSON.stringify(key) +
        separator +
        serialize(record[key], indent, innerIndent, `${path}.${key}`),
    );
  return join(entries, "{", "}");
}

/** Lowercase hex sha256 of a string (as UTF-8) or bytes. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * The report fingerprint: sha256 of the canonical JSON of the whole report
 * except its `fingerprint` field (BUILD_PLAN §5.5).
 */
export function fingerprintReport(report: object): string {
  const rest: Record<string, unknown> = { ...report };
  delete rest.fingerprint;
  return `sha256:${sha256Hex(canonicalJson(rest))}`;
}
