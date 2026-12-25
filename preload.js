const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mainProcess', {
  onDisableMouseChanged: (listener) => {
    ipcRenderer.on('disable-mouse-changed', (_event, disabled) => listener(disabled));
  },
});
