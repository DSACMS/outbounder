// Marker comments around every block of the checklist the tool owns
// (BUILD_PLAN §5.7). Readers don't see them, and reruns replace only what's
// between them.

function begin(id: string): string {
  return `<!-- outbounder:begin ${id} -->`;
}

function end(id: string): string {
  return `<!-- outbounder:end ${id} -->`;
}

/** A block wrapped in its markers. Blank lines keep tables and lists apart from the comments. */
export function wrapBlock(id: string, body: string): string {
  return `${begin(id)}\n\n${body.trim()}\n\n${end(id)}`;
}

export function hasMarkers(text: string): boolean {
  return text.includes("<!-- outbounder:begin ");
}

/**
 * Replaces the body of each marked block. A block whose begin or end marker
 * is missing is left alone and reported in `missing`.
 */
export function replaceBlocks(
  text: string,
  blocks: ReadonlyMap<string, string>,
): { text: string; missing: string[] } {
  const missing: string[] = [];
  let result = text;
  for (const [id, body] of blocks) {
    const start = result.indexOf(begin(id));
    const stop = start === -1 ? -1 : result.indexOf(end(id), start);
    if (stop === -1) {
      missing.push(id);
      continue;
    }
    result =
      result.slice(0, start) +
      wrapBlock(id, body) +
      result.slice(stop + end(id).length);
  }
  return { text: result, missing };
}
