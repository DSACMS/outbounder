// Writes schema/report.schema.json from the zod schema in src/core/report.ts.
// Run it with `npm run gen-schema` after changing the report contract.

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { canonicalJson } from "../src/core/canonical.ts";
import { reportSchema } from "../src/core/report.ts";

export const SCHEMA_PATH = fileURLToPath(
  new URL("../schema/report.schema.json", import.meta.url),
);

/** The JSON Schema text, with sorted keys, 2-space indent and a final newline. */
export function generateReportSchema(): string {
  return `${canonicalJson(z.toJSONSchema(reportSchema), 2)}\n`;
}

if (import.meta.main) {
  writeFileSync(SCHEMA_PATH, generateReportSchema());
  console.log("Wrote schema/report.schema.json.");
}
