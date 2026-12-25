// Pure functions only (no astro: imports) so `node --test` can load this file directly.

export interface PostLike {
  id: string;
  data: { pubDate: Date; draft: boolean; tags: string[] };
}

/** Newest first; drafts are dropped unless `includeDrafts`. */
export function selectPosts<T extends PostLike>(posts: T[], includeDrafts: boolean): T[] {
  return posts
    .filter((post) => includeDrafts || !post.data.draft)
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf() || a.id.localeCompare(b.id));
}

/** `posts` must be newest first. "previous" is the older post, "next" the newer one. */
export function adjacentPosts<T extends PostLike>(posts: T[], id: string): { previous?: T; next?: T } {
  const index = posts.findIndex((post) => post.id === id);
  if (index === -1) return {};
  return { previous: posts[index + 1], next: posts[index - 1] };
}

export function collectTags<T extends PostLike>(posts: T[]): { tag: string; posts: T[] }[] {
  const tags = new Map<string, T[]>();
  const spellings = new Map<string, string>();
  for (const post of posts) {
    for (const tag of new Set(post.data.tags)) {
      // "Astro" and "astro" would produce two URLs that collide on case-insensitive filesystems.
      const seen = spellings.get(tag.toLowerCase());
      if (seen !== undefined && seen !== tag) {
        throw new Error(`Tags differ only in letter case: "${seen}" and "${tag}" (post "${post.id}")`);
      }
      spellings.set(tag.toLowerCase(), tag);
      tags.set(tag, [...(tags.get(tag) ?? []), post]);
    }
  }
  return [...tags]
    .map(([tag, tagged]) => ({ tag, posts: tagged }))
    .sort((a, b) => b.posts.length - a.posts.length || a.tag.localeCompare(b.tag, 'zh-CN'));
}

export const tagPath = (tag: string) => `/tags/${encodeURIComponent(tag)}/`;
export const postPath = (id: string) => `/blog/${id}/`;

/** Roughly 400 Chinese characters or 200 other words per minute. */
export function readingMinutes(markdown: string): number {
  const text = markdown
    .replace(/^(?:import|export)\s.*$/gm, ' ')
    .replace(/\]\([^)]*\)/g, '] ')
    .replace(/<[^>]*>/g, ' ');
  const han = text.match(/\p{Script=Han}/gu)?.length ?? 0;
  const words = text.replace(/\p{Script=Han}/gu, ' ').match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
  return Math.max(1, Math.ceil(han / 400 + words / 200));
}

// Frontmatter dates like 2026-03-01 parse as UTC midnight, so format in UTC.
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeZone: 'UTC' });
export const formatDate = (date: Date) => dateFormat.format(date);
