const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('visorgit', {
  openWorktree: (path) => ipcRenderer.invoke('worktree:open', path),
  readDiff: (fileIndex, view) => ipcRenderer.invoke('worktree:diff', fileIndex, view),
});
