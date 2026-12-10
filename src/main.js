const { app, BrowserWindow, ipcMain, nativeTheme, net, protocol } = require('electron');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { openWorktree, readDiff } = require('./worktree');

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

  return window.loadURL(page);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});

app.on('window-all-closed', () => app.quit());
