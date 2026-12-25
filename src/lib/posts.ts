// Pure functions only (no astro: imports) so `node --test` can load this file directly.

export interface PostLike {
  id: string;
  data: { date: string };
}

// Code point order, unlike localeCompare, is the same on every machine.
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Newest first, then slug A→Z so equal dates have a stable order. */
export function sortPosts<T extends PostLike>(posts: T[]): T[] {
  return [...posts].sort((a, b) => compare(b.data.date, a.data.date) || compare(a.id, b.id));
}

/** `posts` must be newest first. "previous" is the older post, "next" the newer one. */
export function adjacentPosts<T extends PostLike>(posts: T[], id: string): { previous?: T; next?: T } {
  const index = posts.findIndex((post) => post.id === id);
  if (index === -1) return {};
  return { previous: posts[index + 1], next: posts[index - 1] };
}

export const displayDate = (date: string) => date.slice(0, 7);

/** Full date for machines; a bare month means its first day. */
export const isoDate = (date: string) => (date.length === 7 ? `${date}-01` : date);

/** Keeps a multi-word tag on one line. */
export const tagLabel = (tag: string) => tag.replaceAll(' ', '\u00A0');

/** 200 words a minute, code included. */
export const readingMinutes = (markdown: string) =>
  Math.max(1, Math.ceil((markdown.match(/[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu)?.length ?? 0) / 200));

/** Prefixes a root-relative path with the deployment base ("/" or "/repo/"); absolute URLs pass through. */
export const joinBase = (base: string, path: string) =>
  /^https?:\/\//.test(path) ? path : `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
