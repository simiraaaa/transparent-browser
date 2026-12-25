const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { LICENSE_FILES } = require('../license-files');
const { devDependencies } = require('../package.json');
const checkLicenses = require('../scripts/check-licenses');

test('THIRD_PARTY_NOTICES.txt は、同梱する Electron のバージョンを指している', () => {
  const notices = fs.readFileSync(path.join(__dirname, '..', 'THIRD_PARTY_NOTICES.txt'), 'utf8');
  const versions = [...notices.matchAll(/(?:Electron |electron\/tree\/v)(\d+\.\d+\.\d+)/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(versions)], [devDependencies.electron]);
});

test('ライセンス表記が 1 つでも無いか空なら、パッケージを止める', (t) => {
  const appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-licenses-'));
  t.after(() => fs.rmSync(appOutDir, { recursive: true, force: true }));
  const resources = path.join(appOutDir, 'app.app', 'Contents', 'Resources');
  const context = { appOutDir, packager: { appInfo: { productFilename: 'app' } } };
  fs.mkdirSync(resources, { recursive: true });
  LICENSE_FILES.forEach(({ file }) => fs.writeFileSync(path.join(resources, file), 'license'));
  assert.doesNotThrow(() => checkLicenses(context));

  fs.writeFileSync(path.join(resources, 'LICENSE.electron.txt'), '');
  fs.rmSync(path.join(resources, 'LICENSES.chromium.html'));
  assert.throws(() => checkLicenses(context), /LICENSE\.electron\.txt, LICENSES\.chromium\.html/);
});
