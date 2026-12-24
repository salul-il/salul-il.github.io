/* node test.mjs <dir of make-samples.py>. The rules, the check of the sender, and the worker against a stand-in database. */
import fs from 'node:fs';
import worker, { summary } from '../worker.js';
const dir = process.argv[2], M = globalThis.MosditMail, now = new Date('2026-12-24T10:00:00Z');
let bad = 0, n = 0; const ok = (name, c, x) => { n++; if (!c) { bad++; console.log('FAIL', name, JSON.stringify(x)); } };
const read = f => new Uint8Array(fs.readFileSync(`${dir}/${f}.eml`)), sum = f => summary(read(f), now);

let s = await sum('forwarded');
ok('forwarded: title, date, origin', s.title === 'דרישה להשלמת מסמכים, סמל מוסד 123456' && s.due === '2027-01-14' && s.origin === 'pikuach@ministry.example' && s.from === 'office@school.example', s);
ok('the text of the message is not passed on', !JSON.stringify(s).includes('בברכה') && !('text' in s), s);
ok('found by its code', M.institutions(M.parse(read('forwarded')).subject, [{ code: '123456', name: 'א' }, { code: '23456', name: 'ב' }]).list.length === 1);
s = await sum('windows1255'); ok('windows-1255, working days', s.due === '2027-01-13' && s.title === 'עדכון מצבת' && s.dates[0].calc === true, s);
s = await sum('html-only'); ok('html only, script ignored', s.due === '2027-01-31' && s.dates.length === 1, s);
s = await sum('with-pdf'); ok('attachments are counted, not kept', s.files === 2 && !s.due && JSON.stringify(s).length < 700 && !JSON.stringify(s).includes('טופס'), s);
ok('attachment names', M.parse(read('with-pdf')).files.map(f => f.name).join() === 'חוזר לדוגמה.pdf,טופס.docx');
for (const f of ['no-auth', 'auth-failed', 'auth-other-domain', 'auth-added-by-sender']) ok(f + ': not verified', (await sum(f)).from === '', (await sum(f)).from);
const H = (ar, from = 'a@x.example') => M.verified([['authentication-results', ar], ['from', from]], 'mx.cloudflare.net');
ok('dkim of the same domain is enough', H('mx.cloudflare.net; dkim=pass header.d=x.example; dmarc=none') === 'a@x.example');
ok('results in a comment do not count', H('mx.cloudflare.net; dkim=fail (dmarc=pass; dkim=pass header.d=x.example)') === '');
ok('the short form', H('mx.cloudflare.net; spf=pass; dkim=pass; dmarc=pass') === 'a@x.example');
ok('spf without a domain is not enough', H('mx.cloudflare.net; spf=pass; dkim=pass; dmarc=none') === '');
ok('two From lines', M.verified([['authentication-results', 'mx.cloudflare.net; dmarc=pass'], ['from', 'a@x.example'], ['from', 'b@x.example']], 'mx.cloudflare.net') === '');
const F = 'office@ministry.example';
ok('a separator inside a quoted address', H('mx.cloudflare.net; spf=pass smtp.mailfrom="a; dkim=pass header.d=ministry.example; b"@x.example; dmarc=none', F) === '');
ok('a bracket inside a quoted address', H('mx.cloudflare.net; spf=pass (domain of "a); dkim=pass header.d=ministry.example; ("@x.example) smtp.mailfrom=x.example', F) === '');
ok('a comment inside a comment', H('mx.cloudflare.net; spf=pass (a (b); dkim=pass header.d=ministry.example; c) smtp.mailfrom=x.example', F) === '');
ok('a quoted reason is fine', H('mx.cloudflare.net; dkim=pass reason="signature ok" header.d="x.example"') === 'a@x.example');
ok('two domains in one address', H('mx.cloudflare.net; dmarc=pass header.from=x.example', 'a <' + F + '@x.example>') === '');
ok('an address hidden in an encoded word', H('mx.cloudflare.net; dmarc=pass', 'a@x.example =?utf-8?B?' + Buffer.from('<' + F + '>').toString('base64') + '?=') === '');
ok('the address as the display name', H('mx.cloudflare.net; dmarc=pass', '"a@x.example" <a@x.example>') === 'a@x.example');
const T = t => summary(new TextEncoder().encode(t), now);
s = await T('Subject: ' + 'a'.repeat(159) + '😀b\r\n\r\nx\0 ' + 'a'.repeat(84) + '😀 עד 31/12/2026 ' + 'b'.repeat(88) + '😀');
ok('no half characters and no control characters', s.title.length === 159 && s.dates.length === 1 && !/\\u(d[89a-f]|00)/.test(JSON.stringify(s)), s);
s = await sum('gmail-confirm'); ok('confirmation link of Gmail', s.link === 'https://mail-settings.google.com/mail/vf-%5BANGjdJ%5D-abc', s);

const D = (t, want) => { const x = M.suggest({ subject: '', text: t, date: '2026-12-24' }, [], '2026-12-24').due; ok(t, x === want, x); };
D('מועד אחרון להגשה: 31.12.2026', '2026-12-31'); D('תאריך: 20/12/2026\nיש להעביר את הדוח עד ליום ה׳, 14 בינואר 2027.', '2027-01-14');
D('ישיבה ביום 3/1. יש לדווח לא יאוחר מ-15/1/27', '2027-01-15'); D('הגשה עד כ״ב בטבת תשפ״ז', '2027-01-01'); D('יש להשלים עד סוף ינואר', '2027-01-31');
D('ההרשמה פתוחה מ-1/1/2027 עד 20/1/2027', '2027-01-20'); D('הוראה 3.12.2, טלפון 058-1234567, גרסה 2.4', ''); D('עד 30/2/2027', ''); D('הטקס יתקיים ביום 3/2/2027', '');
D('היה צריך להגיש עד 1/11/2026', ''); D('תאריך: 20/12/2026\nיש להגיש לא יאוחר מיום 28/01/2027 , בפורטל', '2027-01-28'); D('להשיב לא יאוחר מתאריך 5.1.2027', '2027-01-05'); D('לא יאוחר מיום ה׳, 7.1.2027', '2027-01-07'); D('ההנחיה בתוקף מיום 5/2/2027', ''); D('יש להגיש לא יאוחר מיום .28/01/2027 בברכה', '2027-01-28');
D('עד ל-31 בדצמבר', '2026-12-31');

/* the worker itself */
const calls = []; let reply = { status: 200, body: '"ok"' };
globalThis.fetch = async (u, o) => { calls.push([u, JSON.parse(o.body), o.headers]); return new Response(reply.body, { status: reply.status }); };
const env = { SUPABASE_URL: 'https://db.example', SUPABASE_KEY: 'pub', MAIL_SECRET: 'top' };
const send = async (f, to = 'inbox+0123456789ABCDEF0123@mail.example', size) => { const b = read(f); let no = ''; await worker.email({ to, from: 'x', rawSize: size || b.length, raw: new Blob([b]).stream(), setReject: r => { no = r; } }, env); return no; };
ok('accepted', await send('forwarded') === '' && calls.length === 1 && calls[0][0] === 'https://db.example/rest/v1/rpc/mail_receive' && calls[0][1].box_code === '0123456789abcdef0123' && calls[0][1].secret === 'top');
ok('no code in the address', (await send('forwarded', 'inbox@mail.example')).includes('No such') && calls.length === 1);
ok('too big', (await send('forwarded', undefined, 26 * 1024 * 1024)).includes('big') && calls.length === 1);
reply.body = '"sender"'; ok('refused by the database', (await send('forwarded')).includes('not allowed'));
reply.body = '"dup"'; ok('the same message twice: no complaint', await send('forwarded') === '');
reply.status = 500; ok('a database error is not silent', await send('forwarded').then(() => false, () => true));

/* broken and hostile input: no crash, no long wait */
const enc = t => new TextEncoder().encode(t), t0 = Date.now(), src = read('with-pdf');
for (let i = 0; i < 300; i++) { const b = src.slice(0, 1 + (i * 7919) % src.length); for (let k = 0; k < 20; k++) b[(i * 31 + k * 977) % b.length] = (i * k) % 256; try { M.parse(b); } catch (e) { ok('damaged message ' + i, false, String(e)); break; } }
let deep = 'x'; for (let i = 0; i < 200; i++) deep = `Content-Type: multipart/mixed; boundary=b${i}\r\n\r\n--b${i}\r\n${deep}\r\n--b${i}--`; M.parse(enc(deep));
for (const t of ['<'.repeat(2e5), '<style'.repeat(3e4), '&#'.repeat(1e5), '1/1 '.repeat(5e4), 'מאת: '.repeat(4e4), 'מאת:' + 'a'.repeat(2e5), "כ'".repeat(1e5), ' '.repeat(2e5) + 'x', 'עד '.repeat(6e4), '=?utf-8?B?'.repeat(2e4), '('.repeat(1e5), '@'.repeat(1e5), 'a@'.repeat(5e4)]) {
  const t1 = Date.now(); M.suggest(M.parse(enc('Subject: ' + t.slice(0, 5000) + '\r\nContent-Type: text/html\r\n\r\n' + t)), [], '2026-12-24'); M.suggest({ subject: '', text: t, date: '' }, [], '2026-12-24'); M.isMail(enc(t));
  M.parse(enc('Content-Transfer-Encoding: quoted-printable\r\nFrom: <' + t.slice(0, 60000) + '\r\n\r\n' + t));
  ok('slow on ' + t.slice(0, 8), Date.now() - t1 < 1500, Date.now() - t1);
}
const t2 = performance.now(); await sum('forwarded'); console.log(`one ordinary message: ${(performance.now() - t2).toFixed(1)} ms`);
console.log(`mail worker: ${n - bad} of ${n} passed, ${((Date.now() - t0) / 1000).toFixed(1)}s of damaged input`); process.exit(bad ? 1 : 0);
