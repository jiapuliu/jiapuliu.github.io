import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const origin = 'https://jiapuliu.github.io';
const builds = [
  { base: '/', dir: join(root, '.test-dist/root') },
  { base: '/lab/', dir: join(root, '.test-dist/sub') },
];
const [{ dir: outDir }] = builds;
const slugs = readdirSync(join(root, 'src/content/writing')).map((f) => f.replace(/\.md$/, ''));

const read = (path: string) => readFileSync(join(outDir, path), 'utf8');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
const htmlFiles = (dir: string) => walk(dir).filter((f) => f.endsWith('.html'));
const scripts = (html: string) => html.match(/<script\b/gi)?.length ?? 0;

before(() => {
  rmSync(join(root, '.test-dist'), { recursive: true, force: true });
  for (const { base, dir } of builds) {
    execFileSync(process.execPath, [join(root, 'node_modules/astro/bin/astro.mjs'), 'build', '--force', '--outDir', dir], {
      cwd: root,
      env: { ...process.env, BASE_PATH: base },
      stdio: 'pipe',
    });
  }
});

after(() => rmSync(join(root, '.test-dist'), { recursive: true, force: true }));

test('the site has exactly the PRD routes', () => {
  assert.ok(slugs.length >= 2 && slugs.length <= 4);
  assert.deepEqual(
    htmlFiles(outDir).map((f) => relative(outDir, f)).sort(),
    ['404.html', 'about/index.html', 'index.html', ...slugs.map((s) => `writing/${s}/index.html`)].sort(),
  );
  assert.equal(existsSync(join(outDir, 'rss.xml')), false);
});

test('home, about and 404 ship zero scripts; only articles have the TOC script', () => {
  for (const page of ['index.html', 'about/index.html', '404.html']) assert.equal(scripts(read(page)), 0, page);
  for (const slug of slugs) assert.equal(scripts(read(`writing/${slug}/index.html`)), 1, slug);
});

test('home lists cards newest first, two eager covers then lazy, with dateless tags', () => {
  const cards = [...read('index.html').matchAll(/<article class="card"[\s\S]*?<\/article>/g)].map((m) => m[0]);
  assert.equal(cards.length, slugs.length);
  assert.deepEqual(
    cards.map((c) => c.match(/loading="(\w+)"/)![1]),
    cards.map((_, i) => (i < 2 ? 'eager' : 'lazy')),
  );
  const dates = cards.map((card) => {
    const slug = card.match(/href="\/writing\/([^/]+)\/"/)![1];
    assert.match(card, />(•[^•<]+ ?)+<\/p>/);
    assert.doesNotMatch(card, /\d{4}-\d{2}/);
    return readFileSync(join(root, `src/content/writing/${slug}.md`), 'utf8').match(/^date: '?([\d-]+)/m)![1];
  });
  assert.deepEqual(dates, [...dates].sort().reverse());
});

test('home header and footer carry the PRD copy', () => {
  const html = read('index.html');
  for (const text of [
    'Network &#38; Security · Red Team',
    '✺ Currently building home labs &#38; studying network security in Brisbane :)',
    'inbox@liujiapu.com',
    'Thank You!',
    'Additional links:',
    'Contact',
    'https://github.com/jiapuliu',
    'JiapuLiu© 2026',
  ]) {
    assert.ok(html.includes(text) || html.includes(text.replaceAll('&#38;', '&amp;')), text);
  }
});

test('every page is English with the tagline and social metadata', () => {
  for (const file of htmlFiles(outDir)) {
    const html = readFileSync(file, 'utf8');
    const name = relative(outDir, file);
    assert.doesNotMatch(html, /\p{Script=Han}/u, name);
    for (const pattern of [
      /<html lang="en"/,
      /<title>[^<]+<\/title>/,
      /<meta name="description" content="[^"]+"/,
      /property="og:title" content="[^"]+"/,
      /property="og:image" content="https:\/\/jiapuliu\.github\.io\/[^"]+\.png"/,
      /name="twitter:card" content="summary_large_image"/,
      /name="twitter:image" content="https:/,
      /fonts\.googleapis\.com\/css2\?[^"]*display=swap/,
      /Your true origins lie hidden in the days no one saw\./,
    ]) {
      assert.match(html, pattern, `${name} is missing ${pattern}`);
    }
  }
});

test('article has date line, cover, TOC, uncoloured code and adjacent navigation', () => {
  const pages = slugs.map((slug) => read(`writing/${slug}/index.html`));
  for (const html of pages) {
    assert.match(html, /\d{4}-\d{2}<\/time> · •/);
    assert.equal(html.match(/<img\b/g)?.length, 1);
    assert.match(html, /ON THIS PAGE/i);
    assert.match(html, /<pre><code/);
    assert.doesNotMatch(html, /astro-code|<span style="color/);
    assert.doesNotMatch(html, /Thank You!|Additional links/);
    assert.match(html, /← Jiapu Liu/);
  }
  assert.ok(pages.some((html) => /rel="prev"/.test(html)) && pages.some((html) => /rel="next"/.test(html)));
});

for (const { base, dir } of builds) {
  test(`links, assets and anchors resolve under base ${base}`, () => {
    let checked = 0;
    for (const page of htmlFiles(dir)) {
      const pageUrl = new URL(base + relative(dir, page).replace(/index\.html$/, ''), origin);
      for (const [, raw] of readFileSync(page, 'utf8').matchAll(/\s(?:href|src)="([^"]*)"/g)) {
        const url = new URL(raw.replaceAll('&amp;', '&').replaceAll('&#38;', '&'), pageUrl);
        if (url.origin !== origin) continue;
        assert.ok(url.pathname.startsWith(base), `${pageUrl.pathname}: ${raw} escapes base ${base}`);
        let target = join(dir, decodeURIComponent(url.pathname.slice(base.length)));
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
}
