// 本物の main.js を、ウィンドウを表示せずグローバルショートカットも奪わずに動かし、観測結果を 1 行の JSON で出す。
const Module = require('module');
const http = require('http');
const path = require('path');
const electron = require('electron');

const { app, Menu, webContents } = electron;
const mainPath = path.join(__dirname, '..', '..', 'main.js');

const finish = (result) => {
  process.stdout.write(`\nRESULT ${JSON.stringify(result)}\n`, () => app.exit(0));
};
const fail = (error) => {
  process.stderr.write(`${error?.stack ?? error}\n`, () => app.exit(1));
};
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);

let mainWindow;
let externalLaunch = 'no handler';
const shortcuts = {};
const errors = [];
class HiddenWindow extends electron.BrowserWindow {
  constructor(options) {
    super({ ...options, show: false });
    this.focus = () => {};
    mainWindow = this;
  }
}
const overrides = {
  BrowserWindow: HiddenWindow,
  globalShortcut: {
    register: (accelerator, callback) => {
      shortcuts[accelerator] = callback;
      return true;
    },
  },
};
const patchedElectron = new Proxy({}, { get: (_, key) => overrides[key] ?? electron[key] });
const load = Module._load;
Module._load = function (request, parent, ...rest) {
  if (request === 'electron' && parent?.filename === mainPath) return patchedElectron;
  return load.call(this, request, parent, ...rest);
};

const waitFor = async (label, check) => {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`timeout: ${label}`);
};

const urlInputs = [
  'localhost:3000',
  '192.168.0.10:8080/path',
  'my-mac.local',
  'example.com',
  'example.com/a?b=c',
  ' https://example.com/ ',
  'http://example.com/',
  '',
  'file:///etc/hosts',
  'mailto:someone@example.com',
  'javascript:alert(1)',
];
const requests = [];
const server = http.createServer((req, res) => {
  requests.push(req.url);
  res.setHeader('content-type', 'text/html');
  res.end('<title>guest</title><p>guest</p>');
});

const run = async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  await app.whenReady();
  const host = await waitFor('host page', () => mainWindow && !mainWindow.webContents.isLoading() && mainWindow.webContents);
  const inHost = (code) => host.executeJavaScript(code, true);
  const submitUrl = (value) => inHost(`(() => {
    const input = document.getElementById('url');
    input.value = ${JSON.stringify(value)};
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('form').requestSubmit();
    return { src: document.querySelector('webview').src, message: input.validationMessage };
  })()`);
  const pickMenu = (accelerator) => Menu.getApplicationMenu().items
    .flatMap((item) => item.submenu?.items ?? [])
    .find((item) => item.accelerator === accelerator)
    ?.click();
  const requestCount = (url) => requests.filter((requested) => requested === url).length;

  const loaded = await submitUrl(`${origin}/first`);
  const guest = await waitFor('guest page', () => webContents.getAllWebContents()
    .find((contents) => contents.getType() === 'webview' && contents.getURL() === `${origin}/first` && !contents.isLoading()));

  const permissions = await guest.executeJavaScript(`Promise.all(
    ['geolocation', 'notifications', 'camera', 'microphone', 'clipboard-read', 'clipboard-write'].map(
      async (name) => [name, (await navigator.permissions.query({ name })).state],
    ),
  ).then(Object.fromEntries)`);
  const notificationRequest = await guest.executeJavaScript('Notification.requestPermission()', true);

  if (externalLaunch !== 'no handler') {
    await guest.executeJavaScript("location.href = 'transparent-browser-test://open'; 0");
    await waitFor('external launch request', () => externalLaunch !== 'not requested');
  }

  await guest.executeJavaScript("location.href = '/linked'; 0");
  await waitFor('linked page', () => requestCount('/linked') === 1 && !guest.isLoading());
  pickMenu('CmdOrCtrl+R');
  await waitFor('reload', () => requestCount('/linked') === 2 && !guest.isLoading());

  let devToolsToggles = 0;
  guest.toggleDevTools = () => { devToolsToggles += 1; };
  pickMenu('F12');
  pickMenu(process.platform === 'darwin' ? 'Alt+Command+I' : 'Ctrl+Shift+I');

  const readClickThrough = async () => ({
    onTop: mainWindow.isAlwaysOnTop(),
    toolbar: await inHost("document.getElementById('form').dataset.disable_mouse"),
  });
  shortcuts['CommandOrControl+M']();
  const clickThroughOn = await readClickThrough();
  shortcuts['CommandOrControl+M']();
  const clickThroughOff = await readClickThrough();

  const heightAfterResize = (auto) => inHost(`(() => {
    const checkbox = document.getElementById('autoHeight');
    if (checkbox.checked !== ${auto}) checkbox.click();
    const height = document.getElementById('height');
    height.value = 1234;
    height.dispatchEvent(new Event('input', { bubbles: true }));
    window.dispatchEvent(new Event('resize'));
    return Number(height.value);
  })()`);

  return {
    loaded,
    errors,
    reloadedUrl: guest.getURL(),
    devToolsToggles,
    clickThroughOn,
    clickThroughOff,
    manualHeight: await heightAfterResize(false),
    autoHeight: await heightAfterResize(true),
    webUrls: await inHost(`Object.fromEntries(${JSON.stringify(urlInputs)}.map((input) => [input, toWebUrl(input)]))`),
    requests,
    permissions,
    notificationRequest,
    externalLaunch,
    fileUrl: await submitUrl('file:///etc/hosts'),
    recovered: await submitUrl(`${origin}/second`),
    schemeless: await submitUrl(origin.replace('http://', '')),
  };
};

app.dock?.hide();
app.on('ready', () => {
  const session = electron.session.defaultSession;
  // 手元のサーバー以外への通信は止める。
  session.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    ({ url }, callback) => {
      const isTestServer = new URL(url).host === `127.0.0.1:${server.address()?.port}`;
      callback({ cancel: !isTestServer });
    },
  );
  // 外部アプリの起動は、アプリの答えを記録したうえで必ず止める (許可すると OS のダイアログが出る)。
  const setHandler = session.setPermissionRequestHandler.bind(session);
  session.setPermissionRequestHandler = (handler) => {
    externalLaunch = 'not requested';
    setHandler((contents, permission, callback, details) => {
      handler(contents, permission, (granted) => {
        if (permission !== 'openExternal') return callback(granted);
        externalLaunch = granted ? 'granted' : 'denied';
        callback(false);
      }, details);
    });
  };
});
app.on('web-contents-created', (_event, contents) => {
  contents.on('console-message', ({ level, message }) => {
    if (level === 'error') errors.push(message);
  });
  contents.on('preload-error', (_preloadEvent, _path, error) => errors.push(error.message));
});
require(mainPath);
run().then(finish, fail);
