const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('visorgit', {
  openWorktree: (path) => ipcRenderer.invoke('worktree:open', path),
  getSavedWorktrees: () => ipcRenderer.invoke('worktree:get-saved'),
  removeSavedWorktree: (path) => ipcRenderer.invoke('worktree:remove-saved', path),
  renameSavedWorktree: (path, name) => ipcRenderer.invoke('worktree:rename-saved', path, name),
  onWorktreeSaved: (refresh) => { ipcRenderer.on('worktree:saved', (_event, repositories) => refresh(repositories)); },
  refreshWorktree: () => ipcRenderer.invoke('worktree:refresh'),
  readDiff: (fileId, view, fingerprintOnly = false) => ipcRenderer.invoke('worktree:diff', fileId, view, fingerprintOnly),
  showFileMenu: (fileId) => ipcRenderer.invoke('worktree:file-menu', fileId),
  onWorktreeChanged: (refresh) => { ipcRenderer.on('worktree:changed', () => refresh()); },
});
