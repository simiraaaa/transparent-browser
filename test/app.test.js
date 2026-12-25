const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { promisify } = require('node:util');
const electronPath = require('electron');

let result;
let userData;

before(async () => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), 'transparent-browser-test-'));
  const { stdout } = await promisify(execFile)(
    electronPath,
    [path.join(__dirname, 'harness', 'index.js'), `--user-data-dir=${userData}`],
    { timeout: 40000 },
  );
  result = JSON.parse(stdout.match(/^RESULT (.*)$/m)[1]);
});

after(() => {
  fs.rmSync(userData, { recursive: true, force: true });
});

test('入力した http の URL を開く', () => {
  assert.match(result.loaded.src, /\/first$/);
  assert.ok(result.requests.includes('/first'));
});

test('表示したサイトに強い権限を渡さない', () => {
  const { geolocation, notifications, camera, microphone } = result.permissions;
  assert.deepEqual(
    { geolocation, notifications, camera, microphone, 'clipboard-read': result.permissions['clipboard-read'] },
    { geolocation: 'denied', notifications: 'denied', camera: 'denied', microphone: 'denied', 'clipboard-read': 'denied' },
  );
  assert.equal(result.notificationRequest, 'denied');
});

test('サイトの要求には、全画面とコピーだけを許可する', () => {
  assert.deepEqual(result.requestedPermissions, {
    media: false,
    geolocation: false,
    notifications: false,
    'clipboard-read': false,
    openExternal: false,
    fullscreen: true,
    'clipboard-sanitized-write': true,
  });
});

test('サイトから外部アプリを起動させない', () => {
  assert.equal(result.externalLaunch, 'denied');
});

test('コピーの権限は、サイトから見ても許可されている', () => {
  assert.equal(result.permissions['clipboard-write'], 'granted');
});

test('http と https 以外の URL は開かず、入力し直せる', () => {
  assert.match(result.fileUrl.src, /\/first$/);
  assert.notEqual(result.fileUrl.message, '');
  assert.match(result.recovered.src, /\/second$/);
  assert.equal(result.recovered.message, '');
});

test('URL の警告は、ページを移動して欄が書き換わると消える', () => {
  assert.equal(result.linked.valid, true);
});
