import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { XMLParser } from 'fast-xml-parser';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = join(root, '.test-dist');
const site = 'https://jiapuliu.github.io';
const draft = join(root, 'src/content/blog/zz-test-draft-fixture.md');
const draftMarker = 'DRAFT_FIXTURE_MARKER';

const read = (path: string) => readFileSync(join(outDir, path), 'utf8');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

before(() => {
  rmSync(outDir, { recursive: true, force: true });
  writeFileSync(
    draft,
    `---\ntitle: ${draftMarker}\ndescription: ${draftMarker}\npubDate: 2099-01-01\ntags: [draft-only-tag]\ndraft: true\n---\n\n${draftMarker}\n`,
  );
  try {
    execFileSync(process.execPath, [join(root, 'node_modules/astro/bin/astro.mjs'), 'build', '--force', '--outDir', outDir], {
      cwd: root,
      stdio: 'pipe',
    });
  } finally {
    rmSync(draft, { force: true });
  }
});

after(() => rmSync(outDir, { recursive: true, force: true }));

test('key routes are generated', () => {
  for (const path of [
    'index.html',
    'blog/index.html',
    'blog/writing-a-new-post/index.html',
    'blog/typography-showcase/index.html',
    'tags/index.html',
    'tags/写作/index.html',
    '404.html',
    'rss.xml',
    'sitemap-index.xml',
    'sitemap-0.xml',
    'robots.txt',
  ]) {
    assert.ok(existsSync(join(outDir, path)), `missing ${path}`);
  }
});

test('drafts leave no trace in the production build', () => {
  assert.equal(existsSync(join(outDir, 'blog/zz-test-draft-fixture')), false);
  assert.equal(existsSync(join(outDir, 'tags/draft-only-tag')), false);
  for (const file of walk(outDir).filter((f) => /\.(html|xml)$/.test(f))) {
    const content = readFileSync(file, 'utf8');
    assert.ok(!content.includes(draftMarker), `draft content leaked into ${file}`);
    assert.ok(!content.includes('draft-only-tag'), `draft tag leaked into ${file}`);
  }
});

test('RSS is well-formed and lists published posts newest first', () => {
  const xml = read('rss.xml');
  const { channel } = new XMLParser().parse(xml, true).rss;
  assert.ok(channel.title);
  assert.deepEqual(
    channel.item.map((item: { link: string }) => item.link),
    [`${site}/blog/writing-a-new-post/`, `${site}/blog/typography-showcase/`],
  );
});

test('sitemap is well-formed and omits the 404 page', () => {
  const xml = read('sitemap-0.xml');
  new XMLParser().parse(xml, true); // second argument: throw on malformed XML
  assert.ok(xml.includes(`<loc>${site}/blog/writing-a-new-post/</loc>`));
  assert.ok(!xml.includes('404'));
});

test('every page has language, title, description, canonical and Open Graph tags', () => {
  for (const file of walk(outDir).filter((f) => f.endsWith('.html'))) {
    const html = readFileSync(file, 'utf8');
    const name = relative(outDir, file);
    for (const pattern of [
      /<html[^>]+lang="zh-CN"/,
      /<title>[^<]+<\/title>/,
      /<meta name="description" content="[^"]+"/,
      /<meta property="og:title" content="[^"]+"/,
      /<meta property="og:image" content="https:\/\/jiapuliu\.github\.io\/[^"]+"/,
      /<meta name="viewport"/,
    ]) {
      assert.match(html, pattern, `${name} is missing ${pattern}`);
    }
    if (name !== '404.html') assert.match(html, /<link rel="canonical" href="https:\/\/jiapuliu\.github\.io\//, name);
  }
});

test('article page shows dates, reading time, tags, navigation and themed highlighting', () => {
  const html = read('blog/typography-showcase/index.html');
  assert.match(html, /<time datetime="\d{4}-\d{2}-\d{2}/);
  assert.match(html, /更新于/);
  assert.match(html, /约 \d+ 分钟/);
  assert.match(html, /href="\/tags\/[^"]+\/"/);
  assert.match(html, /下一篇/);
  assert.match(html, /class="astro-code[^"]*"/);
  assert.match(html, /light-dark\(/);
  assert.match(html, /<meta property="og:type" content="article"/);
  assert.match(read('blog/writing-a-new-post/index.html'), /上一篇/);
});

test('internal links, assets and anchors all resolve', () => {
  const pages = walk(outDir).filter((f) => f.endsWith('.html'));
  let checked = 0;
  for (const page of pages) {
    const html = readFileSync(page, 'utf8');
    const pageUrl = new URL(relative(outDir, page).replace(/index\.html$/, ''), `${site}/`);
    for (const [, raw] of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
      const url = new URL(raw.replaceAll('&amp;', '&'), pageUrl);
      if (url.origin !== site) continue;
      let target = join(outDir, decodeURIComponent(url.pathname));
      if (url.pathname.endsWith('/')) target = join(target, 'index.html');
      assert.ok(existsSync(target) && statSync(target).isFile(), `${pageUrl.pathname}: broken link ${raw}`);
      if (url.hash) {
        const id = decodeURIComponent(url.hash.slice(1));
        assert.ok(readFileSync(target, 'utf8').includes(`id="${id}"`), `${pageUrl.pathname}: missing anchor ${raw}`);
      }
      checked += 1;
    }
  }
  assert.ok(checked > 20, `only ${checked} internal links checked`);
});
