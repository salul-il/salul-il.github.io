/* The allowance for preparing for matriculation in a subject of one and a half or two and a half units (assets/staffrules.js). */
'use strict';
const { test } = require('node:test'), assert = require('assert/strict'), path = require('path'), root = path.join(__dirname, '../../assets/');
global.window = global; require(root + 'reforms.js'); require(root + 'staffrules.js');
const f = (total, taught = '', more = {}) => { const r = global.MosditStaff.bagrut({ total, taught, pupils: 0, share: '', ...more }); return [r.hours, r.pct].map(x => Math.round(x * 1e4) / 1e4); };
test('one and a half units are paid as two, and two and a half as three, also when both fields are filled', () => {
  assert.deepEqual(f(1.5), [1.5, 2]); assert.deepEqual(f(1.5, '1.5'), [1.5, 2]); assert.deepEqual(f(2.5), [2, 2]); assert.deepEqual(f(2.5, '2.5'), [2, 2]);
});
test('the part of a teacher is of the units as typed', () => {
  assert.deepEqual(f(1.5, '0.75'), [0.75, 1]); assert.deepEqual(f(2.5, '1'), [0.8, 0.8]); assert.deepEqual(f(1.5, '1.5', { pupils: 7 }), [0.75, 1]);
});
test('whole units, more than five, and hours by questionnaire are as they were', () => {
  for (const [n, h] of [[1, 1], [2, 1.5], [3, 2], [4, 3], [5, 3.5], [7, 3.5]]) { assert.deepEqual(f(n), [h, 2]); assert.deepEqual(f(n, String(n)), [h, 2]); }
  assert.deepEqual(f(4, '2'), [1.5, 1]); assert.deepEqual(f(0), [0, 0]); assert.deepEqual(f(0, '', { hours: 1.25 }), [1.25, 2]);
});
