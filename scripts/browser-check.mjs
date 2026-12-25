// Layout, TOC and accessibility checks in headless Chrome. Run: npm run test:browser
// CHROME_PATH overrides the browser; SHOTS_DIR=<dir> also saves screenshots; ONLY=<text> filters checks.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { buildSite, fixture, repoPosts, testDist } from '../tests/site.ts';

const posts = { ...repoPosts(), 'long-article': fixture('long-article'), 'short-article': fixture('short-article') };
const [dist, emptyDist] = await Promise.all([buildSite('browser', posts), buildSite('browser-empty', {})]);
const LONG = '/writing/long-article/';
const SHORT = '/writing/short-article/';

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml' };
const serve = async (dir) => {
  const server = createServer((req, res) => {
    let file = join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    try {
      if (statSync(file).isDirectory()) file = join(file, 'index.html');
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
    } catch {
      res.writeHead(404, { 'content-type': types['.html'] }).end(readFileSync(join(dir, '404.html')));
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
};
const full = await serve(dist);
const empty = await serve(emptyDist);

const profile = mkdtempSync(join(tmpdir(), 'chrome-'));
const chrome = spawn(
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--hide-scrollbars', '--enable-smooth-scrolling', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
// If Chrome dies, everything waiting on it must fail instead of hanging.
const pending = new Map();
let closing = false;
const exited = new Promise((resolve) => chrome.on('exit', resolve));
const died = new Promise((_, reject) => {
  chrome.on('error', reject);
  chrome.on('exit', (code) => {
    if (closing) return;
    const error = new Error(`Chrome exited unexpectedly (code ${code})`);
    for (const { reject: fail } of pending.values()) fail(error);
    reject(error);
  });
});
died.catch(() => {});
const port = await Promise.race([
  died,
  new Promise((resolve) => {
    chrome.stderr.on('data', (data) => {
      const match = String(data).match(/ws:\/\/127\.0\.0\.1:(\d+)/);
      if (match) resolve(match[1]);
    });
  }),
]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let target;
while (!target) {
  target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  if (!target) await sleep(100);
}
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => (socket.onopen = resolve));

let id = 0;
const consoleErrors = [];
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.id) {
    pending.get(message.id).resolve(message.result);
    pending.delete(message.id);
    return;
  }
  const { method, params } = message;
  if (method === 'Runtime.exceptionThrown') {
    const { text, exception } = params.exceptionDetails;
    consoleErrors.push(`${text} ${exception?.description ?? ''}`);
  }
  if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) {
    consoleErrors.push(`console.${params.type}: ${params.args.map((a) => a.value ?? a.description).join(' ')}`);
  }
  if (method === 'Log.entryAdded' && params.entry.level === 'error') consoleErrors.push(`${params.entry.text} ${params.entry.url ?? ''}`);
};
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
const js = async (expression) => {
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
const resize = (width, height = 800) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const open = async (path, width, height = 800, { origin } = full) => {
  await resize(width, height);
  await send('Page.navigate', { url: 'about:blank' });
  await send('Page.navigate', { url: origin + path });
  await sleep(100);
  await js('new Promise((r) => (document.readyState === "complete" ? r() : addEventListener("load", r))).then(() => document.fonts.ready).then(() => 1)');
  await sleep(150);
};
const shot = async (name) => {
  if (!process.env.SHOTS_DIR) return;
  const { data } = await send('Page.captureScreenshot', { captureBeyondViewport: true });
  writeFileSync(join(process.env.SHOTS_DIR, `${name}.png`), Buffer.from(data, 'base64'));
};
const key = async (name, code) => {
  for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode: code });
};

let failures = 0;
const check = async (name, run) => {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL  ${name}\n      ${error.message.split('\n').slice(0, 12).join('\n      ')}`);
  }
};

const near = (actual, expected, label, tolerance = 1) => assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual}, expected ${expected}`);
const state = () =>
  js(`(() => ({
    current: [...document.querySelectorAll('.toc [aria-current="location"]')].map((a) => a.hash.slice(1)),
    visible: [...document.querySelectorAll('.toc-link')].filter((a) => a.offsetParent).map((a) => a.hash.slice(1)),
    arrows: [...document.querySelectorAll('.toc-branch')].filter((b) => b.offsetParent).length,
    expanded: document.querySelector('.toc-toggle').getAttribute('aria-expanded'),
    hash: location.hash,
    focus: document.activeElement.id,
    scrollY,
  }))()`);
const scrollHeading = async (slug, top) => {
  await js(`scrollTo(0, document.querySelector('.prose [id="${slug}"]').getBoundingClientRect().top + scrollY - ${top})`);
  await sleep(150);
};
const clickLink = (slug) => js(`document.querySelector('.toc-link[href="#${slug}"]').click()`);
const toggle = () => js(`document.querySelector('.toc-toggle').click()`);

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');

  const insets = () =>
    js(`(() => {
      const first = document.querySelector('.intro-name p, .topbar a');
      const box = first.getBoundingClientRect();
      const last = document.querySelector('.tagline');
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        top: box.top + scrollY + parseFloat(getComputedStyle(first).paddingTop),
        bottom: document.documentElement.scrollHeight - (last.getBoundingClientRect().bottom + scrollY) + parseFloat(getComputedStyle(last).paddingBottom),
      };
    })()`);
  const pages = ['/', '/about/', '/404.html', ...Object.keys(posts).map((slug) => `/writing/${slug}/`)];
  for (const width of [1920, 1440, 1280, 1200, 1199, 1100, 1024, 1023, 768, 640, 390, 320]) {
    await check(`layout: ${width}px has no overflow and symmetric insets on every page, with and without articles`, async () => {
      for (const [site, path] of [...pages.map((p) => [full, p]), [empty, '/']]) {
        await open(path, width, 800, site);
        const m = await insets();
        const inset = width <= 640 ? 10 : 27;
        const label = `${site === empty ? 'empty ' : ''}${path}`;
        assert.equal(m.overflow, 0, `${label}: horizontal overflow`);
        near(m.top, inset, `${label}: top inset`);
        near(m.bottom, inset, `${label}: bottom inset`);
      }
    });
  }

  await check('layout: articles, About and 404 share the third-column axis', async () => {
    for (const [width, x] of [[1920, 331], [1440, 251], [1280, 224], [1200, 211], [1199, 13], [1100, 13]]) {
      for (const [path, selector] of [[LONG, 'h1'], ['/about/', '.about'], ['/404.html', '.not-found']]) {
        await open(path, width);
        near(await js(`document.querySelector('${selector}').getBoundingClientRect().left`), x, `${path} @${width}`);
      }
    }
    await open(LONG, 1280);
    near(await js(`innerWidth - document.querySelector('.toc').getBoundingClientRect().right`), 13, 'TOC right gap');
    await open('/about/', 1440);
    near(await js(`document.querySelector('.about').offsetWidth`), 680, 'About width');
    await shot('about-1440');
    await open('/404.html', 1440);
    await shot('404-1440');
  });

  await check('layout: text is narrower than code, on a shared left edge', async () => {
    await open(LONG, 1440);
    const m = await js(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect().toJSON(); return { p: r('.prose > p'), code: r('.code-block'), table: r('.table-scroll'), cover: r('.article-cover') }; })()`);
    assert.equal(m.code.width, 820);
    assert.equal(m.table.width, 820);
    assert.equal(m.cover.width, 820);
    assert.equal(m.p.width, 680);
    assert.ok(m.p.left === m.code.left && m.p.left === m.cover.left);
  });

  await check('home: cards are 2:1, two across on desktop, one on mobile, and fully clickable', async () => {
    const cards = () => js(`[...document.querySelectorAll('.card')].map((c) => { const r = c.getBoundingClientRect(); const i = c.querySelector('img'); return { left: r.left, right: r.right, top: r.top, ratio: i.clientWidth / i.clientHeight }; })`);
    await open('/', 1440);
    let c = await cards();
    assert.equal(c[0].top, c[1].top);
    near(c[1].left - c[0].right, 13, 'gap', 0.5);
    near(c[0].ratio, 2, 'ratio', 0.02);
    assert.equal(await js(`document.elementFromPoint(60, 250).closest('a')?.pathname === document.querySelector('.card a').pathname`), true, 'cover opens the article');
    await shot('home-1440');
    await open('/', 390);
    c = await cards();
    assert.ok(c.every((card) => card.left === 10));
    near(c[0].ratio, 2, 'ratio', 0.02);
    await shot('home-390');
    await open('/', 1440, 800, empty);
    await shot('home-empty-1440');
  });

  await check('a11y: headings and table headers never use synthetic bold', async () => {
    for (const path of ['/', '/about/', '/404.html', LONG]) {
      await open(path, 1440);
      assert.deepEqual(await js(`[...document.querySelectorAll('h1, h2, h3, h4, th, strong')].filter((e) => getComputedStyle(e).fontWeight > 600).map((e) => e.outerHTML.slice(0, 80))`), []);
    }
  });

  await check('a11y: text contrast is at least 4.5:1', async () => {
    for (const path of ['/', '/about/', '/404.html', LONG]) {
      await open(path, 1440);
      const low = await js(`(() => {
        const rgb = (c) => c.match(/[\\d.]+/g).map(Number);
        const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const background = (e) => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] !== 0) return c.slice(0, 3); } return [255, 255, 255]; };
        return [...document.querySelectorAll('body *')]
          .filter((e) => !e.closest('svg, script') && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))
          .map((e) => { const [a, b] = [lum(rgb(getComputedStyle(e).color).slice(0, 3)), lum(background(e))].sort((x, y) => y - x); return [(a + 0.05) / (b + 0.05), e.className || e.tagName]; })
          .filter(([ratio]) => ratio < 4.5);
      })()`);
      assert.deepEqual(low, [], path);
    }
  });

  await check('a11y: the first Tab reaches a skip link that moves focus past the header', async () => {
    for (const [path, id] of [['/', 'content'], ['/404.html', 'content'], [LONG, 'articleBody']]) {
      await open(path, 1440);
      await key('Tab', 9);
      const link = await js(`(() => { const e = document.activeElement; return { text: e.textContent, clip: getComputedStyle(e).clipPath }; })()`);
      assert.deepEqual(link, { text: 'Skip to content', clip: 'none' }, path);
      await js('document.activeElement.click()');
      assert.equal(await js('document.activeElement.id'), id);
    }
  });

  await check('a11y: the mobile contents button is a full-width 44px target', async () => {
    await open(LONG, 390);
    const box = await js(`document.querySelector('.toc-toggle').getBoundingClientRect().toJSON()`);
    assert.ok(box.height >= 44 && box.width === 370, JSON.stringify(box));
    assert.equal(await js(`document.querySelector('.toc-link').offsetHeight === 0`), true);
  });

  await check('a11y: stacked footer links are 24px targets that never overlap', async () => {
    for (const width of [1440, 390]) {
      await open('/', width);
      const boxes = await js(`[...document.querySelectorAll('.site-footer a')].map((a) => a.getBoundingClientRect().toJSON())`);
      for (const [i, a] of boxes.entries()) {
        assert.ok(a.height >= 24, `@${width}: ${a.height}px tall`);
        for (const b of boxes.slice(i + 1)) {
          assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `@${width}: ${a.top}-${a.bottom} overlaps ${b.top}-${b.bottom}`);
        }
      }
    }
  });

  await check('about: the table note is fully visible on mobile and describes the table', async () => {
    await open('/about/', 390);
    const m = await js(`(() => {
      const table = document.querySelector('.about table');
      const note = document.getElementById(table.getAttribute('aria-describedby'));
      if (!note) return null;
      const range = document.createRange();
      range.selectNodeContents(note);
      const r = range.getBoundingClientRect();
      return { text: note.textContent.trim(), left: r.left, right: r.right, scrolls: !!note.closest('.table-scroll') };
    })()`);
    assert.ok(m, 'the table has no description');
    assert.equal(m.text, 'Illustrative reference configuration, not a hardware inventory.');
    assert.ok(m.left >= 10 && m.right <= 380 && !m.scrolls, JSON.stringify(m));
    await shot('about-390');
  });

  await check('article: wide tables scroll inside their wrapper on mobile', async () => {
    await open(LONG, 390);
    const m = await js(`(() => { const w = document.querySelector('.table-scroll'); const t = w.querySelector('table'); return { scrolls: w.scrollWidth > w.clientWidth, table: t.offsetWidth, display: getComputedStyle(t).display }; })()`);
    assert.deepEqual(m, { scrolls: true, table: 520, display: 'table' });
  });

  await check('article: the end of a long code line scrolls clear of the Copy button', async () => {
    await open(LONG, 390);
    const gap = await js(`(() => { const pre = document.querySelector('.code-block pre'); pre.scrollLeft = 1e5; document.querySelector('.copy').textContent = 'Copied'; const range = document.createRange(); range.selectNodeContents(pre.querySelector('code')); return document.querySelector('.copy').getBoundingClientRect().left - Math.max(...[...range.getClientRects()].map((r) => r.right)); })()`);
    assert.ok(gap >= 0, `overlap ${gap}`);
  });

  await check('article: Copy copies the code, reports it and resets', async () => {
    await send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
    await open(LONG, 1440);
    await send('Page.bringToFront');
    const label = () => js(`document.querySelector('.copy').textContent`);
    assert.equal(await label(), 'Copy');
    await js(`document.querySelector('.copy').click()`);
    await sleep(100);
    assert.equal(await label(), 'Copied');
    assert.equal(await js(`document.querySelector('[aria-live="polite"]').textContent`), 'Copied');
    assert.match(await js('navigator.clipboard.readText()'), /^sudo nft [\s\S]*echo second line$/);
    await sleep(1600);
    assert.equal(await label(), 'Copy');
    assert.equal(await js(`document.querySelector('.copy').getAttribute('aria-label')`), 'Copy code');

    // Every copy is announced, and an earlier copy's timer never cuts a later one short.
    await js(`window.said = []; new MutationObserver(() => said.push(document.querySelector('[aria-live]').textContent)).observe(document.querySelector('[aria-live]'), { childList: true })`);
    await js(`document.querySelectorAll('.copy')[0].click()`);
    await sleep(1000);
    await js(`document.querySelectorAll('.copy')[1].click()`);
    await sleep(800);
    assert.deepEqual(await js('said'), ['Copied', '', 'Copied']);
  });

  await check('toc: scroll-spy at the 120px line expands only the current branch', async () => {
    await open(LONG, 1440, 600);
    let s = await state();
    assert.deepEqual(s.current, []);
    assert.ok(!s.visible.includes('why-separate'), 'branches start collapsed');
    await scrollHeading('address-plan', 130);
    assert.deepEqual((await state()).current, []);
    await scrollHeading('address-plan', 118);
    s = await state();
    assert.deepEqual(s.current, ['address-plan']);
    assert.ok(s.visible.includes('why-separate') && !s.visible.includes('reachability'));
  });

  await check('toc: manual expand holds until the section changes', async () => {
    await open(LONG, 1440, 600);
    await scrollHeading('address-plan', 118);
    await js(`document.querySelector('.toc-link[href="#verifying-isolation"]').parentElement.querySelector('.toc-branch').click()`);
    await scrollHeading('address-plan', 60);
    assert.ok((await state()).visible.includes('reachability'));
    await scrollHeading('firewall-policy', 100);
    assert.ok(!(await state()).visible.includes('reachability'));
  });

  await check('toc: scrolling to the bottom highlights the last section', async () => {
    await open(LONG, 1440, 600);
    await js('scrollTo(0, document.documentElement.scrollHeight)');
    await sleep(150);
    assert.deepEqual((await state()).current, ['next-steps']);
  });

  await check('toc: only the tree scrolls to reveal the current entry', async () => {
    await open(LONG, 1440, 300);
    await scrollHeading('on-the-router', 100);
    const r = await js(`(() => { const a = document.querySelector('.toc [aria-current]').getBoundingClientRect(); const b = document.querySelector('.toc-scroll'); const r = b.getBoundingClientRect(); return { inside: a.top >= r.top - 1 && a.bottom <= r.bottom + 1, scrolled: b.scrollTop }; })()`);
    assert.ok(r.inside && r.scrolled > 0, JSON.stringify(r));
  });

  await check('toc: click jumps smoothly, syncs the hash and focuses the heading', async () => {
    await open(LONG, 1440);
    const entries = await js('history.length');
    await clickLink('firewall-policy');
    await sleep(1300);
    const s = await state();
    assert.equal(s.hash, '#firewall-policy');
    assert.equal(s.focus, 'firewall-policy');
    assert.equal(await js('history.length'), entries, 'replaceState must not add history');
    near(await js(`document.getElementById('firewall-policy').getBoundingClientRect().top`), 24, 'heading top');
    await shot('article-1440');
  });

  await check('toc: a smooth jump never flashes the sections it passes', async () => {
    await open(LONG, 1440, 600);
    await js(`window.seen = []; new MutationObserver(() => { const a = document.querySelector('.toc [aria-current]'); const s = a ? a.hash.slice(1) : ''; if (seen.at(-1) !== s) seen.push(s); }).observe(document.querySelector('.toc'), { subtree: true, attributes: true, attributeFilter: ['aria-current'] })`);
    await js(`window.ys = new Set(); addEventListener('scroll', () => ys.add(Math.round(scrollY)))`);
    await clickLink('verifying-isolation');
    await sleep(1500);
    assert.ok((await js('ys.size')) > 5, `the jump must really animate, saw ${await js('ys.size')} positions`);
    assert.deepEqual(await js('seen'), ['verifying-isolation']);
  });

  await check('toc: pressing another entry mid-jump neither flashes nor misses', async () => {
    await open(LONG, 1440, 600);
    await js('scrollTo(0, 200)'); // The tree is now stuck in place, so it stays under the pointer.
    await sleep(150);
    await js(`window.seen = []; new MutationObserver(() => { const a = document.querySelector('.toc [aria-current]'); const s = a ? a.hash.slice(1) : ''; if (seen.at(-1) !== s) seen.push(s); }).observe(document.querySelector('.toc'), { subtree: true, attributes: true, attributeFilter: ['aria-current'] })`);
    const { x, y } = await js(`(() => { const r = document.querySelector('.toc-link[href="#address-plan"]').getBoundingClientRect(); return { x: r.left + 30, y: r.top + 10 }; })()`);
    const mouse = (type) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    await clickLink('verifying-isolation');
    await sleep(100);
    await mouse('mousePressed');
    const pressedAt = await js('scrollY');
    await sleep(120);
    assert.ok((await js('scrollY')) !== pressedAt, 'the press must land while the page is still moving');
    await mouse('mouseReleased');
    await sleep(1400);
    assert.deepEqual(await js('seen'), ['verifying-isolation', 'address-plan']);
    near(await js(`document.getElementById('address-plan').getBoundingClientRect().top`), 24, 'heading top');
  });

  await check('toc: clicking a section near the end keeps it current', async () => {
    await open(LONG, 1440, 900);
    await scrollHeading('verifying-isolation', 100);
    await clickLink('reading-the-log');
    await sleep(1300);
    assert.deepEqual((await state()).current, ['reading-the-log']);
    await js(`dispatchEvent(new Event('resize'))`);
    await sleep(150);
    assert.deepEqual((await state()).current, ['reading-the-log'], 'survives a resize event');
    await js('scrollBy(0, -400)');
    await sleep(150);
    assert.notDeepEqual((await state()).current, ['reading-the-log'], 'scroll-spy resumes afterwards');
  });

  await check('toc: a click works on a page too short to scroll', async () => {
    await open(SHORT, 1440, 2400);
    assert.equal(await js('document.documentElement.scrollHeight - innerHeight'), 0);
    await clickLink('first-part');
    await sleep(600);
    const s = await state();
    assert.deepEqual(s.current, ['first-part']);
    assert.ok(s.visible.includes('detail'));
  });

  await check('toc: wheel input releases a jump in progress', async () => {
    await open(LONG, 1440, 600);
    await clickLink('next-steps');
    await sleep(80);
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 400, y: 300, deltaX: 0, deltaY: -5000 });
    await sleep(900);
    await js('scrollTo(0, 0)');
    await sleep(150);
    assert.deepEqual((await state()).current, []);
  });

  await check('toc: reopening after scrolling reveals the current entry', async () => {
    await open(LONG, 1440, 300);
    await toggle();
    let s = await state();
    assert.deepEqual([s.visible, s.expanded], [[], 'false']);
    await scrollHeading('on-the-router', 100);
    await toggle();
    s = await state();
    assert.equal(s.expanded, 'true');
    assert.ok(await js(`(() => { const a = document.querySelector('.toc [aria-current]').getBoundingClientRect(); const r = document.querySelector('.toc-scroll').getBoundingClientRect(); return a.height > 0 && a.top >= r.top - 1 && a.bottom <= r.bottom + 1; })()`));
  });

  await check('toc: headings named like internal ids still resolve', async () => {
    await open(SHORT, 1440, 400);
    const ids = await js(`[...document.querySelectorAll('[id]')].map((e) => e.id)`);
    assert.deepEqual(ids.filter((v, i) => ids.indexOf(v) !== i), [], 'duplicate ids');
    await clickLink('toc-tree');
    await sleep(1300);
    near(await js(`document.querySelector('.prose [id="toc-tree"]').getBoundingClientRect().top`), 24, 'heading top');
  });

  await check('toc: prefers-reduced-motion jumps immediately', async () => {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    try {
      await open(LONG, 1440);
      await clickLink('firewall-policy');
      near(await js(`document.getElementById('firewall-policy').getBoundingClientRect().top`), 24, 'heading top');
    } finally {
      await send('Emulation.setEmulatedMedia', { features: [] });
    }
  });

  await check('toc: mobile starts closed, shows every level, has no spy and closes after a jump', async () => {
    await open(LONG, 390);
    let s = await state();
    assert.deepEqual([s.visible, s.expanded], [[], 'false']);
    assert.equal(await js(`document.querySelector('.toc').dataset.open`), 'false', 'closed state is explicit for browsers without (scripting)');
    assert.ok(await js(`document.querySelector('.toc').getBoundingClientRect().top < document.querySelector('.prose').getBoundingClientRect().top`));
    await shot('article-390');
    await toggle();
    s = await state();
    assert.equal(s.visible.length, await js(`document.querySelectorAll('.toc-link').length`));
    assert.equal(s.arrows, 0);
    await shot('article-390-toc');
    await scrollHeading('firewall-policy', 50);
    assert.deepEqual((await state()).current, []);
    await js('scrollTo(0, 0)');
    await clickLink('firewall-policy');
    await sleep(1300);
    s = await state();
    assert.deepEqual([s.visible, s.hash], [[], '#firewall-policy']);
    near(await js(`document.getElementById('firewall-policy').getBoundingClientRect().top`), 24, 'heading top');
  });

  await check('toc: live 1440 <-> 768 switches reset the state', async () => {
    await open(LONG, 1440);
    await scrollHeading('firewall-policy', 100);
    assert.deepEqual((await state()).current, ['firewall-policy']);
    await resize(768);
    await sleep(200);
    let s = await state();
    assert.deepEqual([s.current, s.visible, s.expanded, s.arrows], [[], [], 'false', 0]);
    await toggle();
    await resize(1440);
    await sleep(200);
    await scrollHeading('firewall-policy', 100);
    s = await state();
    assert.deepEqual([s.current, s.expanded], [['firewall-policy'], 'true']);
    assert.ok(s.arrows > 0 && !s.visible.includes('reachability'));
  });

  await check('console: no errors', async () => assert.deepEqual(consoleErrors, []));
} finally {
  closing = true;
  socket.close();
  full.server.close();
  empty.server.close();
  chrome.kill();
  await exited;
  for (const dir of [profile, testDist]) rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
if (failures) {
  console.log(`${failures} check(s) failed`);
  process.exitCode = 1;
}
