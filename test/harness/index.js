// 本物の main.js を、ウィンドウを表示せずグローバルショートカットも奪わずに動かし、観測結果を 1 行の JSON で出す。
const fs = require('fs');
const Module = require('module');
const http = require('http');
const path = require('path');
const electron = require('electron');

const { app, Menu, webContents } = electron;
const appDir = path.resolve(process.env.APP_DIR ?? path.join(__dirname, '..', '..'));
const mainPath = path.join(appDir, 'main.js');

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
let ignoresMouse = false;
const shortcuts = {};
const errors = [];
const updateNotice = { urls: [], messages: [] };
class HiddenWindow extends electron.BrowserWindow {
  constructor(options) {
    super({ ...options, show: false });
    this.focus = () => {};
    const setIgnoreMouseEvents = this.setIgnoreMouseEvents.bind(this);
    this.setIgnoreMouseEvents = (ignore, ...rest) => {
      ignoresMouse = ignore;
      setIgnoreMouseEvents(ignore, ...rest);
    };
    mainWindow = this;
  }
}
const overrides = {
  // 配布したアプリと同じ起動の経路を通す。
  app: new Proxy(app, {
    get: (target, key) => {
      if (key === 'isPackaged') return true;
      return typeof target[key] === 'function' ? target[key].bind(target) : target[key];
    },
  }),
  BrowserWindow: HiddenWindow,
  // 起動時の更新の確認には、新しいリリースがあると答え、「このバージョンは飛ばす」を選ぶ。
  net: {
    fetch: async (url) => {
      updateNotice.urls.push(url);
      return new Response(JSON.stringify({ tag_name: 'v999.0.0' }));
    },
  },
  dialog: {
    showMessageBox: async ({ message }) => {
      updateNotice.messages.push(message);
      return { response: 2 };
    },
  },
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
  '[::1]:3000',
  '192.168.0.10:8080/path',
  'my-mac.local',
  'my-mac.local.:3000',
  'intranet',
  'example.com',
  'example.com/a?b=c',
  'example.com:80/a',
  'example.com:8080',
  'example.com?q=1',
  '日本語.jp/ページ',
  ' https://example.com/ ',
  'http://example.com/',
  '',
  'file:///etc/hosts',
  'mailto:someone@example.com',
  'mailto:123@example.com',
  'someone@example.com',
  '/example.com/a',
  'foo bar',
  'javascript:alert(1)',
];
const requests = [];
const server = http.createServer((req, res) => {
  requests.push(req.url);
  res.setHeader('content-type', 'text/html');
  res.end('<title>guest</title><p>guest</p>');
});

const checkUrlBox = async ({ guest, inHost, origin, submitUrl }) => {
  const isAt = (url) => guest.getURL() === `${origin}${url}` && !guest.isLoading();
  const fileUrl = await submitUrl('file:///etc/hosts');
  const recovered = await submitUrl(`${origin}/second`);
  await waitFor('second page', () => isAt('/second'));

  await submitUrl('file:///etc/hosts');
  await guest.executeJavaScript("location.href = '/linked'; 0");
  await waitFor('linked page', () => isAt('/linked'));
  const linked = await waitFor('URL box update', () => inHost(`(() => {
    const input = document.getElementById('url');
    return input.value.endsWith('/linked') && { valid: input.checkValidity() };
  })()`));

  return {
    fileUrl,
    recovered,
    linked,
    webUrls: await inHost(`Object.fromEntries(${JSON.stringify(urlInputs)}.map((input) => [input, toWebUrl(input)]))`),
  };
};

const checkMenu = async ({ guest }) => {
  const pickMenu = (accelerator) => Menu.getApplicationMenu().items
    .flatMap((item) => item.submenu?.items ?? [])
    .find((item) => item.accelerator === accelerator)
    ?.click();

  const path = new URL(guest.getURL()).pathname;
  const count = () => requests.filter((requested) => requested === path).length;
  const before = count();
  pickMenu('CmdOrCtrl+R');
  await waitFor('reload', () => count() === before + 1 && !guest.isLoading());

  let devToolsToggles = 0;
  guest.toggleDevTools = () => { devToolsToggles += 1; };
  pickMenu('F12');
  pickMenu(process.platform === 'darwin' ? 'Alt+Command+I' : 'Ctrl+Shift+I');

  return { reloadedUrl: guest.getURL(), devToolsToggles };
};

const readLicenseMenu = () => {
  const opened = [];
  electron.shell.openPath = (file) => opened.push(path.relative(process.resourcesPath, file));
  const { submenu } = Menu.getApplicationMenu().items.find(({ role }) => role === 'help');
  submenu.items.forEach((item) => item.click());
  return submenu.items.map(({ label }, index) => [label, opened[index]]);
};

const checkClickThrough = async ({ inHost }) => {
  const toggle = async () => {
    shortcuts['CommandOrControl+M']();
    return {
      ignoresMouse,
      onTop: mainWindow.isAlwaysOnTop(),
      toolbar: await inHost("document.getElementById('form').dataset.disable_mouse"),
    };
  };
  return { clickThroughOn: await toggle(), clickThroughOff: await toggle() };
};

const checkControls = async ({ inHost, origin, submitUrl }) => {
  const input = (id, value) => inHost(`(() => {
    const element = document.getElementById('${id}');
    element.value = ${value};
    element.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const read = () => inHost(`(() => {
    const byId = (id) => document.getElementById(id);
    const { style } = byId('webview');
    return {
      alpha: [style.opacity, byId('alpha').textContent],
      scale: [style.transform, byId('scale').textContent],
      width: [byId('wrapper').style.width, byId('width').value, byId('rangeWidth').value],
      height: [style.height, byId('height').value],
      fittedHeight: byId('wrapper').offsetHeight / Number(byId('scale').textContent),
    };
  })()`);
  const resize = async (height) => {
    await inHost("window.resized = new Promise((resolve) => window.addEventListener('resize', () => setTimeout(resolve), { once: true })); 0");
    mainWindow.setSize(800, height);
    await inHost('window.resized');
  };

  await input('rangeAlpha', 0.3);
  await input('rangeWidth', 640);
  await input('rangeScale', 0.5);
  const scaled = await read();
  await resize(600);
  const resizedWithAuto = await read();

  await input('rangeScale', 0.7);
  const { height: fractionalHeight } = await read();
  const submitted = await submitUrl(`${origin}/fractional`);

  await inHost("document.getElementById('autoHeight').click()");
  await input('height', 2000);
  await resize(700);
  const resizedWithoutAuto = await read();

  return { scaled, resizedWithAuto, fractionalHeight, submitted, resizedWithoutAuto };
};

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

  const loaded = await submitUrl(`${origin.replace('http://', '')}/first`);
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

  const context = { guest, inHost, origin, submitUrl };
  return {
    loaded,
    permissions,
    notificationRequest,
    requestedPermissions,
    externalLaunch,
    ...await checkUrlBox(context),
    ...await checkMenu(context),
    ...await checkClickThrough(context),
    ...await checkControls(context),
    licenseMenu: readLicenseMenu(),
    updateNotice: {
      ...updateNotice,
      skippedVersion: fs.readFileSync(path.join(app.getPath('userData'), 'skipped-version.txt'), 'utf8'),
    },
    chromiumVersion: process.versions.chrome,
    requests,
    errors,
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
app.on('web-contents-created', (_event, contents) => {
  contents.on('console-message', ({ level, message }) => {
    if (level === 'error') errors.push(message);
  });
  contents.on('preload-error', (_preloadEvent, _path, error) => errors.push(error.message));
});
require(mainPath);
run().then(finish, fail);
