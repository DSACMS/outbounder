const countFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

/** Formats a count the same way on every machine, for example "1,284". */
export function formatCount(count: number): string {
  return countFormat.format(count);
}
