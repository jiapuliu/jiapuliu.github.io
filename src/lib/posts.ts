// Pure functions only (no astro: imports) so `node --test` can load this file directly.

export interface PostLike {
  id: string;
  data: { date: string };
}

/** Newest first, then slug A→Z so equal dates have a stable order. */
export function sortPosts<T extends PostLike>(posts: T[]): T[] {
  return [...posts].sort((a, b) => b.data.date.localeCompare(a.data.date) || a.id.localeCompare(b.id));
}

/** `posts` must be newest first. "previous" is the older post, "next" the newer one. */
export function adjacentPosts<T extends PostLike>(posts: T[], id: string): { previous?: T; next?: T } {
  const index = posts.findIndex((post) => post.id === id);
  if (index === -1) return {};
  return { previous: posts[index + 1], next: posts[index - 1] };
}

export const displayDate = (date: string) => date.slice(0, 7);

export const formatTags = (tags: string[]) => tags.map((tag) => `•${tag}`).join(' ');

/** Prefixes a root-relative path with the deployment base ("/" or "/repo/"). */
export const joinBase = (base: string, path: string) => `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
