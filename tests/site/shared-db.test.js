/* The test files run at the same moment on one database. A file that renames or drops something there breaks whichever
   other file is running: the sign-in of another test then finds fewer screens, and only sometimes. To act as a database
   without a function or a column, use S.server.absent (supabase-stub.js), which only that file sees. */
'use strict';
const { test } = require('node:test'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const CHANGE = /\b(?:alter|drop|truncate|create(?: or replace)?)\s+(?:table|function|column|schema|policy|trigger|index|view|type|extension|role|public\.)(?!\s+sep\b)/i;   // sep: a schema of separation.test.js alone

test('no test file changes the structure of the shared database', () => {
  const bad = [];
  for (const f of fs.readdirSync(__dirname)) if (f.endsWith('.js') && f !== path.basename(__filename))
    fs.readFileSync(path.join(__dirname, f), 'utf8').split('\n').forEach((x, i) => { if (CHANGE.test(x)) bad.push(`${f}:${i + 1}`); });
  assert.deepEqual(bad, []);
});
