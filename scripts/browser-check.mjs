// Layout and TOC checks in headless Chrome against dist/. Run: npm run test:browser
// CHROME_PATH overrides the browser; SHOTS_DIR=<dir> also saves screenshots.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const dist = new URL('../dist', import.meta.url).pathname;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  let file = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  try {
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  } catch {
    res.writeHead(404, { 'content-type': types['.html'] }).end(readFileSync(join(dist, '404.html')));
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const profile = mkdtempSync(join(tmpdir(), 'chrome-'));
const chrome = spawn(
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
const port = await new Promise((resolve, reject) => {
  chrome.stderr.on('data', (data) => {
    const match = String(data).match(/ws:\/\/127\.0\.0\.1:(\d+)/);
    if (match) resolve(match[1]);
  });
  chrome.on('error', reject);
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let target;
while (!target) {
  target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  if (!target) await sleep(100);
}
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => (socket.onopen = resolve));
let id = 0;
const pending = new Map();
const errors = [];
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.id) return pending.get(message.id)(message.result);
  const { method, params } = message;
  if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.text);
  if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) errors.push(params.type);
  if (method === 'Log.entryAdded' && params.entry.level === 'error') errors.push(`${params.entry.text} ${params.entry.url}`);
};
const send = (method, params = {}) =>
  new Promise((resolve) => {
    pending.set(++id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
const js = async (expression) => {
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
const open = async (path, width, height = 800) => {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'about:blank' });
  await send('Page.navigate', { url: origin + path });
  await sleep(100);
  await js('new Promise((r) => (document.readyState === "complete" ? r() : addEventListener("load", r))).then(() => document.fonts.ready).then(() => 1)');
  await sleep(200);
};
const shot = async (name) => {
  if (!process.env.SHOTS_DIR) return;
  const { data } = await send('Page.captureScreenshot', { captureBeyondViewport: true });
  writeFileSync(join(process.env.SHOTS_DIR, `${name}.png`), Buffer.from(data, 'base64'));
};

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');

  const article = '/writing/segmenting-a-home-lab-with-vlans/';
  const pages = ['/', '/about/', '/404.html', article, '/writing/building-a-purple-team-loop/'];

  for (const width of [1920, 1440, 1280, 1100, 768, 640, 390, 320]) {
    for (const path of pages) {
      await open(path, width);
      const m = await js(`(() => {
        const first = document.querySelector('.intro-name a, .topbar a').closest('p, a').getBoundingClientRect();
        const last = document.querySelector('.tagline');
        const style = getComputedStyle(last);
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          top: first.top + scrollY,
          bottom: document.documentElement.scrollHeight - (last.getBoundingClientRect().bottom + scrollY) + parseFloat(style.paddingBottom),
          fonts: document.fonts.check('600 16px "Inter Tight"'),
        };
      })()`);
      const inset = width <= 640 ? 10 : 27;
      assert.equal(m.overflow, 0, `${path} @${width}: horizontal overflow`);
      assert.ok(Math.abs(m.top - inset) <= 1, `${path} @${width}: top inset ${m.top}`);
      assert.ok(Math.abs(m.bottom - inset) <= 1, `${path} @${width}: bottom inset ${m.bottom}`);
    }
    console.log(`ok  ${width}px: no overflow, symmetric insets`);
  }

  // Reading column positions quoted in the PRD.
  for (const [width, x] of [[1920, 331], [1440, 251], [1280, 224], [1100, 13]]) {
    await open(article, width);
    const box = await js(`(() => ({ x: document.querySelector('.article-header').getBoundingClientRect().left, right: document.querySelector('.toc').getBoundingClientRect().right }))()`);
    assert.ok(Math.abs(box.x - x) <= 1, `@${width}: reading column at ${box.x}, expected ${x}`);
    if (width === 1280) assert.ok(Math.abs(width - box.right - 13) <= 1, `TOC right gap ${width - box.right}`);
  }
  console.log('ok  reading column x = 331 / 251 / 224 / 13');

  await open('/', 1440);
  const cards = await js(`[...document.querySelectorAll('.card')].map((c) => { const r = c.getBoundingClientRect(); const i = c.querySelector('img'); return { left: r.left, right: r.right, top: r.top, ratio: i.clientWidth / i.clientHeight, natural: i.naturalWidth }; })`);
  assert.equal(cards[0].top, cards[1].top);
  assert.ok(Math.abs(cards[1].left - cards[0].right - 13) < 0.5 && cards[0].left === 13);
  assert.ok(Math.abs(cards[0].ratio - 2.4) < 0.02 && cards[0].natural === 1200);
  await shot('home-1440');
  await open('/', 390);
  const narrow = await js(`(() => ({ tops: [...document.querySelectorAll('.card')].map((c) => c.getBoundingClientRect().left), ratio: document.querySelector('.card img').clientWidth / document.querySelector('.card img').clientHeight }))()`);
  assert.ok(narrow.tops.every((left) => left === 10) && Math.abs(narrow.ratio - 2) < 0.02);
  await shot('home-390');
  console.log('ok  cards: 2 columns at 12/5 on desktop, 1 column at 2/1 on mobile');

  const state = () =>
    js(`(() => ({
      current: [...document.querySelectorAll('[aria-current="location"]')].map((a) => a.hash.slice(1)),
      visible: [...document.querySelectorAll('.toc-link')].filter((a) => a.offsetParent).map((a) => a.hash.slice(1)),
      arrows: [...document.querySelectorAll('.toc-branch')].filter((b) => b.offsetParent).length,
      hash: location.hash,
      focus: document.activeElement.id,
      scrollY,
    }))()`);
  const scrollHeading = async (slug, top) => {
    await js(`scrollTo(0, document.getElementById('${slug}').getBoundingClientRect().top + scrollY - ${top})`);
    await sleep(150);
  };

  await open(article, 1440, 600);
  let s = await state();
  assert.deepEqual(s.current, [], 'nothing is current above the first heading');
  assert.ok(!s.visible.includes('why-management-is-separate'), 'branches start collapsed');
  await scrollHeading('address-plan', 130);
  assert.deepEqual((await state()).current, []);
  await scrollHeading('address-plan', 118);
  s = await state();
  assert.deepEqual(s.current, ['address-plan']);
  assert.ok(s.visible.includes('why-management-is-separate') && !s.visible.includes('reachability'));
  console.log('ok  scroll-spy at the 120px line, current branch expands');

  // A manual choice holds until the current section changes.
  const arrow = `document.querySelector('[aria-controls="toc-verifying-isolation"]')`;
  await js(`${arrow}.click()`);
  await scrollHeading('address-plan', 60);
  assert.ok((await state()).visible.includes('reachability'), 'manual expand kept');
  await scrollHeading('firewall-policy', 100);
  s = await state();
  assert.ok(!s.visible.includes('reachability') && !s.visible.includes('why-management-is-separate'), 'auto state restored');
  console.log('ok  manual expand/collapse overrides until the section changes');

  await js('scrollTo(0, document.documentElement.scrollHeight)');
  await sleep(150);
  assert.deepEqual((await state()).current, ['next-steps']);
  console.log('ok  bottom of page highlights the last section');

  // Short viewport: the current entry must be revealed without moving the page.
  await open(article, 1440, 260);
  await scrollHeading('reading-the-drop-log', 100);
  const reveal = await js(`(() => { const a = document.querySelector('[aria-current]').getBoundingClientRect(); const b = document.querySelector('.toc-scroll'); const r = b.getBoundingClientRect(); return { inside: a.top >= r.top - 1 && a.bottom <= r.bottom + 1, scrolled: b.scrollTop }; })()`);
  assert.ok(reveal.inside && reveal.scrolled > 0, JSON.stringify(reveal));
  console.log('ok  only the TOC scrolls to reveal the current entry');

  await open(article, 1440);
  const entries = await js('history.length');
  await js(`document.querySelector('.toc-link[href="#firewall-policy"]').click()`);
  await sleep(1200);
  s = await state();
  assert.equal(s.hash, '#firewall-policy');
  assert.equal(s.focus, 'firewall-policy');
  assert.equal(await js('history.length'), entries, 'replaceState must not add history');
  assert.ok(Math.abs((await js(`document.getElementById('firewall-policy').getBoundingClientRect().top`)) - 24) <= 1);
  await shot('article-1440');
  await js(`document.querySelector('.toc-toggle').click()`);
  assert.deepEqual((await state()).visible, []);
  assert.equal(await js(`document.querySelector('.toc-toggle').getAttribute('aria-expanded')`), 'false');
  console.log('ok  click: smooth jump, hash, focus; header button collapses the tree');

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await open(article, 1440);
  await js(`document.querySelector('.toc-link[href="#next-steps"]').click()`);
  assert.ok((await js('scrollY')) > 0, 'reduced motion jumps immediately');
  await send('Emulation.setEmulatedMedia', { features: [] });
  console.log('ok  prefers-reduced-motion');

  await open(article, 390);
  assert.deepEqual((await state()).visible, [], 'closed by default on small screens');
  assert.ok(await js(`document.querySelector('.toc').getBoundingClientRect().top < document.querySelector('.prose').getBoundingClientRect().top`));
  await shot('article-390');
  await js(`document.querySelector('.toc-toggle').click()`);
  s = await state();
  assert.equal(s.visible.length, await js(`document.querySelectorAll('.toc-link').length`), 'all levels shown');
  assert.equal(s.arrows, 0);
  await scrollHeading('firewall-policy', 50);
  assert.deepEqual((await state()).current, [], 'no scroll-spy');
  await js('scrollTo(0, 0)');
  await js(`document.querySelector('.toc-link[href="#firewall-policy"]').click()`);
  await sleep(1200);
  s = await state();
  assert.deepEqual(s.visible, [], 'collapses after a jump');
  assert.equal(s.hash, '#firewall-policy');
  assert.ok(Math.abs((await js(`document.getElementById('firewall-policy').getBoundingClientRect().top`)) - 24) <= 1);
  console.log('ok  mobile TOC: closed, expands all levels, no spy, closes after jump');

  await open('/about/', 1440);
  assert.equal(await js(`document.querySelector('.about').getBoundingClientRect().width`), 680);
  await shot('about-1440');
  await open('/404.html', 1440);
  await shot('404-1440');

  assert.deepEqual(errors, [], 'console errors');
  console.log('ok  console: 0 errors');
} finally {
  socket.close();
  server.close();
  chrome.kill();
  await new Promise((resolve) => chrome.on('exit', resolve));
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
