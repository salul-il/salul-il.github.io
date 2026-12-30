/* scripts/release.py: raising the version, and going back to an earlier one, also to a version from the middle of a pull request that
   brought several versions together. On a small site in a repository of its own, in a temporary folder. No browser, and nothing is pushed. */
'use strict';
const { test, after } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const skip = (process.env.BROWSER || 'chromium') === 'chromium' ? false : 'no browser is used here, so once is enough', temp = [];
after(() => temp.forEach(d => fs.rmSync(d, { recursive: true, force: true })));

/* a site at 1.45. With group, 1.46 to 1.48 come together in one merge commit, each merged by itself inside the branch, as group.sh does */
function site() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mosdit-release-')); temp.push(dir);
  const none = path.join(dir, '.no-config'), env = { ...process.env, GIT_CONFIG_GLOBAL: none, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid', PYTHONDONTWRITEBYTECODE: '1' };
  const run = (cmd, ...a) => spawnSync(cmd, a, { cwd: dir, env, encoding: 'utf8' });
  const git = (...a) => { const r = run('git', ...a); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
  const tool = (...a) => { const r = run('python3', 'scripts/release.py', ...a); return { ok: r.status === 0, text: r.stdout + r.stderr }; };
  const read = f => fs.readFileSync(path.join(dir, f), 'utf8'), write = (f, t) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); };
  const commit = m => { git('add', '-A'); git('commit', '-q', '-m', m); };
  const S = { git, tool, read, write, commit, numbers: () => [...new Set((read('index.html') + read('privacy.html')).match(/\?v=\d+/g))], top: () => /\{v:'([^']+)'/.exec(read('assets/changelog.js'))[1],
    /* main as GitHub has it: release.py takes the numbers from there */
    published: () => git('update-ref', 'refs/remotes/origin/main', 'main'),
    release: v => { write('assets/app.js', `"use strict";\nconst screen='${v}';\n`); write('notes.txt', `שינוי של ${v}\n`); const r = tool('up', v, 'notes.txt'); assert.ok(r.ok, r.text); fs.rmSync(path.join(dir, 'notes.txt')); commit('Version ' + v); },
    merge: (name, message) => { git('switch', '-q', 'main'); git('merge', '-q', '--no-ff', '-m', message, name); S.published(); return git('rev-parse', 'HEAD'); } };
  git('init', '-q', '-b', 'main'); fs.appendFileSync(path.join(dir, '.git/info/exclude'), '.no-config\n');
  fs.mkdirSync(path.join(dir, 'scripts')); fs.copyFileSync(path.join(__dirname, '../../scripts/release.py'), path.join(dir, 'scripts/release.py'));
  const page = '<link rel="stylesheet" href="assets/style.css?v=10"><script defer src="assets/errors.js?v=10"></script><script defer src="assets/changelog.js?v=10"></script><script defer src="assets/app.js?v=10"></script>\n';
  for (const [f, t] of Object.entries({ 'index.html': page, 'privacy.html': '<link rel="stylesheet" href="assets/style.css?v=10">\n', 'config.js': 'window.C={};\n', _headers: '/*\n', 'assets/style.css': 'a{}\n', 'assets/errors.js': '"use strict";\nconst BUILD=10;\n',
    'assets/app.js': '"use strict";\nconst screen=\'1.44\';\n', 'assets/changelog.js': "window.MOSDIT_VERSIONS=[\n {v:'1.44',date:'1.1.2027',items:[\n  'first']},\n];\n", 'supabase/a.sql': '-- 1.44\n' })) write(f, t);
  commit('Version 1.44'); S.published(); S.release('1.45'); S.published();
  return S;
}
function group(S) {
  S.git('switch', '-q', '-c', 'group');
  for (const v of ['1.46', '1.47', '1.48']) {
    S.git('switch', '-q', '-c', 'one'); S.write('assets/app.js', 'half of ' + v); S.write('supabase/a.sql', `-- ${v}\n`); S.commit('Work'); S.release(v);
    S.git('switch', '-q', 'group'); S.git('merge', '-q', '--no-ff', '-m', 'Release ' + v, 'one'); S.git('branch', '-q', '-D', 'one'); S.git('update-ref', 'refs/remotes/origin/main', 'group');
  }
  return S.merge('group', 'Group');
}
const isBack = (S, to, as, v) => { assert.match(S.read('assets/app.js'), new RegExp(`screen='${to.replace('.', '\\.')}'`)); assert.equal(S.top(), as); assert.deepEqual(S.numbers(), ['?v=' + v]); assert.match(S.read('assets/errors.js'), new RegExp(`BUILD=${v}\\b`)); };

test('a new version: the same number in every page, and higher than main', { skip }, () => {
  const S = site(); assert.equal(S.top(), '1.45'); assert.deepEqual(S.numbers(), ['?v=11']); assert.match(S.read('assets/errors.js'), /BUILD=11\b/);
  S.git('switch', '-q', '-c', 'next'); S.release('1.46'); assert.ok(S.tool('check', '--base', 'origin/main').ok);
  S.write('index.html', S.read('index.html').replace('app.js?v=12', 'app.js?v=11')); const r = S.tool('check'); assert.ok(!r.ok); assert.match(r.text, /assets\/app\.js has \?v=11, the others have 12/);
});
test('back to the version before a group, from main', { skip }, () => {
  const S = site(); group(S); S.git('switch', '-q', '-c', 'back'); const r = S.tool('back', '1.45'); assert.ok(r.ok, r.text); isBack(S, '1.45', '1.48.1', 15);
  for (const v of ['1.44', '1.45', '1.46', '1.47', '1.48']) assert.ok(S.read('assets/changelog.js').includes(`{v:'${v}'`), v + ' stays in the list');
  assert.equal(S.read('supabase/a.sql'), '-- 1.48\n', 'the database files stay'); S.commit('Back'); assert.ok(S.tool('check', '--base', 'origin/main').ok); S.merge('back', 'Back'); isBack(S, '1.45', '1.48.1', 15);
});
test('back to a version from the middle of a group: refused with the way to do it, and then done with --line', { skip }, () => {
  const S = site(), merge = group(S); S.git('switch', '-q', '-c', 'back');
  const no = S.tool('back', '1.47'); assert.ok(!no.ok); assert.match(no.text, /1\.47 was not found.*--line/); assert.equal(S.git('status', '--porcelain'), '', 'a refusal changes nothing');
  const r = S.tool('back', '1.47', '--line', merge + '^2'); assert.ok(r.ok, r.text); isBack(S, '1.47', '1.48.1', 15); assert.equal(S.read('supabase/a.sql'), '-- 1.48\n');
  S.commit('Back'); assert.ok(S.tool('check', '--base', 'origin/main').ok); S.merge('back', 'Back'); isBack(S, '1.47', '1.48.1', 15);
});
test('back with a --line that is not a part of this branch, or does not exist: refused, and nothing changes', { skip }, () => {
  const S = site(), merge = group(S); S.git('switch', '-q', '-c', 'apart', merge + '^2'); S.release('1.49'); S.git('switch', '-q', '-c', 'back', 'main');
  for (const [line, why] of [['apart', /--line apart is not a part of this branch/], ['nothing^2', /--line nothing\^2 was not found/]]) {
    const r = S.tool('back', '1.47', '--line', line); assert.ok(!r.ok); assert.match(r.text, why); assert.equal(S.git('status', '--porcelain'), ''); assert.equal(S.top(), '1.48'); }
  /* a merge that is a part of it is still taken, also under the name of a branch */
  S.git('branch', 'inside', merge + '^2'); const r = S.tool('back', '1.47', '--line', 'inside'); assert.ok(r.ok, r.text); isBack(S, '1.47', '1.48.1', 15);
});
test('back from 1.50 or later to 1.47, 1.48 or 1.49: says which changes to the tests are needed', { skip }, () => {
  const S = site(); for (const v of ['1.46', '1.47', '1.48', '1.49', '1.50']) { S.release(v); S.published(); }
  const said = v => { const r = S.tool('back', v); assert.ok(r.ok, r.text); S.git('reset', '-q', '--hard'); return (/NOTICE: before the commit.*after-back.*/.exec(r.text) || [''])[0]; };
  assert.match(said('1.49'), /separation\.patch and calc-shared\.patch/); for (const v of ['1.48', '1.47']) { const t = said(v); assert.match(t, /separation\.patch/); assert.doesNotMatch(t, /calc-shared/); }
  assert.equal(said('1.46'), ''); S.git('reset', '-q', '--hard', 'HEAD~1'); assert.equal(said('1.48'), '', 'from 1.49 there is nothing to add');
});
test('back to the middle of a group after a fix went up over it', { skip }, () => {
  const S = site(), merge = group(S); S.git('switch', '-q', '-c', 'fix'); S.release('1.48.1'); S.merge('fix', 'Fix'); S.git('switch', '-q', '-c', 'back');
  const r = S.tool('back', '1.46', '--line', merge + '^2'); assert.ok(r.ok, r.text); isBack(S, '1.46', '1.48.2', 16); S.commit('Back'); assert.ok(S.tool('check', '--base', 'origin/main').ok); S.merge('back', 'Back'); isBack(S, '1.46', '1.48.2', 16);
});
test('going back does not run over work that was not committed', { skip }, () => {
  const S = site(); S.write('assets/app.js', '"use strict";\nconst mine=1;\n'); const r = S.tool('back', '1.44'); assert.ok(!r.ok); assert.match(r.text, /not committed/); assert.match(S.read('assets/app.js'), /mine/);
});
