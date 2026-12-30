/* npm test. The same as node --test, and one thing more: a browser that froze gets one more try.
   Chromium stops, once in many runs on a busy computer, inside a scroll: the page waits for the browser's own painting, which does nothing.
   No code of the site runs then. harness.js recognizes exactly this, writes it down and ends the file. Only then the file runs once more, in a
   new browser, and the output says that it happened and on which screen. Everything else fails as always: another failure before the freeze,
   an error that was seen in the browser, a page that is busy without an end, two files that froze, or a file that froze again. */
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');

/* failures: what failed, [{file, name}], where a file that ended in the middle is a failure under its own name. froze: what harness.js wrote.
   The file to run once more, or the reason that there is none */
function again(failures, froze) {
  if (!froze.length) return {};
  const files = [...new Set(froze.map(f => f.file))], file = files[0];
  if (files.length > 1) return { why: 'it happened in more than one file' };
  if (froze[0].problems.length) return { why: 'the browser reported errors before it: ' + froze[0].problems.join(' | ') };
  const other = failures.filter(f => f.file !== file || path.resolve(f.name) !== file);
  return other.length ? { why: 'there are other failures: ' + [...new Set(other.map(f => f.name))].join(' | ') } : { file };
}

function run(args) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-tests-')), list = path.join(dir, 'failures'), froze = path.join(dir, 'froze');
  const lines = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x)) : [];
  try {
    const r = spawnSync(process.execPath, ['--test', '--test-concurrency=2', '--test-reporter=spec', '--test-reporter-destination=stdout',
      `--test-reporter=${__filename}`, `--test-reporter-destination=${list}`, ...args], { stdio: 'inherit', env: { ...process.env, FROZE: froze } });
    return { ok: r.status === 0, failures: lines(list), froze: lines(froze) };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/* on GitHub this is also a note at the top of the run. A note sends no mail */
const say = t => console.log(`\n${process.env.GITHUB_ACTIONS ? '::warning title=The browser froze::' : 'THE BROWSER FROZE. '}${t}\n`);
const where = f => `${path.basename(f.file)}, screen ${f.screen}, inside ${f.call}`;

function main(args) {
  const first = run(args);
  for (const f of first.froze) say(where(f));
  if (first.ok) return 0;
  const { file, why } = again(first.failures, first.froze);
  if (!file) { if (why) say(`Not run again: ${why}`); return 1; }
  say(`Running ${path.basename(file)} once more, in a new browser. The failure above is this freeze.`);
  const second = run([...args.filter(a => a.startsWith('-')), file]);
  for (const f of second.froze) say(`Again: ${where(f)}. This fails the run.`);
  say(second.ok ? `${path.basename(file)} passed the second time` : `${path.basename(file)} failed the second time`);
  return second.ok ? 0 : 1;
}

/* as a reporter of node --test: a line for every failure */
module.exports = async function* (events) { for await (const { type, data } of events) if (type === 'test:fail' && !data.todo) yield JSON.stringify({ file: data.file || data.name, name: data.name }) + '\n'; };
module.exports.again = again;
if (require.main === module) process.exitCode = main(process.argv.slice(2));
