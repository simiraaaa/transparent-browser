const ALLOWED = new Set(['fullscreen', 'clipboard-sanitized-write']);

// ハンドラーを置かないと、Electron はカメラや外部アプリの起動 (openExternal) などを確認なしで許可する。
const restrictPermissions = (session) => {
  session.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(ALLOWED.has(permission));
  });
  session.setPermissionCheckHandler((_webContents, permission) => ALLOWED.has(permission));
};

module.exports = { restrictPermissions };
