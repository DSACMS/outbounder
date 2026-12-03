import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  generateReportSchema,
  SCHEMA_PATH,
} from "../../scripts/gen-report-schema.ts";

describe("schema/report.schema.json", () => {
  it("matches the zod schema (run `npm run gen-schema` if this fails)", () => {
    expect(readFileSync(SCHEMA_PATH, "utf8")).toBe(generateReportSchema());
  });

  it("is a strict JSON Schema for outbounder-report/v1", () => {
    const schema = JSON.parse(generateReportSchema()) as {
      additionalProperties: boolean;
      properties: { schema: { const: string } };
    };
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.schema.const).toBe("outbounder-report/v1");
  });
});
