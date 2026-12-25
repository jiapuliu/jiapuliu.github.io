import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adjacentPosts, displayDate, formatTags, joinBase, sortPosts } from '../src/lib/posts.ts';
import { postSchema } from '../src/lib/schema.ts';
import { activeIndex, buildToc } from '../src/lib/toc.ts';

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

test('tags display as bulleted words', () => {
  assert.equal(formatTags(['VLAN', 'Firewall']), '•VLAN •Firewall');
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
});

test('schema defaults cover size to 1200x600', () => {
  const data = postSchema.parse(valid);
  assert.deepEqual([data.cover.width, data.cover.height], [1200, 600]);
});

test('schema accepts an unquoted YAML date', () => {
  assert.equal(postSchema.parse({ ...valid, date: new Date('2026-03-17') }).date, '2026-03-17');
});

test('schema rejects invalid frontmatter', () => {
  for (const [name, patch] of Object.entries({
    'empty title': { title: ' ' },
    'non-English title': { title: '网络' },
    'bad date': { date: '2026/03' },
    'month 13': { date: '2026-13' },
    'no tags': { tags: [] },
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

test('activeIndex picks the last heading above the 120px line', () => {
  assert.equal(activeIndex([300, 600], false), -1);
  assert.equal(activeIndex([120, 600], false), 0);
  assert.equal(activeIndex([-500, 90, 121], false), 1);
  assert.equal(activeIndex([-500, 300, 600], true), 2);
  assert.equal(activeIndex([], true), -1);
});
