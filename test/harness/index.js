// 本物の main.js を、ウィンドウを表示せずグローバルショートカットも奪わずに動かし、観測結果を 1 行の JSON で出す。
const Module = require('module');
const http = require('http');
const path = require('path');
const electron = require('electron');

const { app, webContents } = electron;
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
let requestHandler;
let externalLaunch = 'no handler';
class HiddenWindow extends electron.BrowserWindow {
  constructor(options) {
    super({ ...options, show: false });
    this.focus = () => {};
    mainWindow = this;
  }
}
const overrides = {
  BrowserWindow: HiddenWindow,
  globalShortcut: { register: () => true },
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
  const submitUrl = (value) => inHost(`
    url.value = ${JSON.stringify(value)};
    url.dispatchEvent(new Event('input', { bubbles: true }));
    form.requestSubmit();
    ({ src: f.src, message: url.validationMessage })
  `);

  const loaded = await submitUrl(`${origin}/first`);
  const guest = await waitFor('guest page', () => webContents.getAllWebContents()
    .find((contents) => contents.getType() === 'webview' && contents.getURL() === `${origin}/first` && !contents.isLoading()));

  const permissions = await guest.executeJavaScript(`Promise.all(
    ['geolocation', 'notifications', 'camera', 'microphone', 'clipboard-read', 'clipboard-write'].map(
      async (name) => [name, (await navigator.permissions.query({ name })).state],
    ),
  ).then(Object.fromEntries)`);
  const notificationRequest = await guest.executeJavaScript('Notification.requestPermission()', true);

  const requestedPermissions = Object.fromEntries(
    ['media', 'geolocation', 'notifications', 'clipboard-read', 'openExternal', 'fullscreen', 'clipboard-sanitized-write'].map((permission) => {
      let answer = 'no handler';
      requestHandler?.(guest, permission, (granted) => { answer = granted; }, {});
      return [permission, answer];
    }),
  );

  if (externalLaunch !== 'no handler') {
    await guest.executeJavaScript("location.href = 'transparent-browser-test://open'; 0");
    await waitFor('external launch request', () => externalLaunch !== 'not requested');
  }

  const fileUrl = await submitUrl('file:///etc/hosts');
  const recovered = await submitUrl(`${origin}/second`);
  await waitFor('second page', () => guest.getURL() === `${origin}/second` && !guest.isLoading());

  await submitUrl('file:///etc/hosts');
  await guest.executeJavaScript("location.href = '/linked'; 0");
  await waitFor('linked page', () => guest.getURL() === `${origin}/linked` && !guest.isLoading());
  const linked = await waitFor('URL box update', () => inHost(`(() => {
    const input = document.getElementById('url');
    return input.value.endsWith('/linked') && { valid: input.checkValidity() };
  })()`));

  return {
    loaded,
    requests,
    permissions,
    notificationRequest,
    externalLaunch,
    requestedPermissions,
    fileUrl,
    linked,
    recovered,
  };
};

app.dock?.hide();
app.on('ready', () => {
  const session = electron.session.defaultSession;
  // 手元のサーバー以外への通信は止める。
  session.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    ({ url }, callback) => {
      callback({ cancel: new URL(url).host !== `127.0.0.1:${server.address()?.port}` });
    },
  );
  // 外部アプリの起動は、アプリの答えを記録したうえで必ず止める (許可すると OS のダイアログが出る)。
  const setHandler = session.setPermissionRequestHandler.bind(session);
  session.setPermissionRequestHandler = (handler) => {
    requestHandler = handler;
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
require(mainPath);
run().then(finish, fail);
