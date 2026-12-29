/* The browser's own cache, with a new version published in the middle. page.route() turns the cache off, so here the site comes
   from a small server, which is also the browser's proxy: nothing else can be reached. A page that comes from the cache asks which
   version the site has now, before the files that load later join it (assets/later.js). */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), http = require('http');
const playwright = require('playwright'), { BROWSER } = require('./harness.js'), SITE = path.resolve(process.env.SITE || path.join(__dirname, '../..')), HOME = 'http://mosdit.test/';
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' };
const NOW = +/\?v=(\d+)/.exec(fs.readFileSync(path.join(SITE, 'index.html'), 'utf8'))[1];
/* the WebKit of Playwright asks the server for the page every time, so there it has nothing to check */
const skip = BROWSER === 'webkit' && 'no page cache in this browser'; let server, browser, site;
before(async () => {
  server = http.createServer((q, r) => {
    const u = new URL(q.url, HOME), name = u.pathname.slice(1) || 'index.html', f = path.join(SITE, name), ext = name.split('.').pop();
    if (u.host !== 'mosdit.test' || !f.startsWith(SITE + path.sep) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    if (name === 'index.html') site.pages++;
    if (/now=/.test(u.search)) { site.asked++; if (site.silent) { r.writeHead(503); return r.end(); } }
    let b = fs.readFileSync(f);
    if (name === 'index.html') b = String(b).replace(/\?v=\d+/g, '?v=' + site.page); else if (name === 'assets/errors.js') b = String(b).replace(/BUILD=\d+/, 'BUILD=' + site.v);
    r.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'max-age=' + site.age }); r.end(b);
  });
  server.on('connect', (q, s) => s.end('HTTP/1.1 403 Forbidden\r\n\r\n'));
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  browser = await playwright[BROWSER].launch({ proxy: { server: 'http://127.0.0.1:' + server.address().port } });
});
after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });

const shown = p => p.evaluate(() => +/v=(\d+)/.exec(document.querySelector('script[src*="errors.js"]').src)[1]);
const rest = async p => { await p.waitForTimeout(1500); await p.waitForFunction(() => document.readyState === 'complete' && window.MosditLater); };
/* a first visit, and then a new version: `change` */
async function visited(change, age = 600) {
  site = { v: NOW, page: NOW, age, pages: 0, asked: 0 }; const c = await browser.newContext(), p = await c.newPage(); await p.goto(HOME); await rest(p);
  assert.deepEqual([site.pages, site.asked], [1, 0], 'a page that came from the server does not ask'); Object.assign(site, change); return [c, p];
}
const again = async c => { const p = await c.newPage(); await p.goto(HOME).catch(() => {}); await rest(p); return p; };   // the page may leave while it is still loading

test('opened again some minutes after the last visit: the page of the cache is replaced by the new version, once', { skip }, async () => {
  const [c] = await visited({ v: NOW + 1, page: NOW + 1 }), p = await again(c); assert.equal(await shown(p), NOW + 1); assert.deepEqual([site.pages, site.asked], [2, 1]); await c.close();
});
test('the same version, or no answer: the page of the cache stays', { skip }, async () => {
  let [c] = await visited({}); assert.equal(await shown(await again(c)), NOW); assert.deepEqual([site.pages, site.asked], [1, 1]); await c.close();
  [c] = await visited({ v: NOW + 1, page: NOW + 1, silent: true }); assert.equal(await shown(await again(c)), NOW); assert.equal(site.pages, 1); await c.close();
});
test('the server still gives the old page: no loop', { skip }, async () => {
  const [c] = await visited({ v: NOW + 1 }), p = await again(c); assert.equal(await shown(p), NOW); assert.equal(site.pages, 2); await c.close();
});
/* Chromium takes such a page from the cache however old it is. The others keep the page itself, with all its files */
test('a tab that the browser put to sleep returns after a new version', { skip: BROWSER !== 'chromium' && 'only Chromium' }, async () => {
  const [c, p] = await visited({ v: NOW + 1, page: NOW + 1 }, 0); await p.goto('about:blank'); await p.goBack().catch(() => {}); await rest(p); assert.equal(await shown(p), NOW + 1); await c.close();
});
