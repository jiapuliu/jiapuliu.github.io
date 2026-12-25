import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adjacentPosts, collectTags, formatDate, readingMinutes, selectPosts } from '../src/lib/posts.ts';

const post = (id: string, date: string, extra: { draft?: boolean; tags?: string[] } = {}) => ({
  id,
  data: { title: id, pubDate: new Date(date), draft: extra.draft ?? false, tags: extra.tags ?? [] },
});

test('selectPosts orders newest first', () => {
  const result = selectPosts([post('old', '2025-01-01'), post('new', '2026-01-01')], false);
  assert.deepEqual(result.map((p) => p.id), ['new', 'old']);
});

test('selectPosts hides drafts unless they are included', () => {
  const posts = [post('a', '2026-01-01'), post('wip', '2026-02-01', { draft: true })];
  assert.deepEqual(selectPosts(posts, false).map((p) => p.id), ['a']);
  assert.deepEqual(selectPosts(posts, true).map((p) => p.id), ['wip', 'a']);
});

test('adjacentPosts returns the older post as previous and the newer as next', () => {
  const posts = selectPosts([post('a', '2024-01-01'), post('b', '2025-01-01'), post('c', '2026-01-01')], false);
  const middle = adjacentPosts(posts, 'b');
  assert.equal(middle.previous?.id, 'a');
  assert.equal(middle.next?.id, 'c');
  assert.equal(adjacentPosts(posts, 'a').previous, undefined);
  assert.equal(adjacentPosts(posts, 'c').next, undefined);
});

test('collectTags groups posts by tag', () => {
  const tags = collectTags([post('a', '2026-01-01', { tags: ['x', 'y'] }), post('b', '2025-01-01', { tags: ['x'] })]);
  assert.deepEqual(tags.map((t) => [t.tag, t.posts.map((p) => p.id)]), [
    ['x', ['a', 'b']],
    ['y', ['a']],
  ]);
});

test('collectTags rejects tags that differ only in letter case', () => {
  assert.throws(
    () => collectTags([post('a', '2026-01-01', { tags: ['Astro'] }), post('b', '2025-01-01', { tags: ['astro'] })]),
    /Astro.*astro/,
  );
});

test('readingMinutes counts Chinese characters and English words', () => {
  assert.equal(readingMinutes(''), 1);
  assert.equal(readingMinutes('字'.repeat(1200)), 3);
  assert.equal(readingMinutes('word '.repeat(600)), 3);
  assert.equal(readingMinutes(`${'字'.repeat(400)} ${'word '.repeat(200)}`), 2);
});

test('readingMinutes ignores link targets and markup', () => {
  const markdown = `<Callout kind="note">\n[链接](https://example.com/${'very/long/'.repeat(300)})\n</Callout>`;
  assert.equal(readingMinutes(markdown), 1);
});

test('formatDate keeps the calendar day written in frontmatter', () => {
  assert.equal(formatDate(new Date('2026-03-01')), '2026年3月1日');
});
