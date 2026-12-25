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

test('スキームを省いて入力した URL を開く', () => {
  assert.match(result.loaded.src, /^http:\/\/127\.0\.0\.1:\d+\/first$/);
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

test('スキームを省いた入力は、手元のアドレスなら http、それ以外は https で開く', () => {
  assert.deepEqual(result.webUrls, {
    'localhost:3000': 'http://localhost:3000/',
    '[::1]:3000': 'http://[::1]:3000/',
    '192.168.0.10:8080/path': 'http://192.168.0.10:8080/path',
    'my-mac.local': 'http://my-mac.local/',
    'my-mac.local.:3000': 'http://my-mac.local.:3000/',
    intranet: 'http://intranet/',
    'example.com': 'https://example.com/',
    'example.com/a?b=c': 'https://example.com/a?b=c',
    'example.com:80/a': 'https://example.com:80/a',
    'example.com:8080': 'https://example.com:8080/',
    'example.com?q=1': 'https://example.com/?q=1',
    '日本語.jp/ページ': 'https://xn--wgv71a119e.jp/%E3%83%9A%E3%83%BC%E3%82%B8',
    ' https://example.com/ ': 'https://example.com/',
    'http://example.com/': 'http://example.com/',
    '': null,
    'file:///etc/hosts': null,
    'mailto:someone@example.com': null,
    'mailto:123@example.com': null,
    'someone@example.com': null,
    '/example.com/a': null,
    'foo bar': null,
    'javascript:alert(1)': null,
  });
});

test('リロードのメニューは、表示中のページを読み直す', () => {
  assert.match(result.reloadedUrl, /\/linked$/);
});

test('F12 と開発者ツールのメニューは、表示したページの開発者ツールを切り替える', () => {
  assert.equal(result.devToolsToggles, 2);
});

test('マウス無効の切り替えは、クリックの透過・最前面の固定・ツールバーの表示をそろえて変える', () => {
  assert.deepEqual(result.clickThroughOn, { ignoresMouse: true, onTop: true, toolbar: 'true' });
  assert.deepEqual(result.clickThroughOff, { ignoresMouse: false, onTop: false, toolbar: 'false' });
});

test('スライダーの値が、ページの透明度・倍率・幅と表示に反映される', () => {
  assert.deepEqual(result.scaled.alpha, ['0.3', '0.3']);
  assert.deepEqual(result.scaled.scale, ['scale(0.5)', '0.5']);
  assert.deepEqual(result.scaled.width, ['640px', '640', '640']);
});

test('auto の高さは、倍率とウィンドウの大きさに合わせて変わる', () => {
  for (const { height, fittedHeight } of [result.scaled, result.resizedWithAuto]) {
    assert.deepEqual(height, [`${fittedHeight}px`, String(fittedHeight)]);
  }
  assert.notEqual(result.scaled.fittedHeight, result.resizedWithAuto.fittedHeight);
});

test('高さが小数になる倍率でも、URL を開ける', () => {
  assert.match(result.fractionalHeight[1], /\./);
  assert.match(result.submitted.src, /\/fractional$/);
});

test('auto を外した高さは、ウィンドウの大きさを変えても変わらない', () => {
  assert.notEqual(result.resizedWithoutAuto.fittedHeight, result.resizedWithAuto.fittedHeight);
  assert.deepEqual(result.resizedWithoutAuto.height, ['2000px', '2000']);
});

test('配布したアプリの Help メニューから、4 つのライセンス表記を開ける', () => {
  assert.deepEqual(result.licenseMenu, [
    ['transparent-browser License', 'LICENSE.txt'],
    ['Third-Party Notices', 'THIRD_PARTY_NOTICES.txt'],
    ['Electron License', 'LICENSE.electron.txt'],
    ['Chromium Licenses', 'LICENSES.chromium.html'],
  ]);
});

test('配布したアプリは、起動時に新しいリリースを知らせ、飛ばしたバージョンを覚える', () => {
  assert.deepEqual(result.updateNotice, {
    urls: ['https://api.github.com/repos/simiraaaa/transparent-browser/releases/latest'],
    messages: ['新しいバージョン v999.0.0 があります'],
    skippedVersion: 'v999.0.0',
  });
});

test('THIRD_PARTY_NOTICES.txt は、同梱する Chromium のバージョンを指している', () => {
  const notices = fs.readFileSync(path.join(__dirname, '..', 'THIRD_PARTY_NOTICES.txt'), 'utf8');
  assert.equal(notices.match(/^Chromium ([\d.]+)/m)[1], result.chromiumVersion);
});

test('エラーを出さずに動く', () => {
  assert.deepEqual(result.errors, []);
});
