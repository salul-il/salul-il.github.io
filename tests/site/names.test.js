/* What a button is called (WCAG 2.5.3): whoever works by voice says the word on the button, so the name that a screen reader gets must
   contain that word: aria-label="עריכה: X" on a button that says עריכה, and not "עריכת X". Once in the code, also for what a test does not
   open, and once on every screen of the sample institution, where the lists are full. There also: no heading of a column is empty, and on a
   laptop no column of the five tables that were too wide is hidden at the side. */
const { test, before, after } = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const H = require('./harness.js'), axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
let S, user;
before(async () => { S = await H.open(); user = await S.server.addUser({ modules: await H.modules(S.server) }, { full_name: 'משתמש לדוגמה' }); await H.organisation(S.server, user, ['expenses', 'upkeep']); });
after(async () => { if (S) await S.stop(); });

/* the screens of the financial strength model are not changed before 31/12/2026. Then these two come out of the list */
const LATER = ['fin-import.js', 'strength-import.js'];
/* These two wait for the changes that are waiting for an approval and touch the same lines. The next patch empties the list */
const NEXT = { 'bank-trial.js': 'banktrial', 'people.js': 'people' };

/* the buttons of the source whose words are fixed, and their label. ${…} is what a person typed, and is not compared */
const wrong = text => [...text.matchAll(/<(button|a)\b[^>]*?\baria-label="([^"]*)"[^>]*>([^<$]{2,40})<\/\1>/g)].map(m => [m[3].trim(), m[2]]).filter(([word, label]) => /[א-ת]/.test(word) && !label.includes(word)).map(x => x.join(' | '));

test('in the code: the label of a button contains the words on it', () => {
  assert.deepEqual(wrong('<button class="btn" aria-label="עריכת ${esc(x)}">עריכה</button><button aria-label="עריכה: ${esc(x)}">עריכה</button><button aria-label="הסרת ${x}">×</button>'), ['עריכה | עריכת ${esc(x)}']);
  const dir = path.join(S.files.root, 'assets'), bad = fs.readdirSync(dir).filter(f => f.endsWith('.js') && !LATER.includes(f) && !NEXT[f]).flatMap(f => wrong(fs.readFileSync(path.join(dir, f), 'utf8')).map(x => f + ': ' + x));
  assert.deepEqual(bad, []);
});

test('every screen of the sample institution: names of buttons, headings of columns, and tables on a laptop', async () => {
  const c = await S.context({ viewport: { width: 1366, height: 768 } }), p = await S.signIn(c, user), bad = {}; let tight = 0;
  await p.goto(S.HOME + '?demo=1'); await S.settle(p);
  for (const id of await H.topics(p)) {
    if (Object.values(NEXT).includes(id)) continue;
    await S.show(p, id); const tabs = p.locator('#main .btabs button:visible');
    for (let i = 0; i < Math.max(1, await tabs.count()); i++) {
      if (i) { await tabs.nth(i).click(); await S.settle(p); }
      if (!await p.evaluate(() => !!window.axe)) await p.evaluate(axe);
      const r = await p.evaluate(async () => {
        const a = await window.axe.run({ include: ['#main'] }, { resultTypes: ['violations'], runOnly: { type: 'rule', values: ['label-content-name-mismatch', 'empty-table-header'] } });
        const T = [...document.querySelectorAll('#main table.tight')].filter(t => t.getClientRects().length);
        return { n: T.length, bad: [...a.violations.flatMap(v => v.nodes.map(n => v.id + ': ' + n.html.slice(0, 140))), ...T.filter(t => t.scrollWidth > t.parentElement.clientWidth + 4).map(t => `a column is hidden, ${t.scrollWidth - t.parentElement.clientWidth} pixels: ${t.tHead.innerText.slice(0, 60)}`)] };
      });
      tight += r.n; if (r.bad.length) bad[`${id}, part ${i + 1}`] = r.bad;
    }
  }
  await c.close(); assert.deepEqual(bad, {}); assert.ok(tight >= 5 - !!NEXT['bank-trial.js'], `only ${tight} of the tables were seen`);
});
