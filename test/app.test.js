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

test('サイトから外部アプリを起動させない', () => {
  assert.equal(result.externalLaunch, 'denied');
});

test('サイトのコピーボタンは使える', () => {
  assert.equal(result.permissions['clipboard-write'], 'granted');
});

test('http と https 以外の URL は開かず、入力し直せる', () => {
  assert.equal(result.fileUrl.src, result.reloadedUrl);
  assert.notEqual(result.fileUrl.message, '');
  assert.match(result.recovered.src, /\/second$/);
  assert.equal(result.recovered.message, '');
});

test('スキームを省いた入力は、手元のアドレスなら http、それ以外は https で開く', () => {
  assert.deepEqual(result.webUrls, {
    'localhost:3000': 'http://localhost:3000/',
    '192.168.0.10:8080/path': 'http://192.168.0.10:8080/path',
    'my-mac.local': 'http://my-mac.local/',
    'example.com': 'https://example.com/',
    'example.com/a?b=c': 'https://example.com/a?b=c',
    ' https://example.com/ ': 'https://example.com/',
    'http://example.com/': 'http://example.com/',
    '': null,
    'file:///etc/hosts': null,
    'mailto:someone@example.com': null,
    'javascript:alert(1)': null,
  });
  assert.match(result.schemeless.src, /^http:\/\/127\.0\.0\.1:\d+\/$/);
});

test('リロードは表示中のページを読み直す', () => {
  assert.match(result.reloadedUrl, /\/linked$/);
  assert.equal(result.requests.filter((url) => url === '/linked').length, 2);
});

test('F12 とメニューのショートカットは、表示したページの開発者ツールを切り替える', () => {
  assert.equal(result.devToolsToggles, 2);
});

test('マウス無効の切り替えは、最前面の固定とツールバーの表示に反映される', () => {
  assert.deepEqual(result.clickThroughOn, { onTop: true, toolbar: 'true' });
  assert.deepEqual(result.clickThroughOff, { onTop: false, toolbar: 'false' });
});

test('auto を外した高さは、ウィンドウの大きさを変えても変わらない', () => {
  assert.equal(result.manualHeight, 1234);
  assert.notEqual(result.autoHeight, 1234);
});

test('エラーを出さずに動く', () => {
  assert.deepEqual(result.errors, []);
});
