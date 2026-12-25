import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adjacentPosts, displayDate, isoDate, joinBase, readingMinutes, sortPosts, tagLabel } from '../src/lib/posts.ts';
import { postSchema, rawDate } from '../src/lib/schema.ts';
import { activeIndex, buildToc, decodeHash } from '../src/lib/toc.ts';

const post = (id: string, date: string) => ({ id, data: { date } });
const valid = {
  title: 'VLANs',
  date: '2026-12',
  tags: ['VLAN'],
  summary: 'Summary.',
  cover: { src: '/covers/a.png', alt: 'Diagram' },
};

test('posts sort by date descending, then slug ascending', () => {
  const sorted = sortPosts([post('b', '2026-11'), post('z', '2025-01'), post('a', '2026-11'), post('c', '2026-11-05')]);
  assert.deepEqual(sorted.map((p) => p.id), ['c', 'a', 'b', 'z']);
});

test('dates display as YYYY-MM', () => {
  assert.equal(displayDate('2026-03-17'), '2026-03');
  assert.equal(displayDate('2026-03'), '2026-03');
});

test('slugs sort by code point, whatever the locale', () => {
  const sorted = sortPosts([post('a', '2026-01'), post('B', '2026-01'), post('a-b', '2026-01'), post('a1', '2026-01')]);
  assert.deepEqual(sorted.map((p) => p.id), ['B', 'a', 'a-b', 'a1']);
});

test('sorting no posts gives no posts', () => {
  assert.deepEqual(sortPosts([]), []);
  assert.deepEqual(adjacentPosts([], 'a'), {});
});

test('isoDate completes a month to its first day', () => {
  assert.equal(isoDate('2026-03'), '2026-03-01');
  assert.equal(isoDate('2026-03-17'), '2026-03-17');
});

test('multi-word tags never break across lines', () => {
  assert.equal(tagLabel('Red Team'), 'Red\u00A0Team');
});

test('reading time is 200 words a minute, rounded up, at least 1', () => {
  assert.equal(readingMinutes(''), 1);
  assert.equal(readingMinutes('word '.repeat(200)), 1);
  assert.equal(readingMinutes('word '.repeat(201)), 2);
  assert.equal(readingMinutes('| --- | --- |\n'.repeat(300)), 1);
});

test('adjacent posts: previous is older, next is newer', () => {
  const posts = sortPosts([post('a', '2024-01'), post('b', '2025-01'), post('c', '2026-01')]);
  assert.equal(adjacentPosts(posts, 'b').previous?.id, 'a');
  assert.equal(adjacentPosts(posts, 'b').next?.id, 'c');
  assert.equal(adjacentPosts(posts, 'c').next, undefined);
});

test('joinBase prefixes root paths for sub-path deployments', () => {
  assert.equal(joinBase('/', '/about/'), '/about/');
  assert.equal(joinBase('/lab', '/about/'), '/lab/about/');
  assert.equal(joinBase('/lab/', '/'), '/lab/');
  assert.equal(joinBase('/lab/', '/#writing'), '/lab/#writing');
  assert.equal(joinBase('/lab/', 'https://example.com/a.png'), 'https://example.com/a.png');
});

test('schema defaults cover size to 1200x600', () => {
  const data = postSchema.parse(valid);
  assert.deepEqual([data.cover.width, data.cover.height], [1200, 600]);
});

test('schema accepts an unquoted YAML date', () => {
  assert.equal(postSchema.parse({ ...valid, date: new Date('2026-03-17') }).date, '2026-03-17');
});

test('schema trims dates and accepts leap days', () => {
  assert.equal(postSchema.parse({ ...valid, date: ' 2026-03 ' }).date, '2026-03');
  assert.equal(postSchema.parse({ ...valid, date: '2028-02-29' }).date, '2028-02-29');
});

test('rawDate reads the date as written, before YAML can roll it over', () => {
  assert.equal(rawDate('---\ntitle: A\ndate: 2026-02-31\n---\ndate: 1999-01-01'), '2026-02-31');
  assert.equal(rawDate('---\r\ndate: "2026-03" # month\r\n---\r\n'), '2026-03');
  assert.equal(rawDate('---\ntitle: A\n---\ndate: 1999-01-01'), undefined);
  assert.equal(rawDate('\uFEFF---\ndate: 2026-02-31\n---\n'), '2026-02-31', 'with a byte order mark');
});

test('schema reports an invalid Date instead of throwing', () => {
  assert.equal(postSchema.safeParse({ ...valid, date: new Date('invalid') }).success, false);
});

test('schema rejects invalid frontmatter', () => {
  for (const [name, patch] of Object.entries({
    'empty title': { title: ' ' },
    'non-English title': { title: '网络' },
    'bad date': { date: '2026/03' },
    'month 13': { date: '2026-13' },
    '31 February': { date: '2026-02-31' },
    '31 April': { date: '2026-04-31' },
    '29 February outside a leap year': { date: '2026-02-29' },
    'no tags': { tags: [] },
    'non-English tag': { tags: ['防火墙'] },
    'non-English summary': { summary: '摘要' },
    'non-English cover alt': { cover: { src: '/a.png', alt: '图' } },
    'relative cover': { cover: { src: 'covers/a.png', alt: 'A' } },
    'protocol-relative cover': { cover: { src: '//example.com/a.png', alt: 'A' } },
    'SVG cover': { cover: { src: '/covers/a.svg', alt: 'A' } },
    'empty summary': { summary: '' },
    'missing cover alt': { cover: { src: '/a.png' } },
    'unknown field such as draft': { draft: true },
  })) {
    assert.equal(postSchema.safeParse({ ...valid, ...patch }).success, false, name);
  }
});

const heading = (depth: number, slug: string) => ({ depth, slug, text: slug });
type Node = ReturnType<typeof buildToc>[number];
const shape = (nodes: Node[]): unknown[] => nodes.map((n) => (n.children.length ? [n.slug, shape(n.children)] : n.slug));

test('buildToc nests h2-h4 and ignores other levels', () => {
  const tree = buildToc([1, 2, 3, 4, 5, 2].map((depth, i) => heading(depth, `s${i}`)));
  assert.deepEqual(shape(tree), [['s1', [['s2', ['s3']]]], 's5']);
});

test('buildToc attaches skipped levels to the nearest shallower heading', () => {
  const tree = buildToc([heading(3, 'orphan'), heading(2, 'a'), heading(4, 'deep'), heading(3, 'b')]);
  assert.deepEqual(shape(tree), ['orphan', ['a', ['deep', 'b']]]);
});

test('buildToc skips headings without text or id', () => {
  const tree = buildToc([{ depth: 2, slug: '', text: '' }, { depth: 2, slug: 'x', text: '  ' }, heading(2, 'a')]);
  assert.deepEqual(shape(tree), ['a']);
});

test('decodeHash decodes escapes and survives malformed ones', () => {
  assert.equal(decodeHash('#caf%C3%A9'), 'café');
  assert.equal(decodeHash('#100%'), '100%');
});

test('activeIndex picks the last heading above the 120px line', () => {
  assert.equal(activeIndex([300, 600], false), -1);
  assert.equal(activeIndex([120, 600], false), 0);
  assert.equal(activeIndex([-500, 90, 121], false), 1);
  assert.equal(activeIndex([-500, 300, 600], true), 2);
  assert.equal(activeIndex([], true), -1);
});
