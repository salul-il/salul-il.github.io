/* Text that tries to become part of the page: in what the server returns, in every field, and in files.
   EVIL closes a quote and a tag and adds an element. Wherever the site forgets esc(), the element appears on the page, and
   the watcher in the page tells about it. The page's security policy would still stop a script, but nothing may depend on that.
   Not covered: text that the site itself reads as a fixed word (a kind, a status, a date), because then nothing would open. */
'use strict';
const { before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js'), { PASSWORD } = require('./supabase-stub.js');
/* the engine of the browser makes no difference here, so one is enough */
const test = (name, f) => require('node:test').test(name, { skip: H.BROWSER !== 'chromium' }, f);
const EVIL = `"'></option></textarea></title><b data-evil>`;
let S, user, boss, admin, TOPICS; const NAME = 'דוגמה' + EVIL;
/* runs in the page before the site: remembers every place where the element appeared, also for a moment */
const watch = () => {
  const seen = window.evil = [];
  /* typing that was not saved asks before another screen opens (drafts.js): the answer here is always to go on */
  const look = () => { const ask = document.querySelector('dialog.sure #lv-t'); if (ask) ask.closest('dialog').querySelector('.danger').click();
    for (const e of document.querySelectorAll('[data-evil],a[href^="javascript:" i]')) { if (!e.told_) { e.told_ = true; const p = e.parentElement; seen.push(`${location.hash} in <${p ? p.tagName.toLowerCase() + (p.id ? '#' + p.id : '') + (p.className ? '.' + p.className : '') : ''}>: ${p ? p.innerHTML.slice(0, 160) : ''}`); } } };
  new MutationObserver(look).observe(document, { childList: true, subtree: true });
};
/* the same data, where every text carries EVIL. Left as they are: fixed words, numbers, dates, and the names that connect rows */
const FIXED = /^(id|key|kind|status|state|role|action|act|module|modules|topic|type|cat|group|repeat|src|go|month|year|end|org|org_id|parent|handler|owner|by|user_id|me|mark|table|perms|flags|hours|for|types|roles|deductions|t|c|v|st|cls|over|how|start|email_confirmed|factor_type|aud|url|u)$/;
const PLAIN = /^(|[a-z]\d|x:[a-z]\d|[\d.,:|%+-]+|\d{4}-\d\d-\d\d.*|[0-9a-f]{8}-[0-9a-f-]{27})$/;
const spoil = (v, k = '') => typeof v === 'string' ? (FIXED.test(k) || PLAIN.test(v) && !/^(code|reg_no|phone|number|amuta|doc_no|invoice_no|value)$/.test(k) ? v : v + EVIL)
  : Array.isArray(v) ? v.map(x => spoil(x, k)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spoil(x, k)])) : v;

/* what the user keeps in the browser: one row of everything, so that every list has something to show */
const D0 = '2026-12-20', NOTES = {
  timetable: { v: 1, cur: 'v1', versions: [{ id: 'v1', from: '2026-09-01', to: '2027-06-30', hours: [6, 6, 6, 6, 6, 0], classes: [{ id: 'c1', name: 'ז1' }],
    staff: ['s1', 's2'].map(id => ({ id, name: 'עובד', table: '-1', base: '', others: '', roles: [{ id: 'other', name: 'תפקיד', pct: '10', hours: '1' }], bagrut: [{ subj: 'מקצוע', total: '5', taught: '5', pupils: '20', share: '100', hours: '5' }] })),
    slots: { 's1|0|1': { t: 'front', c: 'c1', b: 'חשבון' }, 's2|0|1': { t: 'front', c: 'c1', b: 'ספרות' }, 's1|1|1': { t: 'stay', c: '', b: '' } }, acts: [{ name: 'פעילות', date: D0, hours: '2', who: 's1' }] }] },
  absence: { v: 1, rows: [{ id: 'a1', who: 's1', from: D0, to: '2026-12-31', type: 'other' }], covers: { 'a1|2026-12-20|1': { by: 'x:e1', st: '' } }, ext: [{ id: 'e1', name: 'ממלא מקום' }], off: [{ name: 'יום חופש', from: '2027-01-05', to: '2027-01-06' }], ind: false, admin: false },
  orgbudget: [{ id: 'b1', name: 'מוסד', year: 'תשפ״ז', frame: '1000', parts: [{ name: 'חלק', amount: '500' }], acts: [{ id: 'x1', cat: 'קטגוריה', name: 'טיול', part: 'חלק', items: [{ name: 'אוטובוס', supplier: 'ספק', plan: '100', actual: '90' }] }] }],
  parents: [{ id: 'p1', name: 'רשימה', year: 'תשפ״ז', kids: [{ id: 'k1', name: 'תלמיד', cls: 'ז1', parent: 'הורה' }], charges: [{ id: 'h1', name: 'חיוב', ag: 1000, due: '2026-10-31', n: 1, cls: '' }], over: {}, pays: [{ id: 'y1', kid: 'k1', date: '2026-11-01', ag: 400, c: '', how: 'מזומן', note: 'הערה' }] }],
  cash: { accounts: [{ id: 'n1', name: 'חשבון', line: 0, rows: [{ date: D0, text: 'תנועה', ref: 'אסמכתא', net: 100, bal: 100 }], manual: { bal: 100, date: D0 } }], plan: [{ id: 'l1', kind: 'exp', name: 'הוצאה', ag: 100, amount: 100, date: '2026-12-28', from: '2026-12-28', every: 'once' }], end: 'school', parents: false, rate: '100', supp: false, suppDay: '10' },
  fundtrack: { funds: [{ id: 'f1', name: 'קופה', kind: 'pension', from: '2026-10' }], rows: { 'f1|2026-11': { rep: '100', dep: '90', note: 'הערה' } }, pay: {} },
  scenarios: Object.fromEntries(['-', '123456'].map(k => [k, { year: 2026, base: { students: '30', income: '1000' }, list: [{ name: 'תרחיש' }], cur: 0, src: 'מקור' }])),
  monthly: { to: 'הבעלות', hide: {}, text: { 'i123456:2026-12': { add: 'תוספת', note: 'הערה' }, 'all:2026-12': { add: 'תוספת', note: 'הערה' } } },
};

before(async () => {
  if (H.BROWSER !== 'chromium') return;
  S = await H.open(); const all = await H.modules(S.server), q = (s, v) => S.server.root.query(s, v);
  user = await S.server.addUser({ modules: all, max_institutions: 3, institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }], org_name: 'ארגון', request_note: 'הערה', org_role: 'תפקיד' }, { full_name: 'משתמש לדוגמה' });
  await H.organisation(S.server, user, ['expenses', 'upkeep']);
  admin = Object.assign(await S.server.addUser({ role: 'admin' }, { full_name: 'מנהל לדוגמה' }), { admin: true });
  /* something to show in the lists */
  const item = (kind, key, data) => q('insert into public.items(user_id,key,kind,data,ts) values($1,$2,$3,$4,1)', [user.id, key, kind, JSON.stringify({ kind, key, ts: 1, ...data })]);
  const org = (await q('select org_id from public.org_members where user_id=$1', [user.id])).rows[0].org_id;
  await q("update public.org_members set title='תפקיד' where user_id=$1", [user.id]);
  boss = await S.server.addUser({}, { full_name: 'מנהל המוסד' });
  await q("insert into public.org_members(org_id,user_id,role,title) values($1,$2,'manager','הנהלה')", [org, boss.id]);
  const mate = await S.server.addUser({}, { full_name: 'חבר לדוגמה' });
  await q("insert into public.org_members(org_id,user_id,role,title,perms) values($1,$2,'staff','מזכירות','{\"expenses\":\"write\",\"upkeep\":\"write\"}')", [org, mate.id]);
  await q("insert into public.org_invites(org_id,email,role,title,perms,invited_by,expires_at) values($1,'invited@test.invalid','staff','תפקיד','{\"expenses\":\"write\"}',$2,now()+interval '7 days')", [org, user.id]);
  const other = (await q("insert into public.orgs(kind,name,modules,license_until) values('owner','בעלות אחרת','{expenses}','2099-01-01') returning id")).rows[0].id;
  await q("insert into public.org_invites(org_id,email,role,title,perms,invited_by,expires_at) values($1,$2,'staff','תפקיד','{\"expenses\":\"write\"}',$3,now()+interval '7 days')", [other, user.email, mate.id]);
  const data = { title: 'כותרת', category: 'קטגוריה', supplier: 'ספק', note: 'הערה', place: 'מקום', date: '2026-12-01', until: '2026-12-31', invoice_no: '77', doc_no: '88', pay_to: 'supplier', file_hash: '', items: [{ name: 'פריט', supplier: 'ספק', plan: 100, qty: '3' }] };
  for (const [kind, status] of [['activity', 'submitted'], ['activity', 'approved'], ['expense', 'submitted'], ['expense', 'approved'], ['expense', 'paid'], ['contract', 'submitted'], ['report', 'submitted'], ['order', 'submitted'], ['repair', 'open'], ['repair', 'done']]) {
    const id = (await q('insert into public.org_requests(org_id,kind,status,amount,data,paid_on,created_by,changed_by) values($1,$2,$3,100,$4,$5,$6,$6) returning id', [org, kind, status, JSON.stringify(data), status === 'paid' ? '2026-12-10' : null, mate.id])).rows[0].id;
    await q("insert into public.org_request_steps(request_id,by_user,action,note,seen) values($1,$2,'submit','הערת שלב',$3)", [id, mate.id, JSON.stringify({ rev: 1, amount: 100, data })]);
  }
  await q("insert into public.client_errors(id,version,screen,place,message) values('x','1','loan','מקום','הודעה') on conflict do nothing");
  await q("insert into public.license_packages(name,months,modules,ready,max_institutions) values('חבילה',12,'{loan}',true,1) on conflict do nothing");
  await q("insert into public.setup_requests(user_id,institutions) values($1,$2)", [mate.id, JSON.stringify([{ code: '123456', name: 'מוסד מבוקש', amuta: '580000008', amuta_name: 'עמותה מבוקשת' }])]);
  await q("insert into public.mail_drafts(user_id,inst,kind,mark,open,data) values($1,'123456','doc',repeat('a',64),true,$2),($1,'','confirm',repeat('b',64),true,$3)", [user.id,
    JSON.stringify({ title: 'נושא', from: 'a@test.invalid', origin: 'b@test.invalid', due: '2026-12-30', files: 1, dates: [{ d: '2026-12-30', ctx: 'שורה עם תאריך' }] }), JSON.stringify({ title: 'אישור', link: 'https://mail.google.com/x' })]);
  const text = { title: 'כותרת', text: 'טקסט', who: 'למי', q: 'שאלה', a: 'תשובה', tip: 'טיפ', when: 'מתי', caution: 'זהירות', cat: 'קטגוריה', steps: ['צעד'], prep: ['להכין'], links: [{ u: 'https://example.com/x', t: 'קישור' }], from: '2026-12-28', to: '2026-12-30', repeat: 'none', group: 'deadline', checked: '2026-12-01' };
  for (const [key, kind, more] of [['info:x', 'info'], ['date:x', 'date'], ['faq:x', 'faq', { group: 'faq' }], ['faq:guide', 'faq', { group: 'guide', go: 'loan' }], ['screen:loan', 'screen']])
    await q("insert into public.site_content(key,kind,data,status,visible,note) values($1,$2,$3,'partial',true,'הערה פנימית') on conflict do nothing", [key, kind, JSON.stringify({ ...text, ...more })]);
  await item('topic', 't-example', { name: 'נושא', desc: 'תיאור', fields: 'שדה', formula: '1+1', unit: 'יחידה', result: 'תוצאה' });
  await item('calc', 'c1', { topic: 'loan', label: 'חישוב', value: 'ערך', detail: 'פירוט', inputs: { lp: 'טקסט' } });
  await item('task', 'k1', { name: 'משימה', src: 'self', done: false, due: '2026-12-30' });
  await q("insert into public.support_messages(user_id,topic,body,reply,answered_at) values($1,'question','פנייה לדוגמה','תשובה לדוגמה',now())", [user.id]);
});
after(async () => { if (S) await S.stop(); });

const start = async (u, options) => { const c = await S.context(options); await c.addInitScript(watch); return [c, await S.signIn(c, u)]; };
/* like S.settle, but does not wait for tables to be measured: the watcher goes on looking anyway */
const settle = p => p.evaluate(() => new Promise(done => { let last = '', same = 0; const end = performance.now() + 3000;
  const look = () => { const now = document.querySelector('#main').innerHTML; same = now === last ? same + 1 : 0; last = now; same > 1 || performance.now() > end ? done() : setTimeout(look, 15); }; look(); }));
/* several pages at once, each taking the next screen of the list */
async function each(list, u, run) { const left = [...list]; await Promise.all(Array.from({ length: 4 }, async () => { const [c, p] = await start(u); p.on('dialog', d => d.dismiss().catch(() => {})); while (left.length) await run(p, left.shift()); await c.close(); })); }
const found = async (p, bad) => { for (const x of await p.evaluate(() => window.evil.splice(0))) bad.add(x); };
/* the parts of a screen, one after the other */
async function parts(p, visit) {
  await visit(); const tabs = p.locator('#main .btabs button:visible');
  for (let i = 1; i < await tabs.count(); i++) { await tabs.nth(i).click(); await settle(p); await visit(); }
}
const PEOPLE = async p => { for (const x of ['#g1', '#g2']) if (await p.locator(x).isVisible()) await p.fill(x, 'example-password-1'); if (await p.locator('#pg button').first().isVisible()) { await p.click('#pg button'); await p.waitForSelector('#main .btabs button'); } };
/* buttons that are not pressed: what gives a file, prints, signs out, blocks or deletes */
const SKIP = /הורד|הדפס|יציאה|מחיק|הסר|נעיל|יומן|חסימ|דחי|כיבוי|ניתוק|Google/;
/* a manager of an institution sees its people only after a sign-in in two steps */
const twoSteps = async p => { await S.show(p, 'account'); await p.click('#mfa-on'); await p.fill('#mfa-box [data-in] input', PASSWORD); await p.click('#mfa-box [type=submit]');
  await p.fill('#mfa-box input[autocomplete=one-time-code]', '123456'); await p.click('#mfa-box [type=submit]'); await p.waitForSelector('#mfa-off'); };
/* every button of a screen that opens something, each on a fresh screen. The list of users can change in between,
   because the other files run at the same time: only a button with the same words is pressed, or another user would be blocked */
async function press(p, id, bad, tab) {
  const open = async () => { await S.show(p, 'loan'); await S.show(p, id); if (tab) { await p.click(tab); await settle(p); } };
  const names = await p.evaluate(skip => [...document.querySelectorAll('#main button')].map((b, i) => [i, b.dataset.ask || !b.getClientRects().length || new RegExp(skip).test(b.textContent) ? '' : b.textContent.trim()]).filter(x => x[1]), SKIP.source), done = {};
  for (const [i, name] of names) {
    done[name] = (done[name] || 0) + 1; if (done[name] > 2) continue;
    await open(); if (await p.evaluate(([i, name]) => { const b = document.querySelectorAll('#main button')[i]; if (!b || b.textContent.trim() !== name) return false; b.click(); return true; }, [i, name])) { await settle(p); await found(p, bad); }
  }
}

test('text from the server', async () => {
  const bad = new Set(), answer = S.server.answer;
  S.server.answer = async (m, url, ...x) => { const [s, b] = await answer(m, url, ...x); return [s, s < 300 && /\/rest\/v1\/|auth\/v1\/user/.test(url) ? spoil(b) : b]; };
  try {
    await Promise.all([user, boss, admin].map(async who => {
      const [c, p] = await start(who); if (who === user) TOPICS = await H.topics(p);
      const list = who === boss ? ['dashboard', 'members', 'expenses', 'upkeep'] : ['dashboard', 'license', 'account', 'activity', 'support', 'mailin', 'info', 'calendar', 'help', 'members', ...await H.topics(p)];
      if (who === user) await p.evaluate(async notes => { const u = await window.Backend.uid(); for (const [k, x] of Object.entries(notes)) await window.LocalFiles.setNote(u, k, x); }, spoil(NOTES));
      assert.ok(who !== user || /data-evil/.test(await p.locator('body').innerText()), 'the text does not reach the page');
      if (who === boss) await twoSteps(p);
      for (const id of list) { await S.show(p, id); if (id === 'people') await PEOPLE(p); await parts(p, () => found(p, bad)); if (/^(members|expenses|upkeep|info|mailin|calendar|help|support)$/.test(id)) await press(p, id, bad); }
      if (who === admin) for (const id of ['', '#aud', '#asup', '#aerr', '#asig']) {
        await S.show(p, 'dashboard'); await S.show(p, 'admin'); await p.waitForSelector('.urow'); if (id) await p.click(id); else for (const b of await p.locator('.urow button').all()) if (await b.isVisible()) { await b.click(); break; }
        await settle(p); await found(p, bad); await press(p, 'admin', bad, id);
      }
      await c.close();
    }));
  } finally { S.server.answer = answer; }
  assert.deepEqual([...bad], []);
});

test('text in every field', async () => {
  const bad = new Set();
  await each(['dashboard', 'new-topic', 'support', 'search', 'license', 'members', ...TOPICS], user, async (p, id) => {
    await S.show(p, id); if (id === 'people') await PEOPLE(p);
    await parts(p, async () => {
      for (let round = 0; round < 2; round++) {                       // the second time also fills what the first one added
        await p.evaluate(v => { for (const e of document.querySelectorAll('#main input, #main textarea')) {
          if (!e.getClientRects().length || e.disabled || e.readOnly || !/^(text|search|textarea|email|tel|url|number|date|month)$/.test(e.type)) continue;
          /* a proper number or date where one is asked for, or the form would refuse the text next to it */
          const own = e.type === 'date' ? '2026-12-20' : e.type === 'month' ? '2026-12' : e.dataset.check ? '123456782' : e.type === 'number' || /numeric|decimal/.test(e.inputMode) ? '12' : v;
          if (own !== v && e.value) continue;
          e.value = own; for (const t of ['input', 'change', 'blur']) if (e.isConnected) e.dispatchEvent(new Event(t, { bubbles: t !== 'blur' })); } }, NAME);
        await settle(p); await found(p, bad);
        const n = await p.locator('#main .btn').count();
        for (let i = 0; i < Math.min(n, 12); i++) {
          if (await p.evaluate(([i, skip]) => { const b = document.querySelectorAll('#main .btn')[i]; if (!b || b.disabled || b.tagName !== 'BUTTON' || b.closest('.btabs') || b.dataset.ask || !b.getClientRects().length || new RegExp(skip).test(b.textContent)) return false; b.click(); return true; }, [i, SKIP.source])) await settle(p);
          await p.keyboard.press('Escape');
          if (await p.evaluate(id => location.hash.slice(1) !== id, id)) await S.show(p, id);
        }
        await found(p, bad);
      }
    });
  });
  assert.deepEqual([...bad], []);
});

/* tables with the headings that the screens look for */
const wide = (n, o) => Object.assign(Array(n).fill(''), o), D = '01/09/2026';
const FILES = {
  trial: [['קוד מיון', 'שם מיון', 'חשבון', 'שם חשבון', 'חובה', 'זכות'], ['1', NAME, '1001', NAME, '100', ''], [NAME, 'הכנסות', NAME, NAME, '', '300']],
  mitar: [['חודש תחולה', 'חודש חישוב', 'סמל מוטב', 'תאור נושא', 'סך הכל מגיע', 'שולם', 'יתרת ביצוע החודש'], ['01/2026', '02/2026', NAME, NAME, '0', '40', '40']],
  sacal: [wide(21, { 0: 'h' }), wide(21, { 10: D, 11: 'א', 12: NAME, 15: 30, 16: 1.5, 17: 100, 20: 4500 }), wide(21, { 10: D, 11: NAME, 12: '1', 15: 30, 16: 1.5, 17: 100, 20: 4500 })],
  mucarim: [wide(21, { 0: 'h' }), wide(21, { 1: D, 6: 35, 8: NAME, 11: 1, 13: 1000, 14: 1000 })],
  people: [['מספר זהות', 'שם משפחה', 'שם פרטי', 'שם', 'כיתה', 'תאריך כניסה', 'סכום', 'תאריך', 'בנק', 'סניף', 'חשבון', 'כתובת', 'אסמכתא', 'הורה', 'טלפון'],
    ['123456782', NAME, NAME, NAME, 'יא1', D, '100', D, '12', '600', '123456', NAME, NAME, NAME, NAME], [NAME, NAME, NAME, NAME, NAME, NAME, NAME, NAME, NAME, NAME, NAME, NAME, NAME, NAME, NAME]],
  bank: [['תאריך', 'תאריך ערך', 'תיאור', 'אסמכתא', 'חובה', 'זכות', 'יתרה'], [D, D, NAME, NAME, '', '100', '100'], ['02/09/2026', '02/09/2026', NAME, NAME, '40', '', '60']],
  pays: [['תאריך תשלום', 'שנה', 'חודש', 'נושא', 'מוסד', 'סכום', 'גוף'], [D, '2026', '09/2026', NAME, NAME, '100', NAME]],
  headings: [[NAME, NAME + '2', NAME + '3'], [NAME, NAME, NAME]],
};
test('text in files, in their headings and in their names', async () => {
  const bad = new Set(); let sent = 0;
  await each(TOPICS, user, async (p, id) => {
    await S.show(p, id); if (id === 'people') await PEOPLE(p);
    if (id === 'audit') { await p.fill('#aun', 'עמותה לדוגמה'); await p.fill('#auno', '580000008'); await p.click('#aunew [type=submit]'); await p.waitForSelector('#aufs'); }
    await parts(p, async () => {
      for (const [name, rows] of Object.entries(FILES)) {
        const file = { name: `${name}_9_2026 "'><b data-evil>.csv`, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(x => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\r\n')) };
        for (let i = 0; i < await p.locator('#main input[type=file]').count(); i++) {
          const f = p.locator('#main input[type=file]').nth(i); if (/^\.(mosdit|pdf|json)$/.test(await f.getAttribute('accept') || '')) continue;
          await f.setInputFiles(file); sent++; await settle(p); await found(p, bad);
          const go = await p.evaluate(skip => { let n = 0; for (const b of document.querySelectorAll('#main .btn')) if (b.tagName === 'BUTTON' && b.isConnected && !b.disabled && b.getClientRects().length && /קליט|הוספ|אישור|שמירה|כניסה/.test(b.textContent) && !new RegExp(skip).test(b.textContent)) { b.click(); n++; } return n; }, SKIP.source);
          if (go) { await settle(p); await found(p, bad); }
          if (await p.evaluate(id => location.hash.slice(1) !== id, id)) await S.show(p, id);
        }
      }
    });
  });
  assert.ok(sent > 100, 'only ' + sent + ' files were read'); assert.deepEqual([...bad], []);
});

/* screens that open only after some work: a saved card, a backup, a search, the first sign-in */
test('text in screens that open after some work', async () => {
  const bad = new Set(), [c, p] = await start(user), look = async () => { await settle(p); await found(p, bad); };
  const seen = async (t = 'data-evil') => { assert.deepEqual([...bad], []); assert.match(await p.locator('#main').innerText(), new RegExp(t)); };
  await S.show(p, 'payments');
  const card = async account => { for (const [k, v] of Object.entries({ name: NAME, id: '123456782', phone: '0500000000', address: NAME, bank: '12', branch: '600', account })) await p.fill(`[data-s=${k}]`, v); await p.click('#sf [type=submit]'); await look(); };
  await card('123456'); await seen(); await p.locator('[data-se]').first().click(); await card('654321'); await seen('השתנה');
  for (const t of await p.locator('#main .btabs button').all()) { await t.click(); await look(); if (await p.locator('#pa').count()) { await p.fill('#pa', '100'); await p.click('#pf [type=submit]'); await look(); await seen(); } }
  await S.show(p, 'students');
  await p.fill('[data-s=id]', '123456782'); await p.fill('[data-s=name]', NAME); await p.selectOption('[data-s=g]', '9'); await p.fill('[data-s=track]', '12'); await p.click('#main form [type=submit]'); await look(); await seen();
  await parts(p, look);
  await p.fill('#q', 'data-evil'); await look(); await seen(); await p.fill('#q', '');
  /* a backup of names that carry the text, and what the restore shows of it */
  await p.evaluate(async notes => { const u = await window.Backend.uid(); for (const [k, x] of Object.entries(notes)) await window.LocalFiles.setNote(u, k, x); }, spoil(NOTES));
  await S.show(p, 'backup'); await look();
  for (const id of ['absence', 'parents', 'cash', 'orgbudget', 'scenarios', 'monthly']) { await S.show(p, id); await parts(p, async () => { await look(); for (const b of await p.locator('#main .link:visible').all()) if (/שינוי|פירוט|הודעה|עריכה/.test(await b.textContent().catch(() => ''))) { await b.click({ timeout: 1000 }).catch(() => {}); await look(); break; } }); }
  await c.close(); assert.deepEqual([...bad], []);
});

test('no script error, and no request to another site', () => {
  assert.deepEqual([...new Set(S.problems)], []);
});
