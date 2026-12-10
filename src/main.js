const { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol } = require('electron');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { openWorktree, readDiff, canDiscard, discardChanges } = require('./worktree');

const page = 'visorgit://app/index.html';
const assets = new Map(['index.html', 'renderer.js', 'diff-view.js', 'styles.css'].map((name) => [
  `visorgit://app/${name}`,
  pathToFileURL(join(__dirname, name)).href,
]));

protocol.registerSchemesAsPrivileged([
  { scheme: 'visorgit', privileges: { standard: true, secure: true } },
]);

app.whenReady().then(() => {
  protocol.handle('visorgit', ({ url }) => {
    const asset = assets.get(url);
    return asset ? net.fetch(asset) : new Response(null, { status: 404 });
  });

  nativeTheme.themeSource = 'dark';
  const window = new BrowserWindow({
    width: 1040,
    height: 720,
    minWidth: 560,
    minHeight: 410,
    backgroundColor: '#11161d',
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  window.removeMenu();
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  function isAppWindow(event) {
    return event.sender === window.webContents &&
      event.senderFrame === window.webContents.mainFrame && event.senderFrame?.url === page;
  }

  let worktree;
  let latestOpen = 0;
  let discarding = false;
  ipcMain.handle('worktree:open', async (event, path) => {
    if (!isAppWindow(event)) {
      return { error: 'No se pudo abrir el árbol de trabajo desde esta ventana.' };
    }
    const request = ++latestOpen;
    worktree = undefined;
    const result = await openWorktree(path);
    if (request === latestOpen && !result.error) worktree = result;
    return result;
  });

  ipcMain.handle('worktree:refresh', async (event) => {
    if (!isAppWindow(event) || !worktree) {
      return { error: 'No se pudo actualizar el árbol de trabajo.' };
    }
    const active = worktree;
    const result = await openWorktree(active.path);
    if (worktree === active && !result.error) worktree = result;
    return result;
  });

  ipcMain.handle('worktree:diff', (event, fileId, view, fingerprintOnly) => {
    if (!isAppWindow(event) || !worktree || typeof fileId !== 'string') {
      return { error: 'No se pudo abrir el diff desde esta ventana.' };
    }
    const file = worktree.files.find(({ id }) => id === fileId);
    return readDiff(worktree.path, file, view, fingerprintOnly === true);
  });

  async function confirmDiscard(session, fileId) {
    if (discarding || session !== latestOpen) return;
    const active = worktree;
    const file = active?.files.find(({ id }) => id === fileId);
    if (!active || !canDiscard(active, file)) return;

    discarding = true;
    let result;
    try {
      const answer = await dialog.showMessageBox(window, {
        type: 'warning',
        title: 'Descartar cambios',
        message: '¿Descartar los cambios de este archivo?',
        detail: `${file.path}\n\nSe restaurará la versión del último commit. Se perderán sus cambios preparados y pendientes.`,
        buttons: ['Cancelar', 'Descartar cambios'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (answer.response !== 1 || session !== latestOpen) return;

      const current = await openWorktree(active.path);
      if (session !== latestOpen) return;
      if (current.error) result = current;
      else if (current.head !== active.head) result = { error: 'El último commit cambió. Vuelve a seleccionar el archivo.' };
      else result = await discardChanges(current, current.files.find(({ id }) => id === fileId));
    } catch {
      result = { error: 'No se pudo descartar el cambio.' };
    } finally {
      discarding = false;
    }

    if (session !== latestOpen || window.isDestroyed()) return;
    window.webContents.send('worktree:changed');
    if (result.error) {
      await dialog.showMessageBox(window, { type: 'error', message: result.error, buttons: ['Aceptar'] }).catch(() => {});
    }
  }

  ipcMain.handle('worktree:file-menu', (event, fileId) => {
    if (!isAppWindow(event) || !worktree || typeof fileId !== 'string') return;
    const file = worktree.files.find(({ id }) => id === fileId);
    if (!file) return;
    const session = latestOpen;
    Menu.buildFromTemplate([{
      label: 'Descartar cambios',
      enabled: !discarding && canDiscard(worktree, file),
      click: () => { void confirmDiscard(session, fileId); },
    }]).popup({ window });
  });

  return window.loadURL(page);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});

app.on('window-all-closed', () => app.quit());
