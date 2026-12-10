const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('visorgit', {
  openWorktree: (path) => ipcRenderer.invoke('worktree:open', path),
  refreshWorktree: () => ipcRenderer.invoke('worktree:refresh'),
  readDiff: (fileId, view, fingerprintOnly = false) => ipcRenderer.invoke('worktree:diff', fileId, view, fingerprintOnly),
  showFileMenu: (fileId) => ipcRenderer.invoke('worktree:file-menu', fileId),
  onWorktreeChanged: (refresh) => { ipcRenderer.on('worktree:changed', () => refresh()); },
});
