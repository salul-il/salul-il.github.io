/* Opens the site's own files in a browser, with the local stand-in for Supabase. Every other address is refused and
   reported as a failure, so the tests can never reach the real project or any other site. */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
const playwright = require('playwright'), stub = require('./supabase-stub.js'), { pages } = require('./pages.js');
const SITE = path.resolve(process.env.SITE || path.join(__dirname, '../..')), HOME = 'https://mosdit.test/';
const SLOW = +process.env.SLOW || 1;                        // SLOW=4: a computer four times slower, as the one of GitHub can be. Run it before a push (Chromium only; speed.test.js measures time and is left out)
const BROWSER = process.env.BROWSER || 'chromium';         // or firefox, or webkit (the engine of Safari and of every browser on an iPhone)
const NOW = new Date('2026-12-24T10:00:00+02:00');       // the examples depend on the date, so the page's clock stands still
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', wasm: 'application/wasm', woff2: 'font/woff2' };
const SUPABASE = /supabaseUrl: "([^"]+)"/.exec(fs.readFileSync(path.join(SITE, 'config.js'), 'utf8'))[1];
/* a request that is still on its way when a page closes skips the handlers below, so the browser itself has no network */
const NOWHERE = { server: 'http://127.0.0.1:9' };
/* exact colors of pictures in a PDF: not among the site's files. pdf.js goes on without it, and only the text is read */
const MISSING_OK = /pdfjs[^/]*\/wasm\/qcms_bg\.wasm$/;
/* not faults: the server's refusals (whether the screen handles them is checked there), a note of the text recognition, and
   Firefox telling that it did not look for an icon of the site or that a font was cut off because the page was left (NS_BINDING_ABORTED), and Safari's words for a request that was cut off because the page was left */
// also in Safari: a note that was being read from the browser's own store when the page was refreshed
const NOISE = /^\/[\w-]+\.supabase\.co\/\S* due to access control checks\.$|^ttps:\/\/mosdit\.test\/[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12} due to access control checks\.$|the server responded with a status of 4\d\d|^Estimating resolution as|favicon\.ico|downloadable font: download failed .* status=2152398850/;
/* in place of Cloudflare's check that a person is signing in: always agrees */
const TURNSTILE = `window.turnstile={render(s,o){this.o=o;setTimeout(()=>o.callback('test'),0);return 1},reset(){setTimeout(()=>this.o.callback('test'),0)}};mosditTurnstileReady()`;

/* tells when a scroll begins and ends. A scroll runs no code of the site, so one that began and does not end is held by the browser itself (see froze) */
const SCROLL = 'mosdit-scroll:';
const scrolls = tag => {
  const tell = (name, f) => function (...a) { console.debug(tag + name); try { return f.apply(this, a); } finally { console.debug(tag); } };
  for (const o of [Element.prototype, window]) for (const n of ['scrollIntoView', 'scrollTo', 'scrollBy', 'scroll']) if (typeof o[n] === 'function') o[n] = tell(n, o[n]);
  for (const n of ['scrollTop', 'scrollLeft']) { const d = Object.getOwnPropertyDescriptor(Element.prototype, n); Object.defineProperty(Element.prototype, n, { ...d, set: tell(n, d.set) }); }
};

process.env.LC_ALL = 'C.UTF-8';                          // otherwise a browser on Linux cannot give a file a Hebrew name

async function open() {
  const server = await stub.start(), browser = await playwright[BROWSER].launch({ proxy: NOWHERE });
  const profiles = [], opened = [], problems = [];                   // everything that went wrong in any page
  const files = { root: SITE };                          // rollback.js replaces the site under an open browser

  /* realClock: for a test that goes back and forth with dates of the database, whose clock cannot be stopped.
     profile: a folder of a browser that is closed and opened again, as on a real computer. Otherwise nothing is kept */
  /* at: another moment for the page's clock, for a test about a change of month or year */
  async function context({ isMobile, profile, realClock, at = NOW, ...options } = {}) {
    if (isMobile && BROWSER !== 'firefox') options.isMobile = true;       // Firefox cannot act as a phone; it gets the same size and touch
    const o = { locale: 'he-IL', timezoneId: 'Asia/Jerusalem', viewport: { width: 1366, height: 900 }, ...options };
    const c = profile ? await playwright[BROWSER].launchPersistentContext(profile, { proxy: NOWHERE, ...o }) : await browser.newContext(o);
    if (profile) profiles.push(c);
    if (!realClock) await c.clock.setFixedTime(at);
    if (BROWSER === 'chromium') { await c.addInitScript(scrolls, SCROLL); c.on('page', watch); }
    await c.route('**/*', r => { problems.push('request to another site: ' + r.request().url().slice(0, 120)); return r.abort(); });
    await c.route(HOME + '**', async r => {
      const built = pages(files.root);                     // SITE is the folder that goes up to Cloudflare: answer as Cloudflare does
      if (built) {
        const a = built(r.request().url());
        /* the browser would follow a real redirect past this handler, so a page that sends it on stands in for it */
        if (a.status === 308 && r.request().isNavigationRequest()) return r.fulfill({ status: 200, contentType: 'text/html', body: `<meta http-equiv="refresh" content="0;url=${new URL(a.headers.location, HOME).href}">` });
        if (a.status === 404) { const at = new URL(r.request().url()).pathname; if (!MISSING_OK.test(at)) problems.push('missing file: ' + at); }
        return r.fulfill({ status: a.status, headers: a.headers, body: a.body });
      }
      const file = path.join(files.root, decodeURIComponent(new URL(r.request().url()).pathname).replace(/\/$/, '/index.html'));
      if (!file.startsWith(files.root + path.sep) || !fs.existsSync(file)) { if (!MISSING_OK.test(file)) problems.push('missing file: ' + file.slice(files.root.length)); return r.fulfill({ status: 404, body: '' }); }
      return r.fulfill({ body: fs.readFileSync(file), contentType: TYPES[file.split('.').pop()] || 'application/octet-stream' });
    });
    /* the list of bank branches does not answer here. A test that needs it routes data.gov.il by itself (bank-branches.test.js) */
    await c.route(u => u.hostname === 'data.gov.il' && u.search.includes('2202bada'), r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"success":false}' }));
    await c.route('https://challenges.cloudflare.com/**', r => r.fulfill({ contentType: 'text/javascript', body: TURNSTILE }));
    c.asked = 0; c.answered = 0; opened.push(c);                  // what the server was asked and has not answered yet, for settle()
    await c.route(SUPABASE + '/**', async r => {
      const q = r.request(), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
      let status, body; c.asked++;
      try { [status, body] = await server.answer(q.method(), q.url(), q.postData() ? q.postDataJSON() : null, q.headers().authorization); } finally { c.asked--; c.answered++; }
      return r.fulfill({ status, headers: { ...headers, 'content-type': 'application/json' }, body: body === null ? '' : JSON.stringify(body) }).catch(() => {}); // the page may be closed by now
    });
    c.setDefaultTimeout(15000);
    c.on('page', p => {
      if (SLOW > 1 && BROWSER === 'chromium') c.newCDPSession(p).then(d => d.send('Emulation.setCPUThrottlingRate', { rate: SLOW })).catch(() => {});
      const where = () => new URL(p.url()).hash || 'sign-in';
      p.on('pageerror', e => { if (!NOISE.test(e.message)) problems.push(`${where()}: ${e.message}`); });
      p.on('console', m => { if (m.type() === 'error' && !NOISE.test(m.text())) problems.push(`${where()}: ${m.text().slice(0, 300)}`); });
    });
    return c;
  }
  /* signs in on the real form. Returns the page */
  async function signIn(c, user) {
    const p = await c.newPage(); await p.goto(HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o);
    await p.fill('#li-email', user.email); await p.fill('#li-pass', stub.PASSWORD); await p.click('#v-login button[type=submit]');
    if (user.admin) {
      await p.click('#en-start'); await p.fill('#en-box input', stub.CODE); await p.click('#en-box button');
    }
    /* a license without any institution is asked for its number first (number.test.js). Here it is put off */
    await p.waitForSelector('#app:not([hidden]), #v-setup:not([hidden]) #se-later'); if (await p.locator('#se-later').isVisible()) await p.click('#se-later');
    await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1'); await loaded(p); return p;
  }
  /* the files that load after the first screen (assets/later.js). A version from before 1.43 has none */
  const loaded = p => p.waitForFunction(() => document.readyState === 'complete' && (!window.MosditLater || window.MosditLater.done)); // also right after a reload that only began
  /* opens a screen of the site. The site puts a new <main> on every screen, so the old one is marked and the new one waited for */
  async function show(p, id) {
    await loaded(p);
    await p.evaluate(h => { document.querySelector('#main').before_ = true; if (location.hash === '#' + h) window.MosditApp.route(); else location.hash = h; }, id);
    await p.waitForFunction(() => { const m = document.querySelector('#main'); return !m.before_ && m.querySelector('h1'); });
    await settle(p);
  }
  /* until every answer of the server arrived, and nothing on the screen changed for a moment after it: tables were measured.
     A quiet screen alone is not enough: with a slow answer the screen is quiet before it. look: another way to see that the screen is quiet */
  const settle = async (p, look = quiet) => { const c = p.context(), end = Date.now() + 15000; for (let n = -1; (n !== c.answered || c.asked) && Date.now() < end;) { n = c.answered; await patient(p, look(p)); } };
  /* Chromium can stop inside a scroll and never go on (run.js tells about it). Recognized only when all of these hold: a scroll began and did not
     end for 8 seconds, the page does not answer, and it does nothing at all: the other pages are held for two seconds, and no page uses the
     processor. A page that is busy, for whatever reason, is not this. Under run.js it is written down and the file ends here */
  function watch(p) {
    let timer;
    p.on('close', () => clearTimeout(timer));
    p.on('console', m => { const t = m.text(); if (!t.startsWith(SCROLL)) return; clearTimeout(timer);
      const call = t.slice(SCROLL.length); if (call) timer = setTimeout(() => froze(p, call).catch(() => {}), 8000); else p.scrolled = (p.scrolled || 0) + 1; });
  }
  async function froze(p, call) {
    const n = p.scrolled, wait = ms => new Promise(r => setTimeout(r, ms));
    if (await Promise.race([p.evaluate(() => true).catch(() => true), wait(2000)])) return;
    const root = await browser.newBrowserCDPSession(), held = [];
    for (const q of browser.contexts().flatMap(c => c.pages())) if (q !== p) { const d = await q.context().newCDPSession(q).catch(() => null); if (d) { held.push(d); d.send('Debugger.enable').then(() => d.send('Debugger.pause')).catch(() => {}); } }
    await wait(500);
    const used = async () => (await root.send('SystemInfo.getProcessInfo')).processInfo.filter(x => x.type === 'renderer').reduce((s, x) => s + x.cpuTime, 0);
    const before = await used(); await wait(2000); const busy = await used() - before;
    for (const d of held) d.detach().catch(() => {});
    if (busy > 0.1 || p.scrolled !== n || p.isClosed()) return;
    const found = { file: process.argv[1], screen: new URL(p.url()).hash || 'sign-in', call, problems: [...problems] };
    if (!process.env.FROZE) return console.error('THE BROWSER FROZE. ' + JSON.stringify(found));
    fs.appendFileSync(process.env.FROZE, JSON.stringify(found) + '\n');
    process.kill(process.pid, 'SIGKILL');                  // not exit, which would report every test that did not run as a failure of its own. The browser ends with it
  }
  /* An answer of a page that never comes would hold the whole run, and nobody would know where. After a minute the test fails, and tells on
     which screen, and whether the page still answers: if it does not, the page is busy without an end, or the browser holds it */
  async function patient(p, answer, ms = 60000) {
    let slow, last;
    const late = new Promise((_, no) => { slow = setTimeout(async () => {
      const alive = await Promise.race([p.evaluate(() => true).catch(() => false), new Promise(r => { last = setTimeout(r, 5000, false); })]); clearTimeout(last);
      no(new Error(`the wait for a quiet screen did not end after ${ms / 1000} seconds: ${p.url()}. The page ${alive ? 'still answers, so the wait itself was lost' : 'does not answer: it is busy without an end, or the browser holds it'}`));
    }, ms); });
    try { return await Promise.race([answer, late]); } finally { clearTimeout(slow); }
  }
  const quiet = p => p.evaluate(() => new Promise((done, fail) => {
    const end = performance.now() + 5000; let last = '', same = 0;
    const look = () => { const main = document.querySelector('#main'); if (!main) return fail(new Error('the screen is gone')); const now = main.innerHTML; same = now === last ? same + 1 : 0; last = now; same > 3 || performance.now() > end ? done() : setTimeout(look, 60); };
    look();
  }));
  /* the institution or association at the top: opens the list and chooses. v as in scope.js: 'i:<code>', 'a:<number>', '-' or '' */
  const body = async (p, v) => { await p.click('#ctxBody'); await p.click(`dialog.bodies [data-v="${v}"]`); await p.waitForSelector('dialog.bodies', { state: 'detached' }); };
  const clean = () => assert.deepEqual([...new Set(problems)], [], 'errors in the browser');
  return { server, files, context, signIn, loaded, show, settle, body, clean, problems, HOME, stop: async () => { for (const c of profiles) await c.close().catch(() => {}); await browser.close(); for (let n = 0; n < 100 && opened.some(c => c.asked); n++) await new Promise(r => setTimeout(r, 50)); await server.stop(); } };
}

/* what every user of the tests may open: all the topics a license can include */
const modules = async server => (await server.root.query('select public.org_known_modules() m')).rows[0].m;
/* the topics of the site's own menu, so that a new screen is tested without adding it to a list */
const topics = p => p.evaluate(() => window.MosditApp.searchIndex().find(g => g.name === 'מחשבונים ונושאים').entries.map(e => e.href));

/* an owner with one institution, where the user works: opens the screens that belong only to an institution */
async function organisation(server, user, mods) {
  const add = async (kind, parent, name, until) => (await server.root.query(
    'insert into public.orgs(kind,parent,name,modules,license_until) values($1,$2,$3,$4,$5) returning id', [kind, parent, name, mods, until])).rows[0].id;
  const owner = await add('owner', null, 'בעלות לדוגמה', '2099-01-01'), school = await add('institution', owner, 'מוסד לדוגמה', null);
  await server.root.query("insert into public.org_members(org_id,user_id,role,perms) values($1,$2,'staff',$3)", [school, user.id, JSON.stringify(Object.fromEntries(mods.map(m => [m, 'write'])))]);
}
module.exports = { BROWSER, open, modules, topics, organisation };
