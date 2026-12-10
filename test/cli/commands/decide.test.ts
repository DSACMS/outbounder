import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { main } from "../../../src/cli/main.ts";

describe("outbounder decide", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "outbounder-decide-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function decide(file: string, ...args: string[]) {
    let out = "";
    let err = "";
    const io = {
      out: (text: string) => {
        out += text;
      },
      err: (text: string) => {
        err += text;
      },
      color: false,
    };
    const code = await main(
      ["decide", ...args, "--decisions", join(dir, file)],
      io,
    );
    return { code, out, err };
  }

  const WHO = ["--reason", "Checked by hand", "--by", "Jane Doe"];

  it("writes each kind of decision, creating the folder", async () => {
    const file = "new/decisions.yaml";
    for (const args of [
      ["false-positive", "history.secrets:r:a.ts:000000000000:1"],
      ["false-positive", "--rule", "r", "--path", "test/**"],
      ["host", "buildserver", "--internal"],
      ["override", "codejson.tags", "--status", "fail", "--suggest"],
    ]) {
      expect((await decide(file, ...args, ...WHO)).code).toBe(0);
    }
    const text = await readFile(join(dir, file), "utf8");
    expect(text).toContain("finding: history.secrets:r:a.ts:000000000000:1");
    expect(text).toContain("path: test/**");
    expect(text).toContain("decision: internal");
    expect(text).toContain("status: fail");
    expect(text).toContain("confirmed: false");
  });

  it.each([
    ["no reason", ["host", "a", "--public", "--by", "b"], "--reason"],
    [
      "an empty name",
      ["host", "a", "--public", "--reason", "r", "--by", " "],
      "--by can't be empty.",
    ],
    [
      "neither --public nor --internal",
      ["host", "a", ...WHO],
      "Add --public or --internal.",
    ],
    [
      "both --public and --internal",
      ["host", "a", "--public", "--internal", ...WHO],
      "cannot be used with",
    ],
    [
      "an unknown status",
      ["override", "c", "--status", "maybe", ...WHO],
      "Allowed choices are pass, fail.",
    ],
    [
      "a fingerprint and a rule",
      ["false-positive", "f", "--rule", "r", "--path", "p", ...WHO],
      "but not both",
    ],
    [
      "neither a fingerprint nor a rule",
      ["false-positive", ...WHO],
      "but not both",
    ],
    [
      "a rule without a path",
      ["false-positive", "--rule", "r", ...WHO],
      "--rule and --path go together.",
    ],
  ])("exits 2 for %s, without writing", async (_name, args, message) => {
    const result = await decide("unused.yaml", ...args);
    expect(result.code).toBe(2);
    expect(result.err).toContain(message);
    await expect(readFile(join(dir, "unused.yaml"))).rejects.toThrow();
  });

  it("exits 3 and leaves an invalid file alone", async () => {
    await writeFile(join(dir, "bad.yaml"), "version: 2\n");
    const result = await decide("bad.yaml", "host", "a", "--public", ...WHO);
    expect(result.code).toBe(3);
    expect(result.err).toContain("is invalid. Line 1: version must be 1.");
    expect(await readFile(join(dir, "bad.yaml"), "utf8")).toBe("version: 2\n");
  });
});
