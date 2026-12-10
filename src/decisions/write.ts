import type { YAMLMap } from "yaml";
import { Document, isMap, isScalar, isSeq } from "yaml";
import { compareCodePoints } from "../core/sort.ts";
import type { DecisionEntry } from "../core/types.ts";
import type { LoadedDecisions } from "./load.ts";
import type { FileDecision } from "./schema.ts";
import { decisionKey, SECTIONS } from "./schema.ts";

/** An entry's fields as written in the file, in the order people read them. */
function fileFields({
  entry,
  confirmed,
}: FileDecision): Record<string, unknown> {
  const shared = { reason: entry.reason, by: entry.by, confirmed };
  switch (entry.kind) {
    case "false_positive":
      return entry.finding === null
        ? { rule: entry.rule, path: entry.path, ...shared }
        : { finding: entry.finding, ...shared };
    case "host":
      return { host: entry.host, decision: entry.decision, ...shared };
    case "override":
      return { check: entry.check, status: entry.status, ...shared };
  }
}

/**
 * Adds a decision to the file, or replaces the entry with the same key, and
 * returns the new file text. The yaml Document API keeps people's comments,
 * and each list stays sorted by key so diffs stay small.
 */
export function upsertDecision(
  loaded: LoadedDecisions | null,
  decision: FileDecision,
): string {
  const document = loaded?.document ?? new Document({ version: 1 });
  const section = SECTIONS[decision.entry.kind];
  if (!document.has(section)) document.set(section, document.createNode([]));
  const seq: unknown = document.get(section);
  // load.ts already checked that each section is a list of entries.
  if (!isSeq<YAMLMap>(seq)) {
    throw new Error(`Internal error: ${section} isn't a list.`);
  }
  // `hosts: []` is written in flow style; new entries go one per block.
  seq.flow = false;

  // load.ts validated the file, so the section's items line up with its entries.
  const keys = (loaded?.decisions ?? [])
    .filter(({ entry }) => entry.kind === decision.entry.kind)
    .map(({ entry }) => decisionKey(entry));
  const key = decisionKey(decision.entry);
  const fields = fileFields(decision);
  const index = keys.indexOf(key);
  const existing = seq.items[index];
  if (isMap(existing)) {
    // Changing values in place, rather than replacing the entry or its
    // nodes, keeps the comments on them.
    for (const [name, value] of Object.entries(fields)) {
      const node = existing.get(name, true);
      if (isScalar(node)) node.value = value;
      else existing.set(name, value);
    }
  } else {
    seq.items.push(document.createNode(fields));
    keys.push(key);
  }

  // yaml attaches a comment above the first entry to the list itself.
  // Move it onto that entry so it stays with it when the list is sorted.
  const [first] = seq.items;
  if (seq.commentBefore && isMap(first)) {
    first.commentBefore = [seq.commentBefore, first.commentBefore]
      .filter(Boolean)
      .join("\n");
    seq.commentBefore = null;
  }
  seq.items = seq.items
    .map((item, i) => ({ item, key: keys[i] ?? "" }))
    .sort((a, b) => compareCodePoints(a.key, b.key))
    .map(({ item }) => item);
  // lineWidth 0: long reasons stay on one line instead of folding.
  return document.toString({ lineWidth: 0 });
}

/** A one-line, plain description of a decision for the terminal. */
export function describeEntry(entry: DecisionEntry): string {
  switch (entry.kind) {
    case "false_positive":
      return entry.finding === null
        ? `false positive for rule ${entry.rule ?? ""} in ${entry.path ?? ""}`
        : `false positive ${entry.finding}`;
    case "host":
      return `host ${entry.host} is ${entry.decision}`;
    case "override":
      return `override ${entry.check} to ${entry.status}`;
  }
}
