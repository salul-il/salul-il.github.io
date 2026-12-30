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
/* runs in the page before the site: remembers every place where the element appeared, also for a moment. A question that shows ${…} is code that was never filled in */
const watch = () => {
  const seen = window.evil = [];
  /* typing that was not saved asks before another screen opens (drafts.js): the answer here is always to go on */
  const look = () => { const ask = document.querySelector('dialog.sure #lv-t'); if (ask) ask.closest('dialog').querySelector('.danger').click();
    for (const e of document.querySelectorAll('[data-evil],a[href^="javascript:" i],[data-ask*="${"]')) { if (!e.told_) { e.told_ = true; const p = e.parentElement; seen.push(`${location.hash} in <${p ? p.tagName.toLowerCase() + (p.id ? '#' + p.id : '') + (p.className ? '.' + p.className : '') : ''}>: ${p ? p.innerHTML.slice(0, 160) : ''}`); } } };
  new MutationObserver(look).observe(document, { childList: true, subtree: true });
};
/* the same data, where every text carries EVIL. Left as they are: fixed words, numbers, dates, and the names that connect rows */
const FIXED = /^(id|key|kind|status|state|role|action|act|module|modules|topic|type|cat|group|repeat|src|go|month|year|end|org|org_id|parent|handler|owner|by|user_id|me|mark|table|perms|flags|hours|for|types|roles|deductions|t|c|v|st|cls|over|how|start|email_confirmed|factor_type|aud|url|u)$/;
const PLAIN = /^(|[a-z]\d|x:[a-z]\d|[\d.,:|%+-]+|\d{4}-\d\d-\d\d.*|[0-9a-f]{8}-[0-9a-f-]{27})$/;
const spoil = (v, k = '') => typeof v === 'string' ? (FIXED.test(k) && (k === 'year' || !/[א-ת]/.test(v)) || PLAIN.test(v) && !/^(code|reg_no|phone|number|amuta|doc_no|invoice_no|value|file_hash)$/.test(k) ? v : v + EVIL)
  : Array.isArray(v) ? v.map(x => spoil(x, k)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spoil(x, k)])) : v;

/* what the user keeps in the browser: one row of everything, so that every list has something to show */
const D0 = '2026-12-20', NOTES = {
  timetable: { v: 1, cur: 'v1', versions: [{ id: 'v1', from: '2026-09-01', to: '2027-06-30', hours: [6, 6, 6, 6, 6, 0], classes: [{ id: 'c1', name: 'ז1' }],
    staff: ['s1', 's2'].map(id => ({ id, name: 'עובד', table: '-1', base: '', others: '', roles: [{ id: 'other', name: 'תפקיד', pct: '10', hours: '1' }], bagrut: [{ subj: 'מקצוע', total: '5', taught: '5', pupils: '20', share: '100', hours: '5' }] })),
    slots: { 's1|0|1': { t: 'front', c: 'c1', b: 'חשבון' }, 's2|0|1': { t: 'front', c: 'c1', b: 'ספרות' }, 's1|1|1': { t: 'stay', c: '', b: '' } }, acts: [{ name: 'פעילות', date: D0, hours: '2', who: 's1' }] }] },
  absence: { v: 1, rows: [{ id: 'a1', who: 's1', from: D0, to: '2026-12-31', type: 'other' }], covers: { 'a1|2026-12-20|1': { by: 'x:e1', st: '' } }, ext: [{ id: 'e1', name: 'ממלא מקום' }], off: [{ name: 'יום חופש', from: '2027-01-05', to: '2027-01-06' }], ind: false, admin: false },
  orgbudget: [{ id: 'b1', name: 'מוסד', year: 'תשפ״ז', frame: '1000', parts: [{ name: 'חלק', amount: '500' }], acts: [{ id: 'x1', cat: 'קטגוריה', name: 'טיול', part: 'חלק', items: [{ name: 'אוטובוס', supplier: 'ספק', plan: '100', actual: '90' }] }] }],
  parents: [{ id: 'p1', name: 'רשימה', year: 'תשפ״ז', kids: [{ id: 'k1', name: 'תלמיד', cls: 'ז1', parent: 'הורה' }], charges: [{ id: 'h1', name: 'חיוב', ag: 1000, due: '2026-10-31', n: 1, cls: '' }], over: {}, pays: [{ id: 'y1', kid: 'k1', date: '2026-11-01', ag: 400, c: '', how: 'מזומן', note: 'הערה' }] }],
  cash: { accounts: [{ id: 'n1', name: 'חשבון', line: 0, rows: [{ date: D0, text: 'תנועה', ref: 'אסמכתא', net: 100, bal: 100 }], manual: { bal: 100, date: D0 } }, { id: 'n2', name: 'חשבון שני', line: 5, rows: [], manual: { bal: 50, date: D0 } }], plan: [{ id: 'l1', kind: 'exp', name: 'הוצאה', ag: 100, amount: 100, date: '2026-12-28', from: '2026-12-28', every: 'once' }], end: 'school', parents: false, rate: '100', supp: false, suppDay: '10' },
  banktrial: { by: { '': { own: { 'חשבון|חשבון שני|2026-12-20|2026-12-20|100|1': true }, sec: { '-תנועה': 'inc_other' } } } },
  fundtrack: { funds: [{ id: 'f1', name: 'קופה', kind: 'pension', from: '2026-10' }], rows: { 'f1|2026-11': { rep: '100', dep: '90', note: 'הערה' } }, pay: {} },
  'vacation-bodies': { list: [{ inst: '123456', rate: '100', types: [{ name: 'סוג כיתה', n: '1' }], vacs: [{ name: 'חופשה', from: '2027-01-10', to: '2027-01-12', off: '', ent: '', hours: [{ basic: '5' }], inst: {} }] }] },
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
  await q("update public.orgs set code='123456', reg_no='580000008' where id=$1", [org]);
  boss = await S.server.addUser({}, { full_name: 'מנהל המוסד' });
  await q("insert into public.org_members(org_id,user_id,role,title) values($1,$2,'manager','הנהלה')", [org, boss.id]);
  const mate = await S.server.addUser({}, { full_name: 'חבר לדוגמה' });
  await q("insert into public.org_members(org_id,user_id,role,title,perms,valid_until) values($1,$2,'staff','מזכירות','{\"expenses\":\"write\",\"upkeep\":\"write\"}','2099-01-01')", [org, mate.id]);
  await q("insert into public.org_invites(org_id,email,role,title,perms,invited_by,expires_at) values($1,'invited@test.invalid','staff','תפקיד','{\"expenses\":\"write\"}',$2,now()+interval '7 days')", [org, user.id]);
  const other = (await q("insert into public.orgs(kind,name,modules,license_until) values('owner','בעלות אחרת','{expenses}','2099-01-01') returning id")).rows[0].id;
  await q("insert into public.org_invites(org_id,email,role,title,perms,invited_by,expires_at) values($1,$2,'staff','תפקיד','{\"expenses\":\"write\"}',$3,now()+interval '7 days')", [other, user.email, mate.id]);
  /* an owner with an institution of its own, and the same manager */
  await q("insert into public.orgs(kind,parent,name,code,modules) values('institution',$1,'מוסד של בעלות','654321','{expenses}')", [other]);
  await q("insert into public.org_members(org_id,user_id,role,title) values($1,$2,'manager','הנהלה')", [other, boss.id]);
  const data = { title: 'כותרת', category: 'קטגוריה', supplier: 'ספק', note: 'הערה', place: 'מקום', date: '2026-12-01', until: '2026-12-31', invoice_no: '77', doc_no: '88', pay_to: 'supplier', file_hash: 'a'.repeat(64), doc_kind: 'demand', items: [{ name: 'פריט', supplier: 'ספק', plan: 100, qty: '3' }] };
  let doc = 80;
  for (const [kind, status] of [['activity', 'submitted'], ['activity', 'approved'], ['expense', 'submitted'], ['expense', 'approved'], ['expense', 'paid'], ['contract', 'submitted'], ['report', 'submitted'], ['order', 'submitted'], ['repair', 'open'], ['repair', 'done']]) {
    data.doc_no = String(++doc);
    const id = (await q('insert into public.org_requests(org_id,kind,status,amount,data,paid_on,created_by,changed_by) values($1,$2,$3,100,$4,$5,$6,$6) returning id', [org, kind, status, JSON.stringify(data), status === 'paid' ? '2026-12-10' : null, mate.id])).rows[0].id;
    await q("insert into public.org_request_steps(request_id,by_user,action,note,seen) values($1,$2,'submit','הערת שלב',$3)", [id, mate.id, JSON.stringify({ rev: 1, amount: 100, data })]);
    if (/approved|paid/.test(status)) await q("insert into public.org_request_steps(request_id,by_user,action,note,seen) values($1,$2,'approve','הערת אישור',$3)", [id, mate.id, JSON.stringify({ rev: 1, amount: 100, data })]);
  }
  await q("insert into public.activity_log(user_id,action,detail) values($1,'פעולה','פירוט')", [user.id]);
  await q('insert into public.deletion_requests(user_id) values($1)', [user.id]);
  await q("insert into public.signin_log(user_id,kind,aal,method,ip,agent,flags,checked_at,mailed_at) values($1,'signin','aal1','password','203.0.113.9','דפדפן',$2,now(),now()),($1,'codes',null,null,null,'דפדפן',$3,now(),null)", [mate.id, ['device', 'network'], ['codes']]);
  await q("insert into public.admin_devices(key_hash,agent,name) values(repeat('c',64),'דפדפן','מחשב') on conflict do nothing");
  await q("insert into public.client_errors(id,version,screen,place,message) values('x','1','loan','מקום','הודעה') on conflict do nothing");
  await q("insert into public.license_packages(name,months,modules,ready,max_institutions) values('חבילה',12,'{loan}',true,1) on conflict do nothing");
  await q("insert into public.setup_requests(user_id,institutions) values($1,$2)", [mate.id, JSON.stringify([{ code: '123456', name: 'מוסד מבוקש', amuta: '580000008', amuta_name: 'עמותה מבוקשת' }])]);
  await q("insert into public.mail_drafts(user_id,inst,kind,mark,open,data) values($1,'123456','doc',repeat('a',64),true,$2),($1,'','confirm',repeat('b',64),true,$3)", [user.id,
    JSON.stringify({ title: 'נושא', from: 'a@test.invalid', origin: 'b@test.invalid', due: '2026-12-30', files: 1, dates: [{ d: '2026-12-30', ctx: 'שורה עם תאריך' }] }), JSON.stringify({ title: 'אישור', link: 'https://mail.google.com/x' })]);
  const FLOW = { year: 2027, stages: [{ t: 'שלב', steps: [{ id: 'one', t: 'צעד', more: ['פירוט'], who: 'מי', by: '2027-01-15', scope: 'למי', note: 'הערה', go: 'loan', src: [{ t: 'מקור', u: 'https://example.com/z' }] }] }],
    cases: { ask: 'שאלה', note: 'הערה', list: [{ id: 'a', t: 'מקרה', when: ['מתי'], how: 'איך', docs: [{ t: 'מסמך', more: 'פירוט', src: [{ t: 'מקור' }] }], note: 'הערה' }] } };
  const text = { title: 'כותרת', text: 'טקסט', who: 'למי', q: 'שאלה', a: 'תשובה', tip: 'טיפ', when: 'מתי', caution: 'זהירות', cat: 'קטגוריה', steps: ['צעד'], prep: ['להכין'], links: [{ u: 'https://example.com/x', t: 'קישור' }], from: '2026-12-28', to: '2026-12-30', repeat: 'year', src: [{ u: 'https://example.com/y', t: 'מקור' }, { t: 'מקור בלי קישור' }], group: 'deadline', checked: '2026-12-01' };
  for (const [key, kind, more] of [['info:r-x-01', 'info', { subj: 'x', name: 'נושא', n: 1, at: ['loan'], rules: [{ id: 'a-1', t: 'כותרת', x: 'נוהל', who: 'מנהל', for: 'למי', when: 'מתי', steps: ['צעד'], cond: 'תנאי', not: 'לא', form: 'טופס', calc: 'חישוב', dl: 'מועד', by: '2027-01-15', loss: 'סנקציה', yr: 'שנה', src: 'מקור', u: 'https://example.com/z', read: '2026-12-20', warn: 'סתירה' }] }], ['info:x', 'info', { flow: FLOW }], ['date:x', 'date'], ['faq:x', 'faq', { group: 'faq' }], ['faq:guide', 'faq', { group: 'guide', go: 'loan' }], ['screen:loan', 'screen'], ['screen:license', 'screen']])
    await q("insert into public.site_content(key,kind,data,status,visible,note) values($1,$2,$3,'partial',true,'הערה פנימית') on conflict(key) do update set data=excluded.data", [key, kind, JSON.stringify({ ...text, ...more })]);
  await item('topic', 't-example', { name: 'נושא', desc: 'תיאור', fields: 'x|שדה' + EVIL + '|5', formula: 'x*2', unit: 'יחידה', resLabel: 'תוצאה' });
  await item('calc', 'c1', { topic: 'loan', label: 'חישוב', value: 'ערך', detail: 'פירוט', inputs: { lp: 'טקסט' } });
  await item('docs', 'docs-123456', { topic: 'docs', inst: '123456', name: 'מוסד לדוגמה', type: 'school', docs: { o1: { s: 'have', x: '2026-12-30' } }, own: { o1: 'מסמך' } });
  await item('docs', 'amuta-580000008', { topic: 'docs', amuta: '580000008', name: 'עמותה לדוגמה', y: {}, docs: {}, mt: { ['m1' + EVIL]: { k: 'board', on: '2026-12-01' } }, ev: { ['e1' + EVIL]: { k: 'board', on: '2026-12-01', d: '2026-12-10' } } });
  await item('task', 'k1', { name: 'משימה', src: 'self', done: false, due: '2026-12-30' });
  await q("insert into public.support_messages(user_id,topic,body,reply,answered_at) values($1,'question','פנייה לדוגמה','תשובה לדוגמה',now())", [user.id]);
});
after(async () => { if (S) await S.stop(); });

/* the public registry of schools and associations is text from outside too */
const BRANCHES = [10, 12].flatMap(b => Array.from({ length: 999 }, (_, i) => ({ Bank_Code: b, Branch_Code: i + 1, Branch_Name: NAME, City: NAME, Close_Date: '01/02/2020' })));
const registry = c => c.route('https://data.gov.il/**', r => { const f = new URL(r.request().url()).searchParams.get('filters');
  if (!f) return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, result: { total: BRANCHES.length, records: BRANCHES } }) });   // the list of bank branches
  const [k, n] = Object.entries(JSON.parse(f))[0];
  return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, result: { records: n.map(x => ({ [k]: x, SHEM_MOSAD: NAME, SHEM_RASHUT: NAME, ISV_SHEM_ISHUV: NAME, TEUR_MAMAD: NAME, 'שם עמותה בעברית': NAME, 'סטטוס עמותה': NAME, 'שם חברה': NAME })) } }) }); });
const start = async (u, options) => { const c = await S.context(options); await registry(c); await c.addInitScript(watch); return [c, await S.signIn(c, u)]; };
/* like S.settle, but does not wait for tables to be measured: the watcher goes on looking anyway */
const settle = p => S.settle(p, quiet), quiet = p => p.evaluate(() => new Promise((done, fail) => { let last = '', same = 0; const end = performance.now() + 3000;
  const look = () => { const main = document.querySelector('#main'); if (!main) return fail(new Error('the screen is gone')); const now = main.innerHTML; same = now === last ? same + 1 : 0; last = now; same > 1 || performance.now() > end ? done() : setTimeout(look, 15); }; look(); }));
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
/* every button of a screen, each on a fresh screen. One with data-ask only opens the question, and the question is not answered. The list of users can change in between,
   because the other files run at the same time: only a button with the same words is pressed, or another user would be blocked */
async function press(p, id, bad, tab) {
  const open = async () => { await S.show(p, 'loan'); await S.show(p, id); if (tab) { await p.click(tab); await settle(p); } };
  const names = await p.evaluate(skip => [...document.querySelectorAll('#main button')].map((b, i) => [i, !b.getClientRects().length || !b.dataset.ask && new RegExp(skip).test(b.textContent) ? '' : b.textContent.trim()]).filter(x => x[1]), SKIP.source), done = {};
  for (const [i, name] of names) {
    done[name] = (done[name] || 0) + 1; if (done[name] > 2) continue;
    await open(); if (await p.evaluate(([i, name]) => { const b = document.querySelectorAll('#main button')[i]; if (!b || b.textContent.trim() !== name) return false; b.click(); return true; }, [i, name])) { await settle(p); await found(p, bad); }
  }
}

test('text from the server', async () => {
  const bad = new Set(), answer = S.server.answer;
  S.server.answer = async (m, url, ...x) => { const [s, b] = await answer(m, url, ...x); if (/rpc\/mail_in_list/.test(url) && s < 300) Object.assign(b, { address: 'in@test.invalid', boxes: [{ inst: '123456', code: 'a'.repeat(20), senders: ['a@test.invalid'] }] });
    if (/audit_log\?.*code/.test(url)) return [200, spoil([{ at: '2026-12-20T10:00:00Z', actor: 'x', actor_email: 'a@test.invalid', detail: { what: 'קובץ', rows: 3, code: 'ABCD2345' } }])];
    /* the first sign-in to the managers' list of devices approves one by one; here all of them are approved */
    if (/rpc\/admin_list_devices/.test(url) && s < 300) b.forEach((d, i) => Object.assign(d, { approved_at: d.created_at, mine: !i, name: i % 2 ? '' : 'מחשב', agent: 'דפדפן' }));
    if (/rpc\/admin_list_signins/.test(url) && s < 300) b.forEach(r => Object.assign(r, { device: 'מכשיר', agent: 'דפדפן' }));
    if (/rpc\/req_list/.test(url) && s < 300) { b.orgs.forEach(o => Object.assign(o, { top: true, manages: true, write: true, pays: true })); b.rows.forEach(r => { r.own = false; }); }
    return [s, s < 300 && /\/rest\/v1\/|auth\/v1\/user/.test(url) ? spoil(b) : b]; };
  try {
    await Promise.all([user, boss, admin].map(async who => {
      const [c, p] = await start(who); if (who === user) TOPICS = await H.topics(p);
      const list = who === boss ? ['dashboard', 'account', 'members', 'expenses', 'upkeep'] : ['dashboard', 'license', 'account', 'activity', 'support', 'mailin', 'info', 'procedure', 'rules', 'calendar', 'help', 'members', ...await H.topics(p)];
      if (who === user) await p.evaluate(async notes => { const u = await window.Backend.uid(); for (const [k, x] of Object.entries(notes)) await window.LocalFiles.setNote(u, k, x); }, spoil(NOTES));
      assert.ok(who !== user || /data-evil/.test(await p.locator('body').innerText()), 'the text does not reach the page');
      if (who === boss) await twoSteps(p);
      for (const id of list) { await S.show(p, id); if (id === 'people') await PEOPLE(p); await parts(p, () => found(p, bad)); if (/^(members|expenses|upkeep|info|procedure|rules|mailin|calendar|help|support)$/.test(id)) await press(p, id, bad); }
      if (who === boss) { await S.show(p, 'members'); for (const v of await p.locator('#mo option').evaluateAll(o => o.map(x => x.value))) { await p.selectOption('#mo', v); await settle(p); await found(p, bad); } }
      if (who === user) { await S.show(p, 'delete-data'); await p.click('#wipe'); await found(p, bad); await p.locator('dialog button').first().click(); }
      if (who === admin) for (const id of ['', '#aud', '#asup', '#aerr', '#asig', '#apk', '#aval']) {
        await S.show(p, 'dashboard'); await S.show(p, 'admin'); await p.waitForSelector('.urow'); if (id) await p.click(id); else for (const b of await p.locator('.urow button:not([data-s])').all()) if (await b.isVisible()) { await b.click(); break; }
        await settle(p); await found(p, bad);
        if (id === '#aud') { await p.fill('#xf-code', 'ABCD2345'); await p.click('#xf-go'); await settle(p); await found(p, bad); }
        await press(p, 'admin', bad, id); if (id) continue;
        for (const x of ['[data-view]', '[data-more]']) { await S.show(p, 'admin'); await p.click('#af [data-f=all]'); await settle(p); await p.locator(x).first().click(); await settle(p); await found(p, bad); }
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

/* files that belong to one another: accounts with amounts that fit the other files, so that the comparisons, the choice of a section and the calculations open too.
   The score itself is not here: the answer of the server is invented, and only shown */
const csv = (name, rows) => ({ name: `${name} "'><b data-evil>.csv`, mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + rows.map(r => r.map(x => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\r\n')) });
const TRIAL = y => [['שם העמותה: ' + NAME], ['לתקופה 01/01/' + y + ' - 31/12/' + y], ['קוד מיון', 'שם מיון', 'חשבון', 'שם חשבון', 'חובה', 'זכות'],
  ['1', 'הכנסות', '1001', 'משרד החינוך ' + NAME, '', '1000'], ['1', 'הכנסות', '1002', NAME, '', '300'], ['1', 'הכנסות', '1003', 'משרד הדתות ' + NAME, '', '200'], ['1', 'הכנסות', '1004', 'תרומות ' + NAME, '50', ''],
  ['2', 'הוצאות', '2001', 'שכר מורים ' + NAME, '700', ''], ['2', 'הוצאות', '2002', NAME, '100', ''], ['3', 'בנקים', '3001', 'בנק ' + NAME, '', '40'], ['4', 'ספקים', '4001', 'ספק ' + NAME, '90', ''],
  ['9', NAME, '9001', 'מעבר ' + NAME, '600', '']];
const PAID = y => [FILES.mitar[0], ...Array.from({ length: 12 }, (_, i) => [`${String(i + 1).padStart(2, '0')}/${y}`, `${String(i + 1).padStart(2, '0')}/${y}`, '123456' + EVIL, i % 2 ? 'הזנת יוח"א' : NAME, '0', '110', '110'])];
test('text in files that are compared with one another', async () => {
  const bad = new Set(), answer = S.server.answer, [c, p] = await start(user), look = async () => { await settle(p); await found(p, bad); };
  const unfold = () => p.evaluate(() => document.querySelectorAll('#main details').forEach(d => { d.open = true; }));
  const put = async (s, ...f) => { await p.setInputFiles(s, f); await p.waitForTimeout(150); await look(); }, text = async (s, re = /data-evil/) => assert.match(await p.locator(s).first().innerText(), re, s);
  /* a name of a category has up to 40 characters */
  const group = async n => { await p.waitForSelector('dialog.pick'); await look(); const on = `dialog.pick [data-g="${n}"]`; if (await p.getAttribute(on, 'aria-expanded') !== 'true') await p.click(on); await look(); };
  const pick = async (n, item, cat) => {
    await group(n);
    if (cat) { await p.click('dialog.pick [data-f="1"]'); await p.fill('#pkn', `"'></option><b data-evil>`); await look(); await p.click('dialog.pick form [type=submit]'); } else await p.locator('dialog.pick .pk-l .pk-i').nth(item).click();
    await p.waitForSelector('dialog.pick', { state: 'detached' }); await look();
  };
  /* the strength screen: a trial balance for two years, a category of the user, a split account, and the files of the ministry */
  await S.show(p, 'strength'); await unfold();
  await put('#tf', csv('מאזן', TRIAL(2025))); await text('#tr'); await text('#ts');
  await put('#gf', csv('מיתר', PAID(2025))); await text('#gr');
  for (const x of await p.locator('[data-gt]').all()) if (await x.isVisible()) { await x.selectOption('שירותים'); await look(); break; }
  await p.click('#gc'); await look();
  await p.locator('#tr [data-ti]').first().click(); await pick(1, 0, true); await text('.tundo');
  await p.locator('#tr [data-ti]').first().click(); await group(1); await text('dialog.pick .pk-r'); await p.locator('dialog.pick [data-cdel]').first().click(); await look(); await p.locator('dialog.pick [data-close]').click(); await look();
  await unfold(); await p.locator('#tr [data-tp]:visible').first().click(); await p.fill('#tpa', '10%'); await p.click('#tpk'); await pick(0, 1); await p.click('#tpg'); await look();
  await unfold(); await p.locator('#tr [data-pk]:visible').nth(0).check(); await p.locator('#tr [data-pk]:visible').nth(1).check(); await p.click('#tbg'); await pick(2, 0);
  await p.selectOption('#ty', 'prev'); await put('#tf', csv('מאזן', TRIAL(2024))); await look(); await text('#yck');
  await put('#rf', csv('דוח', [['מאזן ליום 31 בדצמבר'], ['', '2025', '2024'], ['רכוש שוטף'], ['מזומנים ' + NAME, '100', '90'], [NAME, '40', '30'], ['סהכ', '140', '120'], ['דוח על הפעילויות'], ['', '2025', '2024'], ['הכנסות'], [NAME, '900', '800'], ['הנהלה וכלליות ' + NAME, '50', '40']])); await text('#rr');
  if (await p.locator('#rr [data-rs]').count()) { await p.locator('#rr [data-rs]').first().click(); await pick(0, 0); }
  /* the result, with an answer that is only text */
  const year = y => ({ year: y, months: 12, score: 1, level: NAME, level_name: NAME, warnings: [NAME], summary: {} });
  S.server.answer = async (m, url, ...x) => /rpc\/strength_calc/.test(url) ? [200, { status: 'ok', cur: year(2025), prev: year(2024), change: 0, insights: [{ sev: 'high', text: NAME }],
    detail: { cur: { raw: -1, components: [{ name: NAME, value: NAME, points: 0, max: 1 }], metrics: [{ name: NAME, value: 1, norm: NAME, ok: false }], split: [{ name: NAME, share: 1, budget: 1, actual: 1 }] } } }] : answer(m, url, ...x);
  try {
    for (const y of ['cur', 'prev']) {
      await p.selectOption('#ty', y); await look(); await unfold();
      while (await p.locator('#tr tr.ch [data-ti]').count()) { await p.locator('#tr tr.ch [data-ti]').first().click(); await pick(1, 0); }
      for (let i = 0; i < await p.locator('#tr [data-tc]').count(); i++) await p.locator('#tr [data-tc]').nth(i).check();
    }
    await p.evaluate(() => document.querySelectorAll('#main [data-a][data-y]:invalid').forEach(e => { e.value = '0'; })); await p.click('#fgo'); await p.waitForTimeout(300); await look(); assert.equal(await p.locator('#fst').innerText(), '');
    await text('#fr'); await text('#fd');
  } finally { S.server.answer = answer; }
  /* the payments of the ministry and of other payers, against the trial balance and the bank */
  await S.show(p, 'mitar'); await put('#mf', csv('מיתר', PAID(2025))); await put('#rt', csv('מאזן', TRIAL(2025)));
  await put('#rb', csv('בנק', [FILES.bank[0], ['05/01/2025', '05/01/2025', 'משרד הדתות ' + NAME, NAME, '', '120', '120'], ['06/02/2025', '06/02/2025', NAME, NAME, '', '80', '200'], ['07/03/2025', '07/03/2025', NAME, NAME, '', '100', '300']])); await text('#rout');
  await unfold();
  await put('#gf', csv('פירוט', [['תאריך תשלום', 'תיאור', 'אסמכתא', 'סכום', 'גוף'], ['04/01/2025', NAME, NAME, '120', 'משרד הדתות'], ['04/02/2025', NAME, NAME, '80', NAME], ['04/02/2025', NAME, NAME, '80', NAME]])); await text('#gout');
  for (let i = 0; i < await p.locator('[data-gw]').count(); i++) { await p.locator('[data-gw]').nth(i).selectOption('x'); await p.locator('[data-gx]').first().fill(NAME); await p.locator('[data-gx]').first().blur(); await look(); }
  /* the audit: payroll, positions and funds of the same people */
  await S.show(p, 'audit'); await p.fill('#aun', NAME); await p.fill('#auno', '580000008'); await p.click('#aunew [type=submit]'); await p.waitForSelector('#aufs');
  const who = ['123456782', NAME], many = [
    csv('רשימת העובדים', [['סמל מוסד 123456'], ['ת"ז', 'שם עובד', 'תפקיד', 'השכלה', 'אחוז משרה', 'סמל מוסד'], [NAME], [...who, NAME, NAME, '50', '123456'], ['1', NAME + '2', NAME, NAME, '200', NAME]]),
    csv('דוח עלות שכר', [['01/2025 - 12/2025'], ['ת"ז', 'שם עובד', 'מחלקה', 'ברוטו', 'פנסיה ' + NAME, 'סה"כ עלות'], [...who, NAME, '100', '10', '110'], ['1', NAME + '3', NAME + '2', '100', '10', '150']]),
    csv('נתוני משרה', [['ת"ז', 'שם עובד', 'אחוז משרה', 'מחלקה'], [...who, '60', NAME]]), csv('טופס 126 לשנת 2025', [['ת"ז', 'שם עובד', 'ברוטו'], [...who, '900'], ['2', NAME + '4', '5']]),
    csv('קופות וקרנות', [['ת"ז', 'שם עובד', 'שכר ברוטו', 'שכר לתגמולים', 'הועבר לפנסיה', 'שכר להשתלמות', 'הועבר להשתלמות'], ['לשנת 2025'], [...who, '100', '100', '5', '100', '3']]), csv('מאזן בוחן 2025', TRIAL(2025)), csv(NAME, [[NAME, NAME]])];
  await put('#aufs', ...many); await p.waitForTimeout(800); await look(); await text('#aub');
  for (const k of ['calc', 'score', 'board']) { await p.click(`[data-au="${k}"]`); await look(); if (k === 'calc') { await text('#aub'); await unfold(); await look(); } }
  await c.close(); assert.deepEqual([...bad], []);
});

/* screens that open only after some work: a saved card, a backup, a search, the first sign-in */
test('text in screens that open after some work', async () => {
  await S.server.root.query("insert into public.items(user_id,key,kind,data,ts) values($1,'k9','task',$2,1) on conflict do nothing", [user.id, JSON.stringify({ kind: 'task', key: 'k9', ts: 1, name: NAME, src: 'self', done: false })]);
  const bad = new Set(), [c, p] = await start(user), look = async () => { await settle(p); await found(p, bad); };
  const seen = async (t = 'data-evil') => { assert.deepEqual([...bad], []); assert.match(await p.locator('#main').innerText(), new RegExp(t)); };
  await S.show(p, 'payments');
  const card = async (account, phone = '0500000000') => { for (const [k, v] of Object.entries({ name: NAME, id: '123456782', phone, address: NAME, bank: '12', branch: '600', account })) await p.fill(`[data-s=${k}]`, v); await p.click('#sf [type=submit]'); await look(); };
  await card('123456'); await seen(); await p.locator('[data-se]').first().click(); await card('654321', '0500000001'); await seen('השתנה'); await p.click('#vc'); await look(); await seen('עוד לא אומת'); await p.locator('[data-sv]').first().click(); await look();
  for (const t of await p.locator('#main .btabs button').all()) { await t.click(); await look(); if (await p.locator('#pa').count()) { for (let i = 0; i < 2; i++) { await p.fill('#pa', '100'); await p.click('#pf [type=submit]'); await look(); await seen(); } } }
  for (const [k, v] of Object.entries({ bank: '12', branch: '600', account: '123456' })) await p.fill(`[data-c=${k}]`, v); await look();
  /* another account of the same people, and a phone that changed before it */
  await p.locator('#main .btabs button').first().click(); await look(); await p.locator('[data-sv]').first().click(); await look();
  await S.show(p, 'students');
  await p.fill('[data-s=id]', '123456782'); await p.fill('[data-s=name]', NAME); await p.selectOption('[data-s=g]', '9'); await p.fill('[data-s=track]', '12'); await p.click('#main form [type=submit]'); await look(); await seen();
  await parts(p, look);
  /* the card of one pupil, and the comparison with the files of the ministry */
  await p.locator('#main [data-st=cards]').click(); await look(); await p.locator('[data-ko]').first().click(); await look(); await p.locator('#kc [data-ks]').first().selectOption('have'); await look(); await seen();
  await p.locator('#main [data-st=fund]').click(); await p.setInputFiles('#gf', csv('שכר לימוד', FILES.sacal)); await look(); for (const l of await p.locator('#gl option').evaluateAll(o => o.map(x => x.value))) { await p.selectOption('#gl', l); await look(); }
  await p.locator('#main [data-st=report]').click(); await p.setInputFiles('#tf', csv('הרשימה של המשרד', FILES.people)); await look(); await p.locator('#tr .btn').first().click(); await look(); await p.waitForSelector('#tc');
  /* the file for the new reform: the headings of its own template, with a teacher that has to be corrected */
  await S.show(p, 'ofek'); await p.locator('#main .btabs button', { hasText: 'המרה' }).click(); const [form] = await Promise.all([p.waitForEvent('download'), p.click('#ct')]);
  const heads = (await p.evaluate(async b => { const l = (await window.MosditReaders.xlsx(Uint8Array.from(atob(b), x => x.charCodeAt(0)).buffer))[0].rows; return l.filter(r => r.length > 20).pop(); }, require('node:fs').readFileSync(await form.path()).toString('base64'))).map(String); await p.setInputFiles('#cf', csv('המרה', [heads, heads.map(() => NAME)])); await look(); await seen();
  await p.fill('#q', 'data-evil'); await look(); await seen(); await p.fill('#q', '');
  /* a backup of names that carry the text, and what the restore shows of it */
  await p.evaluate(async notes => { const u = await window.Backend.uid(); for (const [k, x] of Object.entries(notes)) await window.LocalFiles.setNote(u, k, x); }, spoil(NOTES));
  await S.show(p, 'backup'); await look(); await p.fill('#bk-1', 'example-password-1'); await p.fill('#bk-2', 'example-password-1');
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#bk [type=submit]')]); const saved = { name: 'backup.mosdit', mimeType: 'application/json', buffer: require('node:fs').readFileSync(await file.path()) };
  await p.evaluate(async () => { const u = await window.Backend.uid(); for (const k of ['cash', 'parents']) await window.LocalFiles.setNote(u, k, k === 'cash' ? { accounts: [] } : []); });
  await S.show(p, 'loan'); await S.show(p, 'backup'); await p.setInputFiles('#rs-f', saved); await p.fill('#rs-p', 'example-password-1'); await p.click('#rs [type=submit]'); await p.waitForSelector('#rs-l h3'); await look();
  await p.evaluate(async notes => { const u = await window.Backend.uid(); for (const [k, x] of Object.entries(notes)) await window.LocalFiles.setNote(u, k, x); }, spoil(NOTES)); await p.reload(); await p.waitForSelector('#main h1'); await S.loaded(p); // the screens keep in memory what they already read
  for (const id of ['absence', 'parents', 'cash', 'orgbudget', 'scenarios', 'monthly']) { await S.show(p, id); await parts(p, async () => { await look(); for (const b of await p.locator('#main .link:visible').all()) if (/שינוי|פירוט|הודעה|עריכה/.test(await b.textContent().catch(() => ''))) { await b.click({ timeout: 1000 }).catch(() => {}); await look(); break; } }); }
  /* a day with a lesson to fill, and who fills it */
  await S.show(p, 'loan'); await S.show(p, 'absence'); await p.fill('#dd', D0); await p.locator('#dd').blur(); await look(); await p.locator('[data-cv]').first().selectOption('x:e1'); await look(); await seen(); assert.ok(await p.locator('[data-msg]').count());
  /* the timetable of a class, of the institution and of one person */
  await S.show(p, 'timetable'); await p.click('[data-tt=views]'); for (const k of ['class', 'inst', 'person', 'all']) { await p.selectOption('#wk', k); await look(); await seen(); }
  /* the same kind of activity in every year, and a plan of one institution */
  await S.show(p, 'orgbudget'); const kind = await p.locator('#ox option').first().getAttribute('value') || await p.locator('#ox option').first().textContent();
  await p.evaluate(async k => { (await window.OrgBudget.data(await window.Backend.uid()))[0].acts[0].cat = k; }, kind); await S.show(p, 'loan'); await S.show(p, 'orgbudget'); await look(); assert.match(await p.locator('#oxr').innerText(), /data-evil/);
  /* one pupil with charges and payments; amounts that repeat in the bank; an approval on one page */
  await S.show(p, 'parents'); await p.locator('#main .btabs button').first().click(); await p.locator('[data-k]').first().click(); await look(); await p.locator('[data-o]').first().fill('5'); await p.locator('[data-o]').first().blur(); await look(); await seen();
  await S.show(p, 'cash'); await p.click('[data-ct=bank]'); await look();
  const pays = []; for (const m of ['08', '09', '10', '11']) for (const d of ['01', '30']) pays.push([`${d}/${m}/2026`, `${d}/${m}/2026`, NAME, NAME, '', '100', '']);
  await p.locator('#main input[type=file]').first().setInputFiles(csv('בנק', [FILES.bank[0], ...pays])); await look(); await p.click('[data-ct=plan]'); await look(); await seen();
  let kept = false; const answer = S.server.answer; S.server.answer = async (m, url, ...x) => { const [s, b] = await answer(m, url, ...x); return [s, s < 300 && /rpc\/req_list/.test(url) ? spoil(b) : b]; };
  try {
    await S.show(p, 'expenses'); for (const t of await p.locator('#main [data-t]').evaluateAll(l => l.map(b => b.dataset.t))) { await p.click(`#main [data-t="${t}"]`); await look(); for (let i = 0; i < await p.locator('#main [data-a=record]').count() && i < 3; i++) { await p.locator('#main [data-a=record]').nth(i).click(); await look(); kept = kept || /data-evil/.test(await p.locator('#kr').innerText()); await p.click('#kb'); await look(); } }
    assert.ok(kept, 'no approval record was opened');
  } finally { S.server.answer = answer; }
  await c.close(); assert.deepEqual([...bad], []);
});

/* the first sign-in: the names come from the public registry, or are typed when it does not know the number */
test('text in the first sign-in', async () => {
  const bad = new Set(), newcomer = await S.server.addUser({ status: 'pending', license_until: null, org_name: NAME, request_note: NAME, org_role: NAME }, { full_name: NAME }), c = await S.context(), row = {};
  for (const k of ['שם עמותה בעברית', 'כתובת - ישוב', 'סטטוס עמותה', 'SHEM_MOSAD', 'ISV_SHEM_ISHUV', 'TEUR_TAT_SUG_MISGERET', 'TEUR_MAMAD']) row[k] = NAME;
  await c.route('https://data.gov.il/**', r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ success: true, result: { records: [{ ...row, 'מספר עמותה': 580000008, SEMEL_MOSAD: 123456 }] } }) }));
  await c.addInitScript(watch); const p = await c.newPage(); await p.goto(S.HOME); await p.waitForFunction(() => window.turnstile && window.turnstile.o);
  await p.fill('#li-email', newcomer.email); await p.fill('#li-pass', require('./supabase-stub.js').PASSWORD); await p.click('#v-login button[type=submit]'); await p.waitForSelector('#se-in');
  const add = async no => { await p.fill('#se-in', no); await p.click('#se-add [type=submit]'); await p.waitForFunction(() => document.querySelector('#se-in').value === ''); for (const n of await p.locator('[data-name]').all()) await n.fill(NAME); await found(p, bad); };
  await add('580000008'); await add('580000016'); await p.click('#se-next'); await add('123456'); await add('654321'); await p.click('#se-next'); await p.waitForSelector('#se-send'); await found(p, bad);
  assert.match(await p.locator('#v-setup').innerText(), /data-evil/); await p.click('#se-back'); await found(p, bad); await p.click('#se-next'); await p.click('#se-send'); await p.waitForSelector('#v-setup', { state: 'hidden' }); await found(p, bad);
  /* an invitation, before the first sign-in: the names are those that the other institution chose */
  const guest = await S.server.addUser({ status: 'pending', license_until: null }), g = await S.context(), q = (s, v) => S.server.root.query(s, v); await g.addInitScript(watch); const w = await g.newPage();
  const host = (await q("insert into public.orgs(kind,name,modules,license_until) values('owner',$1,'{expenses}','2099-01-01') returning id", [NAME])).rows[0].id;
  await q("insert into public.org_invites(org_id,email,role,title,perms,invited_by,expires_at) values($1,$2,'staff',$3,'{\"expenses\":\"write\"}',$4,now()+interval '7 days')", [host, guest.email, NAME, user.id]);
  await w.goto(S.HOME); await w.waitForFunction(() => window.turnstile && window.turnstile.o); await w.fill('#li-email', guest.email); await w.fill('#li-pass', require('./supabase-stub.js').PASSWORD); await w.click('#v-login button[type=submit]');
  await w.waitForSelector('#v-invite *'); await w.waitForTimeout(300); await found(w, bad); assert.match(await w.locator('#v-invite').innerText(), /data-evil/); await g.close();
  /* the manager compares what was asked with the registry */
  const [a, m] = await start(Object.assign(await S.server.addUser({ role: 'admin' }), { admin: true })); await a.route('https://data.gov.il/**', r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ success: true, result: { records: [{ ...row, 'מספר עמותה': 580000008, SEMEL_MOSAD: 123456 }] } }) }));
  await S.show(m, 'admin'); await m.locator(`[data-lic="${newcomer.id}"]`).click(); await m.waitForSelector('#udata .hist'); await found(m, bad); assert.match(await m.locator('#udata').innerText(), /data-evil/);
  await c.close(); await a.close(); assert.deepEqual([...bad], []);
});

test('no script error, and no request to another site', () => {
  assert.deepEqual([...new Set(S.problems)], []);
});
