const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('visorgit', {
  onAppDialog: (show) => { ipcRenderer.on('app:dialog', (_event, options) => show(options)); },
  answerAppDialog: (id, accepted) => ipcRenderer.send('app:dialog-response', id, accepted),
  chooseWorktreeFolder: () => ipcRenderer.invoke('worktree:choose-folder'),
  openWorktree: (path) => ipcRenderer.invoke('worktree:open', path),
  openWorktreeGroup: (groupName) => ipcRenderer.invoke('worktree:open-group', groupName),
  getSavedWorktrees: () => ipcRenderer.invoke('worktree:get-saved'),
  removeSavedWorktree: (path) => ipcRenderer.invoke('worktree:remove-saved', path),
  renameSavedWorktree: (path, name) => ipcRenderer.invoke('worktree:rename-saved', path, name),
  onWorktreeSaved: (refresh) => { ipcRenderer.on('worktree:saved', (_event, repositories) => refresh(repositories)); },
  refreshWorktree: () => ipcRenderer.invoke('worktree:refresh'),
  readDiff: (path, fileId, view, fingerprintOnly = false) => ipcRenderer.invoke('worktree:diff', path, fileId, view, fingerprintOnly),
  commitFiles: (selections, message) => ipcRenderer.invoke('worktree:commit', selections, message),
  revertPendingCommit: (selection) => ipcRenderer.invoke('worktree:revert-pending', selection),
  fetchWorktrees: (manual) => ipcRenderer.invoke('worktree:fetch', manual),
  pushBranches: (selections) => ipcRenderer.invoke('worktree:push', selections),
  showFileMenu: (path, fileId) => ipcRenderer.invoke('worktree:file-menu', path, fileId),
  runFileAction: (path, fileId, actionId) => ipcRenderer.invoke('worktree:file-action', path, fileId, actionId),
  onWorktreeChanged: (refresh) => { ipcRenderer.on('worktree:changed', () => refresh()); },
});
