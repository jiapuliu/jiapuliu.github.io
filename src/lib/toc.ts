// Shared by the server render and the client script; keep it free of astro: and DOM imports.

export interface Heading {
  depth: number;
  slug: string;
  text: string;
}

export interface TocNode extends Heading {
  children: TocNode[];
}

/** Nests h2–h4 under the nearest shallower heading, skipping any that cannot be linked to. */
export function buildToc(headings: Heading[]): TocNode[] {
  const roots: TocNode[] = [];
  const stack: TocNode[] = [];
  for (const { depth, slug, text } of headings) {
    if (depth < 2 || depth > 4 || !slug || !text.trim()) continue;
    const node: TocNode = { depth, slug, text, children: [] };
    while (stack.length && stack[stack.length - 1]!.depth >= depth) stack.pop();
    (stack[stack.length - 1]?.children ?? roots).push(node);
    stack.push(node);
  }
  return roots;
}

export function decodeHash(hash: string): string {
  const raw = hash.replace(/^#/, '');
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export const SPY_OFFSET = 120;

/**
 * Index of the current section given each heading's viewport top, or -1 before the first one.
 * At the bottom of the page the last section wins, even if it never reaches the line.
 */
export function activeIndex(tops: number[], atBottom: boolean): number {
  if (atBottom) return tops.length - 1;
  return tops.findLastIndex((top) => top <= SPY_OFFSET);
}
