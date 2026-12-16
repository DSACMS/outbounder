import { styleText } from "node:util";
import { formatCount } from "../core/format.ts";
import type { Report } from "../core/types.ts";
import { STATUS_ICONS } from "./checklist.ts";

const MAX_BLOCKING = 10;

/** The short summary printed after a run. */
export function renderTerminal(
  report: Report,
  outputs: { paths: readonly string[]; warnings: readonly string[] },
  color: boolean,
): string {
  // The caller decides about color (TTY and NO_COLOR), so styleText
  // mustn't second-guess it from process.stdout.
  const style = (format: Parameters<typeof styleText>[0], text: string) =>
    color ? styleText(format, text, { validateStream: false }) : text;
  const { summary } = report;
  const lines: string[] = [];

  if (summary.result === "clear") {
    lines.push(style(["bold", "green"], "Clear: every blocking check passes."));
  } else {
    const what = summary.blocking === 1 ? "check isn't" : "checks aren't";
    lines.push(
      style(
        ["bold", "red"],
        `Blocked: ${formatCount(summary.blocking)} blocking ${what} passing.`,
      ),
    );
  }
  lines.push(
    `Checks: ${formatCount(summary.pass)} pass, ${formatCount(summary.fail)} fail, ${formatCount(summary.needsPerson)} need a person, ${formatCount(summary.couldntCheck)} couldn't check`,
  );
  const { applied, suggested, stale } = report.decisions;
  if (applied.length + suggested.length + stale.length > 0) {
    lines.push(
      `Decisions: ${formatCount(applied.length)} applied, ${formatCount(suggested.length)} waiting for a person to confirm, ${formatCount(stale.length)} matching nothing`,
    );
  }

  const blocking = report.checks.filter(
    (c) => c.level === "blocking" && c.status !== "pass",
  );
  if (blocking.length > 0) {
    lines.push("", "Blocking:");
    for (const check of blocking.slice(0, MAX_BLOCKING)) {
      lines.push(
        `  ${STATUS_ICONS[check.status]} ${check.title} (${check.id})`,
      );
    }
    if (blocking.length > MAX_BLOCKING) {
      lines.push(
        `  …and ${formatCount(blocking.length - MAX_BLOCKING)} more. The checklist lists them all.`,
      );
    }
  }
  if (report.remediation !== null) {
    lines.push("", `Suggested fix plan: ${report.remediation.headline}`);
  }
  if (report.notCovered.length > 0) {
    lines.push(
      "",
      `This version doesn't check ${formatCount(report.notCovered.length)} parts of the checklist yet. The checklist lists them for a person to fill in.`,
    );
  }
  for (const warning of outputs.warnings) {
    lines.push("", style("yellow", `Warning: ${warning}`));
  }

  lines.push("", ...outputs.paths.map((path) => `Wrote ${path}`), "");
  lines.push(
    summary.result === "clear"
      ? "Exit code 0: clear. Nothing is blocking."
      : "Exit code 1: blocked. Fix the blocking items, then run outbounder again.",
  );
  return `${lines.join("\n")}\n`;
}
