const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('visorgit', {
  openWorktree: (path) => ipcRenderer.invoke('worktree:open', path),
  refreshWorktree: () => ipcRenderer.invoke('worktree:refresh'),
  readDiff: (fileId, view, fingerprintOnly = false) => ipcRenderer.invoke('worktree:diff', fileId, view, fingerprintOnly),
});
