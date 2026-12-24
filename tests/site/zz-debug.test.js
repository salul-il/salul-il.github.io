'use strict';
const { test, before, after } = require('node:test'), path = require('path'), fs = require('fs'), H = require('./harness.js');
let S, user;
before(async () => { S = await H.open(); user = await S.server.addUser({ modules: await H.modules(S.server) }); });
after(async () => { if (S) await S.stop(); });
test('dbg ocr', { skip: H.BROWSER !== 'webkit' }, async () => {
  const c = await S.context(), p = await S.signIn(c, user); p.on('console', m => console.log('CON', m.type(), m.text().slice(0, 300)));
  const b = [...fs.readFileSync(path.join(__dirname, 'files/trial-scanned.pdf'))];
  const r = await p.evaluate(async b => {
    const out = {}, buf = new Uint8Array(b).buffer, C = HTMLCanvasElement.prototype, open = window.MosditOcr.open;
    window.MosditOcr = { open: async () => { const o = await open(); return { ...o, page: async c => {
      const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let dark = 0; for (let i = 0; i < x.length; i += 4) if (x[i] < 128) dark++;
      out.canvas = [c.width, c.height, dark, x[3]]; out.small = (() => { const d = document.createElement('canvas'); d.width = 500; d.height = 300; d.getContext('2d').drawImage(c, 0, 0, c.width, c.width * .6, 0, 0, 500, 300); return d.toDataURL('image/jpeg', .5); })();
      const t = performance.now(), w = await o.page(c); out.ms = performance.now() - t; out.words = w.map(i => i.s + '@' + Math.round(i.x0) + ',' + Math.round(i.y) + ':' + Math.round(i.conf)); return w; } }; } };
    try { const l = await window.MosditReaders.pdfLines(buf, { scan: true }); out.lines = l.map(x => x.items.map(i => i.s).join(' ')); } catch (e) { out.err = String(e) + e.stack; }
    return out;
  }, b);
  console.log('DBG', JSON.stringify(r, null, 1)); await c.close();
});
test('dbg number field', { skip: H.BROWSER !== 'firefox' }, async () => {
  const c = await S.context(), p = await S.signIn(c, user); await S.show(p, 'students');
  const csv = '\ufeff' + [['מספר זהות', 'שם משפחה', 'שם פרטי', 'כיתה', 'תאריך כניסה'], ...['123456782', '000000018', '000000026'].map((id, i) => [id, 'דוגמה', 'תלמיד ' + i, 'יא1', '1.9.2026'])].map(r => r.join(',')).join('\n');
  await p.setInputFiles('#sx', { name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await p.click('#iy'); await p.waitForSelector('#sl table'); await p.click('[data-st=fund]');
  await p.evaluate(() => { window.L = []; for (const e of ['focusin', 'focusout', 'input', 'change', 'keydown']) document.addEventListener(e, x => L.push(e + ' ' + Object.keys(x.target.dataset || {}) + ' ' + x.target.value + ' ' + (x.key || '') + ' ' + x.target.isConnected), true); });
  for (const how of ['type', 'fill']) {
    const put = async (s, v) => { await p.click(s); if (how === 'type') { await p.keyboard.press('Control+A'); await p.keyboard.type(v, { delay: 30 }); } else await p.fill(s, v); await p.keyboard.press('Tab'); await p.waitForTimeout(500); };
    await put('[data-mn="11|1"]', '2'); await put('[data-mr="11|1"]', how === 'type' ? '1000' : '2000');
    console.log('DBG', how, await p.locator('#main .res .big').innerText(), JSON.stringify(await p.evaluate(() => { const x = L; L = []; return x; })));
  }
  await c.close();
});
