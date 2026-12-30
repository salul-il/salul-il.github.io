'use strict';
/* The parallel class higher by 50 in the Ministry's file (1253) is the same class as 1203. Invented numbers */
const test = require('node:test'), assert = require('node:assert/strict'), { open } = require('./harness');
let S;
test.before(async () => { S = await open(); });
test.after(async () => { if (S) { await S.stop(); S.clean(); } });

test('pupils that are funded under class 1253 are not missing from class 12-3', async () => {
  const c = await S.context(), p = await S.signIn(c, await S.server.addUser());
  const got = await p.evaluate(() => {
    const kids = (n, track, i = 0) => Array.from({ length: n }, () => ({ key: track + i++, id: '', g: 12, p: '3', track, from: '', to: '' }));
    const fund = (st2, cls2) => [['1203', '1', 18, 1.74], ['1203', '7', 1, 4.05], [cls2, '7', st2, 4.05]].map(([cls, trk, st, h]) => ({ cls, trk, st, h, cost: 100, sum: st * h * 100 }));
    const run = (f, lv) => { const d = window.MosditStudents.gaps([...kids(18, '1'), ...kids(5, '7')], f, '2026-11-05', lv, {}); return [d.missN, d.overN, d.rows.length, Math.round(d.miss)]; };
    return { byClass: run(fund(4, '1253'), 'class'), byTrack: run(fund(4, '1253'), 'track'), real: run(fund(2, '1253'), 'track'), high: window.MosditStudents.klass('1212').p,
      // the school's own list has a class 12-53, so 1253 of the file is that class
      own: (() => { const l = [...kids(18, '1'), ...kids(1, '7'), ...kids(4, '7', 50).map(s => ({ ...s, p: '53' }))], d = window.MosditStudents.gaps(l, fund(4, '1253'), '2026-11-05', 'class', {}); return [d.missN, d.overN, d.rows.length]; })() };
  });
  assert.deepEqual(got, { byClass: [0, 0, 1, 0], byTrack: [0, 0, 2, 0], real: [2, 0, 2, 810], high: '12', own: [0, 0, 2] });   // 2 really missing: 2 x 4.05 x 100
  await c.close();
});
