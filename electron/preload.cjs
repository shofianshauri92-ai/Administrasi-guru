const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopApp', {
  isDesktopApp: true,
  platform: process.platform,
  saveFile: (filename, base64Data) =>
    ipcRenderer.invoke('sag:save-file', { filename, base64: base64Data }),
});
