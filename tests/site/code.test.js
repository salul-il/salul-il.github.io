/* The code of the site as it is written, without a browser.
   1. ESLint: a name that is not defined, a key written twice, a line that is never reached, eval. A browser finds these only when someone gets to that line.
   2. The function that keeps typed text from becoming part of the page (esc) is written in every file that needs it, because a page of the previous
      release may receive one file of this one, and a shared function would be missing there. So all the copies must be the same, letter for letter. */
'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), { Linter } = require('eslint'), globals = require('globals');
const DIR = path.join(__dirname, '../../assets'), FILES = fs.readdirSync(DIR).filter(f => f.endsWith('.js')).map(f => [f, fs.readFileSync(path.join(DIR, f), 'utf8')]);
/* what one file gives the others: window.X=, or X:... in Object.assign(window,…) */
const ours = [...new Set(FILES.flatMap(([, s]) => [...s.matchAll(/\b(?:window|root)\.([A-Za-z]\w*)\s*(?:=(?!=)|\|\|=)/g)].map(m => m[1])))];
/* turnstile comes from Cloudflare, and mailparse.js also runs without a window */
const RULES = ['no-undef', 'no-dupe-keys', 'no-dupe-args', 'no-dupe-else-if', 'no-duplicate-case', 'no-const-assign', 'no-func-assign', 'no-redeclare', 'no-unreachable', 'no-self-assign', 'no-unsafe-negation', 'no-compare-neg-zero', 'no-loss-of-precision', 'no-setter-return', 'no-constant-binary-expression', 'use-isnan', 'valid-typeof', 'no-eval', 'no-implied-eval', 'no-new-func'];
const lint = s => new Linter().verify(s, [{ languageOptions: { ecmaVersion: 2024, sourceType: 'script', globals: { ...globals.browser, ...Object.fromEntries([...ours, 'turnstile', 'MosditMail'].map(k => [k, 'readonly'])) } }, rules: Object.fromEntries(RULES.map(r => [r, 'error'])) }]).map(m => `${m.line}: ${m.message}`);
const COPY = /\besc=v=>.*?\}\[c\]\)\)/g, SAME = `esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))`;

test('the code has no name that is not defined, and no other mistake that a reader misses', () => {
  assert.deepEqual(lint('const a={b:1,b:2};missing(a);'), ["1: Duplicate key 'b'.", "1: 'missing' is not defined."]);
  assert.deepEqual(FILES.flatMap(([f, s]) => lint(s).map(x => `${f}:${x}`)), []);
});

test('every copy of esc is the same', () => {
  const all = FILES.flatMap(([f, s]) => [...s.matchAll(/\besc\s*=\s*(?!H\.esc\b)[^=]/g)].map(m => [f, (s.slice(m.index).match(COPY) || [''])[0]]));
  assert.ok(all.length > 30, `only ${all.length} were found`);
  assert.deepEqual(all.filter(([, x]) => x !== SAME).map(x => x[0]), []);
});
