const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { devDependencies } = require('../package.json');

test('THIRD_PARTY_NOTICES.txt は、同梱する Electron の版を指している', () => {
  const notices = fs.readFileSync(path.join(__dirname, '..', 'THIRD_PARTY_NOTICES.txt'), 'utf8');
  const versions = [...notices.matchAll(/(?:Electron |electron\/tree\/v)(\d+\.\d+\.\d+)/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(versions)], [devDependencies.electron]);
});
