/* node run.mjs --pages <dir>   read saved pages (Default.html, Chozer-141.html, Horaa-610.html, and Baaluyot.html for the list for owners)
   node run.mjs --live          read the ministry's sites. Only after what README.md lists is done.
   Prints the proposal. --save also writes known.json, after a person has read the proposal. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, proposal, OWNERS } from './watch.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..'), args = process.argv.slice(2);
const dir = args.includes('--pages') ? args[args.indexOf('--pages') + 1] : '', live = args.includes('--live');
if (!!dir === live) { console.error('Choose one: --pages <dir>, or --live (see README.md).'); process.exit(2) }

const MAX = 60 * 1024 * 1024, WAIT = 3000;
let last = 0;
async function fromSite(url) {
  await new Promise(r => setTimeout(r, Math.max(0, last + WAIT - Date.now())));   // one page at a time, with a pause
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(300000), headers: { 'User-Agent': 'circulars-watch/1' } });
    if (!r.ok || new URL(r.url).pathname.toLowerCase() !== new URL(url).pathname.toLowerCase()) throw new Error('הדף לא נפתח');
    const parts = []; let n = 0;
    for await (const p of r.body) { n += p.length; if (n > MAX) throw new Error('הדף גדול מדי'); parts.push(p) }
    return Buffer.concat(parts).toString('utf8');
  } finally { last = Date.now() }
}
const fromFolder = async url => { const m = url === OWNERS ? ['', 'Baaluyot'] : /(\w+)\.aspx(?:\?siduri=(\d+))?$/.exec(url), f = m[1] + (m[2] ? '-' + m[2] : '') + '.html';
  if (!fs.existsSync(path.join(dir, f))) throw new Error('אין דף שמור ' + f);
  return fs.readFileSync(path.join(dir, f), 'utf8') };

const files = {};
for (const f of fs.readdirSync(path.join(root, 'assets'))) if (f.endsWith('.js')) files['assets/' + f] = fs.readFileSync(path.join(root, 'assets', f), 'utf8');
const store = path.join(here, 'known.json'), today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const r = await check({ get: live ? fromSite : fromFolder, known: JSON.parse(fs.readFileSync(store, 'utf8')), files, today });
console.log(proposal(r, today));
if (args.includes('--save')) fs.writeFileSync(store, JSON.stringify(r.next, null, 1).replace(/\[[\d,\s]*\]/g, m => m.replace(/\s+/g, '')) + '\n');
process.exitCode = r.errors.length ? 1 : 0;
