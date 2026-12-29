/* When a file runs once more: only for a freeze of the browser, and for nothing else */
const test = require('node:test'), assert = require('assert/strict'), path = require('path'), { again } = require('./run.js');
const A = path.resolve('a.test.js'), B = path.resolve('b.test.js'), froze = (file, problems = []) => ({ file, screen: '#docs', call: 'scrollIntoView', problems });
const ended = file => ({ file, name: path.basename(file) });

test('a freeze alone runs the file once more', () => {
  assert.equal(again([ended(A)], [froze(A)]).file, A);
  assert.equal(again([{ file: A, name: A }], [froze(A)]).file, A);
});
test('nothing else does', () => {
  assert.deepEqual(again([ended(A)], []), {}, 'a file that ended with no freeze');
  assert.deepEqual(again([{ file: A, name: 'a sum' }], []), {}, 'an ordinary failure');
  assert.equal(again([{ file: A, name: 'a sum' }, ended(A)], [froze(A)]).file, undefined, 'a failure before the freeze, in the same file');
  assert.equal(again([ended(A), { file: B, name: 'a sum' }], [froze(A)]).file, undefined, 'a failure in another file');
  assert.equal(again([ended(A)], [froze(A, ['#docs: x is not defined'])]).file, undefined, 'an error in the browser before the freeze');
  assert.equal(again([ended(A), ended(B)], [froze(A), froze(B)]).file, undefined, 'two files');
});
