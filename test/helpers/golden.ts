import { mkdir, readFile, writeFile } from "node:fs/promises";
import { expect } from "vitest";

/** Compares with test/golden/NAME, or rewrites it when UPDATE_GOLDEN=1. */
export async function expectGolden(
  name: string,
  actual: string,
): Promise<void> {
  const url = new URL(`../golden/${name}`, import.meta.url);
  if (process.env.UPDATE_GOLDEN === "1") {
    await mkdir(new URL(".", url), { recursive: true });
    await writeFile(url, actual);
    return;
  }
  expect(actual).toBe(await readFile(url, "utf8"));
}
