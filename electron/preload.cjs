const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('eigenblickDesktop', {
  isDesktop: true,
  platform: process.platform,
  getWindowState: () => ipcRenderer.invoke('eigenblick:get-window-state'),
  setWindowSize: (width, height) => ipcRenderer.invoke('eigenblick:set-window-size', width, height),
  setWindowMode: (mode) => ipcRenderer.invoke('eigenblick:set-window-mode', mode),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('eigenblick:set-always-on-top', flag),
  openFileDialog: () => ipcRenderer.invoke('eigenblick:open-file-dialog'),
  setCloseGuard: (flag) => ipcRenderer.send('eigenblick:set-close-guard', Boolean(flag)),
  confirmClose: () => ipcRenderer.send('eigenblick:confirm-close'),
  saveAndClose: (payload) => ipcRenderer.invoke('eigenblick:save-and-close', payload),
  onCloseRequested: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('eigenblick:close-requested', handler);
    return () => ipcRenderer.removeListener('eigenblick:close-requested', handler);
  },
});
