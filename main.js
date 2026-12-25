const path = require('path');
const {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  Menu,
  net,
  session,
  shell,
} = require('electron');
const { buildMenu } = require('./menu');
const { restrictPermissions } = require('./permissions');
const { notifyUpdate } = require('./update-notice');

let mainWindow = null;
let guest = null;

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('ready', () => {
  restrictPermissions(session.defaultSession);
  Menu.setApplicationMenu(buildMenu({
    getGuest: () => guest,
    licenseDir: app.isPackaged ? process.resourcesPath : null,
  }));

  let disableMouse = false;
  // PCのグローバルショートカットキーを上書き
  // マウス無効最前面トグル
  globalShortcut.register('CommandOrControl+M', () => {
    disableMouse = !disableMouse;
    // マウスの無効有効設定
    mainWindow.setIgnoreMouseEvents(disableMouse);
    // 最前面のトグル
    mainWindow.setAlwaysOnTop(disableMouse);
    mainWindow.focus();
    mainWindow.webContents.send('disable-mouse-changed', disableMouse);
  });

  mainWindow = new BrowserWindow({
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      // webview タグを使うには必要
      webviewTag: true,
    },
    width: 800,
    height: 800,
    // ウィンドウ透過
    transparent: true,
    // 影なし
    hasShadow: false,
  });
  mainWindow.webContents.on('did-attach-webview', (_event, contents) => {
    guest = contents;
  });
  mainWindow.loadFile(path.join(__dirname, 'frame.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
    app.quit();
  });

  if (app.isPackaged) {
    notifyUpdate({
      fetch: (url, options) => net.fetch(url, options),
      showMessageBox: (options) => dialog.showMessageBox(options),
      openExternal: (url) => shell.openExternal(url),
      currentVersion: app.getVersion(),
      skippedVersionFile: path.join(app.getPath('userData'), 'skipped-version.txt'),
    }).catch((error) => {
      console.warn('更新を知らせる処理に失敗した:', error.message);
    });
  }
});
