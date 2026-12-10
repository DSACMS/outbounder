const countFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

/** Formats a count the same way on every machine, for example "1,284". */
export function formatCount(count: number): string {
  return countFormat.format(count);
}

/** A count with its noun, for example "1 commit" or "1,284 commits". */
export function counted(count: number, one: string, many: string): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}
