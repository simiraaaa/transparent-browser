const path = require('path');
const { Menu, shell } = require('electron');
const { LICENSE_FILES } = require('./license-files');

const isMac = process.platform === 'darwin';

const buildMenu = ({ getGuest, licenseDir }) => {
  const toggleDevTools = {
    label: 'Toggle Developer Tools',
    click: () => getGuest()?.toggleDevTools(),
  };

  return Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        // role: 'reload' はフォーカスのある側を対象にするので、URL 欄にいると枠のほうが再読み込みされる。
        { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => getGuest()?.reload() },
        { label: 'Force Reload', accelerator: 'Shift+CmdOrCtrl+R', click: () => getGuest()?.reloadIgnoringCache() },
        { ...toggleDevTools, accelerator: isMac ? 'Alt+Command+I' : 'Ctrl+Shift+I' },
        { ...toggleDevTools, accelerator: 'F12', visible: false },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
    ...(licenseDir ? [{
      role: 'help',
      submenu: LICENSE_FILES.map(({ label, file }) => ({
        label,
        click: () => shell.openPath(path.join(licenseDir, file)),
      })),
    }] : []),
  ]);
};

module.exports = { buildMenu };
