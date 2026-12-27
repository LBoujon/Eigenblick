const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('eigenblickDesktop', {
  isDesktop: true,
  platform: process.platform,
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
