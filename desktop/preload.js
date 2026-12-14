const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shbakhDesktop', {
  isElectron: true,
  minimize: () => ipcRenderer.send('win-minimize'),
  maximize: () => ipcRenderer.send('win-maximize'),
  hideToTray: () => ipcRenderer.send('win-hide-tray'),
  quit: () => ipcRenderer.send('win-quit'),
  browseExe: () => ipcRenderer.invoke('browse-exe')
});

