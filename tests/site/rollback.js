/* Rehearsal of going back to an earlier version (scripts/release.py back). Run by hand, not a part of "npm test":
     node rollback.js <folder of the current version> <folder of the site after going back> [demo-data.js]
   A person works in the current version, the site goes back under the same browser, and then forward again.
   Each time every screen opens without an error, and everything that is kept in the browser and in the account stays as it was. */
'use strict';
const fs = require('fs'), path = require('path'), H = require('./harness.js');
const [now, old, demo = path.join(now || '', 'assets/demo-data.js')] = process.argv.slice(2).map(x => path.resolve(x));
if (!old) { console.error('node rollback.js <current version> <after going back> [demo-data.js]'); process.exit(2); }

/* the first place where two texts differ */
const change = (a, b) => { if (a === undefined || b === undefined) return a === undefined ? 'added' : 'missing'; let i = 0; while (a[i] === b[i]) i++; return `"${a.slice(Math.max(0, i - 40), i + 60)}" is now "${b.slice(Math.max(0, i - 40), i + 60)}"`; };

(async () => {
  const S = await H.open(); let failed = 0;
  try {
    const user = await S.server.addUser({ modules: await H.modules(S.server), max_institutions: 3, institutions: [{ code: '123456', name: 'מוסד לדוגמה', amuta: '580000008', amuta_name: 'עמותה לדוגמה' }] }, { full_name: 'משתמש לדוגמה' });
    await H.organisation(S.server, user, ['expenses', 'upkeep']);
    S.files.root = now;
    const p = await S.signIn(await S.context(), user);
    await p.evaluate(fs.readFileSync(demo, 'utf8'));
    await p.evaluate(async uid => { const n = window.MosditDemoData(new Date()).notes; for (const k in n) await LocalFiles.setNote(uid, k, n[k]); }, user.id);
    await S.show(p, 'loan'); await p.evaluate(uid => LocalFiles.add(uid, { month: '2026-11', type: 'mitar', name: 'example.csv' }, new Blob(['a,b'])), user.id);
    /* everything of the user in this browser, and in the account. The note of the backup reminder is a visit counter */
    const kept = async () => ({
      browser: await p.evaluate(async uid => { const out = {};
        for (const f of await LocalFiles.list(uid)) if (f.name !== 'backup') out[f.type + ':' + f.name] = await (await LocalFiles.get(uid, f.id)).blob.text(); return out; }, user.id),
      account: (await S.server.root.query('select * from public.items where user_id=$1 order by 1', [user.id])).rows });
    let first = null; console.log('kept in the browser: ' + Object.keys((await kept()).browser).join(', '));
    const visit = async name => {
      const version = await p.evaluate(() => window.MOSDIT_VERSIONS[0].v), list = await H.topics(p);
      for (const id of ['dashboard', ...list, 'account', 'new-year', 'versions']) {
        await S.show(p, id);
        for (let i = 1, tabs = p.locator('#main .btabs button:visible'); i < await tabs.count(); i++) { await tabs.nth(i).click(); await S.settle(p); }
        const bad = (await p.locator('#main').innerText()).match(/.{0,30}(undefined|NaN|\[object).{0,20}/); if (bad) S.problems.push(`${id}: ${bad[0]}`);
      }
      const wrong = [...new Set(S.problems.splice(0))];
      const after = await kept(); if (!first) first = after;   // a screen may complete its own note the first time it opens
      for (const k of new Set([...Object.keys(first.browser), ...Object.keys(after.browser)])) if (first.browser[k] !== after.browser[k]) wrong.push(`${k} has changed: ${change(first.browser[k], after.browser[k])}`);
      if (JSON.stringify(first.account) !== JSON.stringify(after.account)) wrong.push('the saved rows of the account have changed');
      failed += wrong.length; console.log(`${wrong.length ? 'FAILED' : 'ok'}  ${name}: version ${version}, ${list.length + 4} screens`); wrong.forEach(w => console.log('   ' + w));
    };
    const move = async root => { S.files.root = root; await p.reload(); await p.waitForSelector('#app:not([hidden])'); await p.waitForSelector('#main h1'); };
    await visit('before');
    await move(old); await visit('after going back');
    await move(now); await visit('forward again');
  } finally { await S.stop(); }
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
