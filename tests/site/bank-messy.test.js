/* The names in a bank file are not written as in the lists: cut in the middle, backwards, without a space, with a word more, with the
   name of another person, and with the same amount for everyone. The owner of every movement here is known in advance. One rule: what is
   chosen in advance is never wrong. What is not certain is left for the user. All of it is invented. N=300 for a longer run, SEED=5 for other cases, SHOW=20 to see them. */
'use strict';
const { test, before, after } = require('node:test'), assert = require('assert/strict'), H = require('./harness.js');
let S, p;
const N = +process.env.N || 40;
before(async () => { S = await H.open(); p = await S.signIn(await S.context(), await S.server.addUser({ modules: await H.modules(S.server) })); });
after(async () => { if (S) await S.stop(); });

/* runs in the page. what: parents or suppliers */
const lots = ([what, N, from]) => {
  let seed = from; const R = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }, ri = (a, b) => a + Math.floor(R() * (b - a + 1)), pick = l => l[ri(0, l.length - 1)];
  /* names that hold each other: a letter more, a word more, a name of a bank, a first letter that is also "from" or "to" */
  const F = 'לוי לוין כהן כהנא דקל מדקל ברק ברקאי גל מזרחי זהב רון מרון בן|דוד בר|לב כהן|לוי שלום אורן לאורן בראל ראל'.split(' ').map(x => x.replace('|', ' ')), G = 'דן דנה גל גלי שי שירה רון מרון נועה נועם אבי אביגיל משה דוד טל מיכל מאיר איר חן לביא'.split(' ');
  const flip = s => [...s].reverse().join(''), day = o => new Date(Date.UTC(2026, 8, 1) + o * 864e5).toISOString().slice(0, 10), set = s => s.split(' ').sort().join(' ');
  const out = { rows: 0, sure: 0, right: 0, wrong: [], how: {} }, note = (how, ok, x) => { const h = out.how[how] = out.how[how] || [0, 0, 0]; h[0]++; if (ok == null) return; out.sure++; h[ok ? 1 : 2]++; if (ok) out.right++; else out.wrong.push([how, ...x]); };
  /* how a bank may write a name. Returns [the kind, the text] */
  const write = (name, other, extra, to = 'מ') => { const w = name.split(' '), pre = pick(['העברה ' + to, 'זיכוי מיידי ', 'הפקדת שיק ', to === 'מ' ? 'העב. מאת ' : 'העב. ל', '']); let t = R() < .5 ? name : w.slice().reverse().join(' ');
    switch (pick(['as is', 'as is', 'cut', 'cut', 'backwards', 'no space', 'one word', 'word more', 'for', 'bank', 'dates', 'reason'])) {
      case 'cut': return ['cut', (pre + t).slice(0, -ri(1, Math.max(1, t.length - 3)))];
      case 'backwards': return ['backwards', flip(pre + t)];
      case 'no space': return ['no space', (pre + t).replace(/ /g, '')];
      case 'one word': return ['one word', pre + pick(w)];
      case 'word more': return ['word more', pre + (R() < .5 ? t + ' ' + pick(extra) : pick(extra) + ' ' + t)];
      case 'for': return ['for', pre + other + ' עבור ' + t];
      case 'bank': return ['bank', pick([`העברה ${to}בנק מזרחי `, 'העברה דרך ביט זהב ', 'בנק ירושלים ']) + t];
      case 'dates': return ['dates', pre + t + ' 03/11/2026 12-345-67890'];
      case 'reason': return ['reason', pre + t + pick([' שכר לימוד', ' תשלום ספטמבר', ' כיתה ז1'])];
      default: return ['as is', pre + t]; } };
  for (let t = 0; t < N; t++) {
    if (what === 'parents') {
      const fam = Array.from({ length: ri(4, 40) }, () => ({ s: pick(F), p: pick(G) })), kids = [];
      fam.forEach((f, i) => { for (let j = 0; j < pick([1, 1, 1, 2, 3]); j++) kids.push({ id: 'k' + kids.length, name: f.s + ' ' + pick(G), cls: 'ז1', parent: R() < .8 ? (R() < .9 ? f.s : pick(F)) + ' ' + f.p : '', fam: i }); });
      const names = new Set(kids.flatMap(k => [set(k.name), set(k.parent)])), list = { id: 's', kids, over: {}, pays: [], charges: [{ id: 'c', name: 'שכר לימוד', type: 'אחר', ag: 40000, due: '2026-09-10', n: 4, cls: '' }] };
      if (R() < .5) list.payers = [['סבתא פלונית', [kids[0].id]]];
      const mv = [], person = () => { let s; do s = pick(F) + ' ' + pick(G); while (names.has(set(s))); return s; };
      /* a list that already remembers a wording which names no one */
      if (R() < .5) window.MosditParentsBank.record(list, [{ r: { text: 'תשלום שכר לימוד ספטמבר', ids: [], key: 'x', date: '2026-08-20', why: '' }, p: [[kids[0].id, 100]] }], () => 'z'), list.pays = [];
      for (let i = 0; i < 30; i++) { const k = R() < .7 ? pick(kids) : null, own = k ? (k.parent && R() < .6 ? k.parent : k.name) : person(), sib = k ? kids.filter(x => x.fam === k.fam && x.parent && x.parent === k.parent) : [], all = k && sib.length > 1 && R() < .4;
        const [how, text] = R() < .06 ? ['no name', 'תשלום שכר לימוד ספטמבר'] : write(all ? k.parent : own, person(), [...F, ...G]);
        mv.push({ date: day(ri(0, 110)), net: all ? 100 * sib.length : pick([100, 100, 200, 400]), text, how, fam: k ? k.fam : -1, own }); }
      mv.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
      const truth = new Map(); window.MosditParentsBank.keyed(mv).forEach((r, i) => truth.set(r.key, mv[i]));
      window.MosditParentsBank.suggest(list, [list], mv, '2026-08-01', '2026-12-24').rows.forEach(r => { out.rows++; const m = truth.get(r.key); if (r.g !== 'sure') return note(m.how);
        const got = r.opts[0].map(([id]) => kids.find(k => k.id === id)), ok = got.every(k => k.fam === m.fam);
        /* a stranger whose text is, letter by letter, the name of a person in the list: nobody can tell */
        const said = r.text.replace(/^(העברה מ|זיכוי מיידי |הפקדת שיק |העב\. מאת )/, '').replace(/[\d\/-]+| שכר לימוד| תשלום ספטמבר| כיתה ז1/g, '').trim(), blind = m.fam < 0 && got.some(k => [k.name, k.parent].some(n => set(n) === set(said)));
        if (blind) return; note(m.how, ok, [r.text, 'של ' + m.own, 'נבחר ' + got.map(k => k.name + ' / ' + k.parent), r.why]); });
    } else {
      const T = ['', '', 'הסעות ', 'ניקיון ', 'חברת ', 'מוסך '], E = ['', '', ' בע"מ', ' שיווק', ' ובניו'], one = () => pick(T) + pick([() => pick(F), () => pick(F) + ' ' + pick(G)])() + pick(E);
      const sup = Array.from({ length: ri(4, 40) }, (_, i) => ({ key: 's' + i, name: one() })), bare = s => set(s.replace(/["]/g, '')), names = new Set(sup.map(s => bare(s.name))), pays = [], mv = [];
      const stranger = () => { let s; do s = one(); while (names.has(bare(s))); return s; };
      sup.forEach((s, i) => { if (R() < .7) pays.push({ key: 'p' + i, sid: s.key, month: '2026-11', amount: String(pick([500, 500, 750])), ref: R() < .5 ? pick(['2026', '6789', '10425', String(ri(1000, 99999))]) : '', on: true, filed: '' }); });
      const push = (name, net, sid, ref) => { let [how, text] = write(name, stranger(), [...F, ...G], 'ל'); text = text.replace(/ כיתה ז1/, '');
        if (ref && R() < .4) { how = 'number'; text = 'שיק ' + ref; } else if (R() < .1) { how = 'number'; text += ' 6789'; } else if (R() < .05) { how = 'salary'; text = 'משכורת ' + name; sid = ''; }
        mv.push({ date: '2026-11-' + String(ri(1, 30)).padStart(2, '0'), net: -net, text, how, sid, own: name }); };
      pays.forEach(q => { if (R() < .8) push(sup.find(s => s.key === q.sid).name, +q.amount, q.sid, q.ref); });
      for (let i = 0; i < 12; i++) R() < .5 ? push(stranger(), pick([500, 750]), '') : (s => push(s.name, pick([500, 750]), s.key))(pick(sup));   // left without being written
      mv.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
      const truth = new Map(); window.MosditParentsBank.keyed(mv).forEach((r, i) => truth.set(r.key, mv[i]));
      window.MosditSuppliersBank.compare({ suppliers: sup, pays, skip: [] }, mv, '2026-11', window.MosditPayments.agorot).rows.forEach(r => { out.rows++; const m = truth.get(r.key); if (r.g !== 'sure') return note(m.how);
        const s = sup.find(x => x.key === pays.find(q => q.key === r.opts[0][0]).sid), ok = s.key === m.sid, said = r.text.replace(/^(העברה ל|זיכוי מיידי |הפקדת שיק |העב\. ל)/, '').replace(/[\d\/-]+| שכר לימוד| תשלום ספטמבר/g, '').trim();
        if (!ok && !m.sid && bare(s.name) === bare(said)) return; note(m.how, ok, [r.text, 'של ' + m.own, 'נבחר ' + s.name, r.why]); });
    }
  }
  return out; };
for (const [what, least] of [['parents', .13], ['suppliers', .13]]) test(`${what}: with messy wordings nothing wrong is chosen in advance`, async () => {
  const r = await p.evaluate(lots, [what, N, +process.env.SEED || 77]);
  console.log(`# ${what}: ${r.rows} movements, ${r.right} chosen and right, ${r.wrong.length} wrong`, process.env.SHOW ? JSON.stringify(r.how) : '');
  if (process.env.SHOW) r.wrong.slice(0, +process.env.SHOW).forEach(w => console.log('#  ', w.join(' | ')));
  assert.equal(r.wrong.length, 0, JSON.stringify(r.wrong.slice(0, 3))); assert.ok(r.right > r.rows * least, 'the clear ones are still chosen: ' + r.right + ' of ' + r.rows);
});
