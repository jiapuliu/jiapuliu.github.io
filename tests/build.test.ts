import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { after, before, test } from 'node:test';
import { buildSite, fixture, repoPosts, testDist, type Posts } from './site.ts';

const origin = 'https://jiapuliu.github.io';
const long = fixture('long-article');
const dated = (date: string) => long.replace(/^date:.*$/m, `date: ${date}`);
// Listed out of order; the comments give the expected position.
const many: Posts = {
  'b-post': dated('"2026-03"'), // 3
  'a-post': dated('2026-03'), // 2
  newest: dated('2026-11-02'), // 1
  oldest: fixture('short-article'), // 6
  quoted: dated("'2026-02-28'"), // 4
  'long-article': long, // 5
};
const order = ['newest', 'a-post', 'b-post', 'quoted', 'long-article', 'oldest'];

const builds: Record<string, { posts: Posts; base: string; dir: string }> = {
  none: { posts: {}, base: '/', dir: '' },
  one: { posts: { only: long }, base: '/', dir: '' },
  many: { posts: many, base: '/', dir: '' },
  'sub-path': { posts: many, base: '/lab/', dir: '' },
  repository: { posts: repoPosts(), base: '/', dir: '' },
};

const read = (build: string, path: string) => readFileSync(join(builds[build]!.dir, path), 'utf8');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
const htmlFiles = (dir: string) => walk(dir).filter((f) => f.endsWith('.html'));
const scripts = (html: string) => html.match(/<script\b/gi)?.length ?? 0;
const textOf = (html: string) =>
  html.replace(/<[^>]*>/g, '').replaceAll('&#38;', '&').replaceAll('&amp;', '&').replace(/[ \t\n]+/g, ' ');

before(async () => {
  rmSync(testDist, { recursive: true, force: true });
  await Promise.all(
    Object.entries(builds).map(async ([name, build]) => {
      build.dir = await buildSite(name, build.posts, build.base);
    }),
  );
});

after(() => rmSync(testDist, { recursive: true, force: true }));

for (const [name, build] of Object.entries(builds)) {
  test(`${name}: exactly the expected pages, with scripts only on articles`, () => {
    const pages = htmlFiles(build.dir).map((f) => relative(build.dir, f)).sort();
    const articles = Object.keys(build.posts).map((slug) => `writing/${slug}/index.html`);
    assert.deepEqual(pages, ['404.html', 'about/index.html', 'index.html', ...articles].sort());
    for (const page of pages) assert.equal(scripts(read(name, page)), articles.includes(page) ? 1 : 0, page);
  });

  test(`${name}: every page is English with landmarks, tagline and absolute social metadata`, () => {
    for (const file of htmlFiles(build.dir)) {
      const html = readFileSync(file, 'utf8');
      const page = relative(build.dir, file);
      assert.doesNotMatch(html, /\p{Script=Han}/u, page);
      const root = `${origin}${build.base}`;
      for (const pattern of [
        /<html lang="en"/,
        /<title>[^<]+<\/title>/,
        /<meta name="description" content="[^"]+"/,
        /property="og:title" content="[^"]+"/,
        /name="twitter:card" content="summary_large_image"/,
        /fonts\.googleapis\.com\/css2\?[^"]*display=swap/,
        /<footer[^>]*>(?:(?!<\/footer>)[\s\S])*Your true origins lie hidden in the days no one saw\./,
        /<main\b/,
        />Skip to content</,
        new RegExp(`property="og:url" content="${root}`),
        new RegExp(`property="og:image" content="${root}[^"]+\\.png"`),
        new RegExp(`name="twitter:image" content="${root}[^"]+\\.png"`),
        new RegExp(`type="application/rss\\+xml"[^>]*href="${build.base}rss\\.xml"`),
      ]) {
        assert.match(html, pattern, `${page} is missing ${pattern}`);
      }
    }
  });

  test(`${name}: no page repeats an id`, () => {
    for (const file of htmlFiles(build.dir)) {
      const ids = [...readFileSync(file, 'utf8').matchAll(/\sid="([^"]*)"/g)].map((m) => m[1]);
      assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], relative(build.dir, file));
    }
  });

  test(`${name}: links, assets and anchors resolve under ${build.base}`, () => {
    for (const page of htmlFiles(build.dir)) {
      const pageUrl = new URL(build.base + relative(build.dir, page).replace(/index\.html$/, ''), origin);
      for (const [, raw] of readFileSync(page, 'utf8').matchAll(/\s(?:href|src)="([^"]*)"/g)) {
        const url = new URL(raw!.replaceAll('&amp;', '&').replaceAll('&#38;', '&'), pageUrl);
        if (url.origin !== origin) continue;
        assert.ok(url.pathname.startsWith(build.base), `${pageUrl.pathname}: ${raw} escapes ${build.base}`);
        let target = join(build.dir, decodeURIComponent(url.pathname.slice(build.base.length)));
        if (url.pathname.endsWith('/')) target = join(target, 'index.html');
        assert.ok(existsSync(target) && statSync(target).isFile(), `${pageUrl.pathname}: broken link ${raw}`);
        if (url.hash) {
          const id = decodeURIComponent(url.hash.slice(1));
          assert.ok(readFileSync(target, 'utf8').includes(`id="${id}"`), `${pageUrl.pathname}: missing anchor ${raw}`);
        }
      }
    }
  });

  test(`${name}: sitemap, robots.txt and RSS use the deployed address`, () => {
    const root = `${origin}${build.base}`;
    const sitemap = read(name, 'sitemap-0.xml');
    const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!).sort();
    const articles = Object.keys(build.posts).map((slug) => `${root}writing/${slug}/`);
    assert.deepEqual(locations, [root, `${root}about/`, ...articles].sort());
    assert.ok(!sitemap.includes('404'));
    assert.ok(read(name, 'sitemap-index.xml').includes(`${root}sitemap-0.xml`));
    assert.match(read(name, 'robots.txt'), new RegExp(`^User-agent: \\*\\nAllow: /\\n\\nSitemap: ${root}sitemap-index\\.xml\\n$`));

    const rss = read(name, 'rss.xml');
    assert.match(rss, /^<\?xml/);
    assert.ok(rss.includes(`<link>${root}</link>`));
    const items = [...rss.matchAll(/<item>[\s\S]*?<link>([^<]+)<\/link>/g)].map((m) => m[1]!);
    assert.deepEqual([...items].sort(), articles.sort());
  });
}

test('no articles: the home page says so and keeps its footer', () => {
  const html = read('none', 'index.html');
  assert.match(html, /id="writing"[\s\S]*No notes published yet\./);
  assert.doesNotMatch(html, /class="card"/);
  assert.match(html, /Thank You!/);
  assert.doesNotMatch(read('many', 'index.html'), /No notes published yet/);
});

test('home: cards newest first, two eager covers then lazy, tags without dates', () => {
  const cards = [...read('many', 'index.html').matchAll(/<article class="card"[\s\S]*?<\/article>/g)].map((m) => m[0]);
  assert.deepEqual(cards.map((c) => c.match(/href="\/writing\/([^/]+)\/"/)![1]), order);
  assert.deepEqual(cards.map((c) => c.match(/loading="(\w+)"/)![1]), ['eager', 'eager', 'lazy', 'lazy', 'lazy', 'lazy']);
  for (const card of cards) {
    assert.match(textOf(card), /•/);
    assert.doesNotMatch(card, /\d{4}-\d{2}/);
    assert.equal(card.match(/<a\b/g)!.length, 1);
    assert.match(card, /<h2[^>]*><a [^>]*>[^<]+<\/a><\/h2>/, 'only the title is the link text');
  }
  assert.match(textOf(cards[0]!), /•Red\u00A0Team •Fixture/);
});

test('home: header navigation and footer copy', () => {
  const text = textOf(read('many', 'index.html'));
  for (const expected of [
    'Network & Security · Red Team',
    '✺ Currently building home labs & studying network security in Brisbane :)',
    'About · GitHub · inbox@liujiapu.com',
    'Thank You!',
    'Additional links: About, Writing, RSS',
    'Contact',
    'JiapuLiu© 2026',
  ]) {
    assert.ok(text.includes(expected), expected);
  }
  assert.match(read('many', 'about/index.html'), /<a [^>]*aria-current="page"[^>]*>About<\/a>/);
});

test('decorative symbols are hidden from assistive technology', () => {
  for (const page of ['index.html', 'about/index.html', '404.html', 'writing/a-post/index.html']) {
    const exposed = read('many', page)
      .replace(/<head>[\s\S]*?<\/head>|<script[\s\S]*?<\/script>/g, '')
      .replace(/<(\w+)[^>]*aria-hidden="true"[^>]*>[^<]*<\/\1>/g, '');
    assert.doesNotMatch(exposed, /[✺•←→↑]/, page);
  }
});

test('article: metadata, reading time and closing links', () => {
  const html = read('many', 'writing/a-post/index.html');
  const text = textOf(html);
  assert.match(text, /2026-03 · \d+ min read · •Red\u00A0Team •Fixture/);
  assert.match(html, /property="article:published_time" content="2026-03-01"/);
  assert.match(html, /property="article:author" content="Jiapu Liu"/);
  assert.match(text, /← All notes · About · JiapuLiu© 2026/);
  assert.match(html, /<a [^>]*rel="prev"[^>]*href="\/writing\/b-post\/"|<a [^>]*href="\/writing\/b-post\/"[^>]*rel="prev"/);
  assert.match(html, /rel="next"/);
  assert.doesNotMatch(html, /Thank You!|Additional links/);
});

test('article: Markdown gains anchors, scrollable tables and focusable, uncoloured code', () => {
  const html = read('many', 'writing/a-post/index.html');
  assert.match(html, /<h2 id="address-plan">Address plan<a [^>]*href="#address-plan"[^>]*>/);
  assert.match(html, /<div class="table-scroll" tabindex="0" role="region" aria-label="Scrollable table"><table>/);
  assert.match(html, /<pre tabindex="0"><code/);
  assert.doesNotMatch(html, /astro-code|style="color/);
  assert.match(html, /class="toc-link[^>]*>Address plan<\/a>/, 'anchors do not leak into the table of contents');
  assert.doesNotMatch(html, />Copy</, 'no dead button without JavaScript');
});

test('RSS dates are RFC 822 and a bare month means its first day', () => {
  const rss = read('many', 'rss.xml');
  assert.match(rss, /<pubDate>Sun, 01 Mar 2026 00:00:00 GMT<\/pubDate>/);
  assert.match(rss, /<pubDate>Mon, 02 Nov 2026 00:00:00 GMT<\/pubDate>/);
});

test('an unquoted date that does not exist fails the build', async () => {
  const bad = dated('2026-02-31');
  await assert.rejects(buildSite('bad-date', { bad }), /date does not exist in the calendar/);
  await assert.rejects(buildSite('bad-date-bom', { bad: `\uFEFF${bad}` }), /date does not exist in the calendar/);
});
