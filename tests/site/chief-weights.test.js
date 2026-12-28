/* Weights of a principal and a first deputy, against the wage table of the agreement and three weights of the Ministry report of 2025-26. */
'use strict';
const { test } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const load = f => { const window = {}; new Function('window', fs.readFileSync(path.join(path.resolve(process.env.SITE || path.join(__dirname, '../..')), 'assets', f), 'utf8'))(window); return window; };
const W = load('staffrules.js').MosditStaff.weight, w = (role, cx, grade = 'א', edu = 'BA') => W({ role, edu, grade, cx }), r3 = v => Math.round(v * 1000) / 1000;
test('the weights of the Ministry report, up to one thousandth', () => {
  for (const [x, report] of [[w('dep', 3, 'א', 'MA'), 1.968], [w('dep', 4), 2.024], [w('mgr', 4, 'ב', 'MA'), 2.687]]) assert.ok(Math.abs(x - report) < .001, x + ' ' + report);
});
test('cells of the wage table, copied by hand from annex A9', () => {
  for (const [role, cx, g, pay] of [['mgr', 1, 'א', 18436.68], ['mgr', 1, 'ד', 22036.68], ['mgr', 5, 'ב+', 22336.68], ['mgr', 8, 'א', 22286.68], ['mgr', 8, 'ג+', 25236.68], ['mgr', 8, 'ד', 25886.68],
    ['dep', 2, 'א', 15076.68], ['dep', 2, 'ד', 17956.68], ['dep', 5, 'ג', 18236.68], ['dep', 7, 'א+', 17716.68], ['dep', 8, 'ד', 20596.68]]) assert.equal(r3(w(role, cx, g)), r3(pay / 7886), role + cx + g);
});
test('a deputy of complexity 1, a level or a grade that does not exist: no weight', () => {
  assert.equal(w('dep', 1), null); assert.equal(w('mgr', 9), null); assert.equal(w('mgr', 0), null); assert.equal(w('mgr', 4, '7'), null); assert.equal(w('mgr', 4, 'א', ''), null);
  assert.equal(w('dep', 4, 'א', 'senior'), w('dep', 4) * .75);
});
