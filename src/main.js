const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeTheme, net, protocol, screen, shell } = require('electron');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

let readyWindow;
let activationPending = false;

function activateMainWindow() {
  if (!readyWindow || readyWindow.isDestroyed()) {
    activationPending = true;
    return;
  }
  activationPending = false;
  if (readyWindow.isMinimized()) readyWindow.restore();
  if (!readyWindow.isVisible()) readyWindow.show();
  readyWindow.focus();
}

app.on('second-instance', activateMainWindow);
const appId = 'VisorGit.Desktop';
if (process.platform === 'win32') app.setAppUserModelId(appId);

const { existsSync, mkdirSync, renameSync, writeFileSync } = require('node:fs');
const { lstat, readFile, realpath, stat } = require('node:fs/promises');
const { dirname, join, posix, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { parseEnv } = require('node:util');
const { createAvatarLoader } = require('./github-avatar');
const { readZoomPercent, isZoomPercent } = require('./zoom');
const { createCloneService } = require('./clone-repositories');
const { readGithubRepo, trashWslWorktree, mergeWorktreeBranch, resolveWorktreeMerge, prepareBranchDeletion } = require('./worktree');
const { openWorktree, readBranches, renameWorktreeBranch, deleteWorktreeBranch, switchWorktreeBranch, createWorktreeBranch, readBranchChangeStashFiles, readBranchChangeStashDiff, restoreBranchChangeStash, discardBranchChangeStash, readDiff, readHistory, readCommitHistory, readHistoryCommitInfo, readGithubHttpsCredential, canDiscard, discardChanges, commitFiles, commitLines, fetchBranch, fetchAndPullWorktree, pushBranch, revertPendingCommit, revertHistoryCommit, absoluteFilePath, openInCode, desktopPath } = require('./worktree');
const {
  addSavedWorktree,
  findSavedWorktreeGroup,
  loadSavedWorktrees,
  readSavedWorktreeGroup,
  removeSavedWorktree,
  renameSavedWorktree,
  saveWorktrees,
  writeJsonAtomically,
} = require('./saved-worktrees');

const page = 'visorgit://app/index.html';
const assets = new Map(['index.html', 'renderer.js', 'clone-dialog.js', 'diff-view.js', 'history-view.js', 'file-selection.js', 'keyboard-shortcuts.js', 'saved-repo-labels.js', 'branch-name.js', 'styles.css'].map((name) => [
  `visorgit://app/${name}`,
  pathToFileURL(join(__dirname, name)).href,
]));

protocol.registerSchemesAsPrivileged([
  { scheme: 'visorgit', privileges: { standard: true, secure: true } },
]);

// Windows obtiene el nombre y el icono del remitente del acceso del menú Inicio.
function registerWindowsShortcut(icon) {
  const programs = join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  const shortcut = join(programs, 'Visorgit.lnk');
  const legacy = join(programs, 'Electron.lnk');
  try {
    if (existsSync(shortcut)) return;
    if (existsSync(legacy)) {
      const old = shell.readShortcutLink(legacy);
      if (old.appUserModelId === appId && old.target === process.execPath) {
        renameSync(legacy, shortcut);
      }
    }
    const saved = shell.writeShortcutLink(shortcut, existsSync(shortcut) ? 'update' : 'create', {
      target: process.execPath,
      args: app.isPackaged ? '' : `"${app.getAppPath()}"`,
      icon, iconIndex: 0, appUserModelId: appId,
    });
    if (!saved) console.warn('No se pudo registrar el acceso de Visorgit.');
  } catch (error) {
    console.warn('No se pudo registrar el acceso de Visorgit.', error.message);
  }
}

app.whenReady().then(async () => {
  protocol.handle('visorgit', ({ url }) => {
    const asset = assets.get(url);
    return asset ? net.fetch(asset) : new Response(null, { status: 404 });
  });

  nativeTheme.themeSource = 'dark';
  const minWidth = 560;
  const minHeight = 410;
  const userData = app.getPath('userData');
  const windowStatePath = join(userData, 'window-state.json');
  const windowState = await readFile(windowStatePath, 'utf8').then(JSON.parse).catch(() => null);
  const displays = screen.getAllDisplays();
  const primaryDisplay = screen.getPrimaryDisplay();
  const savedWidth = Number.isInteger(windowState?.width) && windowState.width >= minWidth ? windowState.width : 1040;
  const savedHeight = Number.isInteger(windowState?.height) && windowState.height >= minHeight ? windowState.height : 720;
  const hasSavedPosition = Number.isFinite(windowState?.x) && Number.isFinite(windowState?.y);
  let initialBounds = { width: savedWidth, height: savedHeight };
  if (hasSavedPosition) {
    const savedRect = { x: windowState.x, y: windowState.y, width: savedWidth, height: savedHeight };
    const savedDisplay = displays.find(({ id }) => id === windowState.displayId);
    const visibleOnDisplay = displays.some(({ workArea }) =>
      Math.min(savedRect.x + savedRect.width, workArea.x + workArea.width) - Math.max(savedRect.x, workArea.x) >= 100 &&
      Math.min(savedRect.y + savedRect.height, workArea.y + workArea.height) - Math.max(savedRect.y, workArea.y) >= 50);
    const display = savedDisplay ?? (visibleOnDisplay ? screen.getDisplayMatching(savedRect) : primaryDisplay);
    const { workArea } = display;
    const minX = workArea.x - savedWidth + 120;
    const maxX = workArea.x + workArea.width - 120;
    const minY = workArea.y;
    const maxY = workArea.y + workArea.height - 48;
    initialBounds = {
      x: Math.max(minX, Math.min(windowState.x, maxX)),
      y: Math.max(minY, Math.min(windowState.y, maxY)),
      width: Math.min(savedWidth, Math.max(minWidth, workArea.width)),
      height: Math.min(savedHeight, Math.max(minHeight, workArea.height)),
    };
  }
  let zoomPercent = readZoomPercent(windowState);
  const icon = join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
  const window = new BrowserWindow({
    ...initialBounds,
    minWidth,
    minHeight,
    show: false,
    backgroundColor: '#11161d',
    icon,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  if (process.platform === 'win32') {
    // Al recibir el enlace, Electron necesita la ruta del proyecto en desarrollo.
    const args = app.isPackaged ? [] : [app.getAppPath()];
    if (!app.setAsDefaultProtocolClient('visorgit-open', process.execPath, args)) {
      console.warn('No se pudo registrar el enlace de las notificaciones de Visorgit.');
    }
    registerWindowsShortcut(icon);
    window.setAppDetails({
      appId,
      appIconPath: icon,
      relaunchDisplayName: 'Visor Git',
      relaunchCommand: app.isPackaged ? `"${process.execPath}"` : `"${process.execPath}" "${app.getAppPath()}"`,
    });
  }

  let maximized = windowState?.maximized === true;
  window.on('maximize', () => { maximized = true; });
  window.on('unmaximize', () => { if (!window.isMinimized()) maximized = false; });
  window.once('ready-to-show', () => {
    window.webContents.setZoomFactor(zoomPercent / 100);
    if (maximized) window.maximize();
    window.show();
    readyWindow = window;
    if (activationPending) activateMainWindow();
  });
  window.on('close', () => {
    const bounds = window.getNormalBounds();
    const display = screen.getDisplayMatching(window.getBounds());
    try {
      mkdirSync(userData, { recursive: true });
      writeFileSync(windowStatePath, JSON.stringify({ ...bounds, displayId: display.id, maximized, zoomPercent }));
    } catch (error) {
      console.error('No se pudo guardar el estado de la ventana.', error);
    }
  });

  window.removeMenu();
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  function isAppWindow(event) {
    return event.sender === window.webContents &&
      event.senderFrame === window.webContents.mainFrame && event.senderFrame?.url === page;
  }

  ipcMain.handle('app:get-zoom', (event) => isAppWindow(event) ? zoomPercent : 100);
  ipcMain.on('app:notify', (event, body) => {
    if (!isAppWindow(event) || typeof body !== 'string') return;
    if (window.isFocused() && !window.isMinimized()) return;
    require('./notify')(body, appId, activateMainWindow);
  });
  ipcMain.on('app:set-zoom', (event, percent, preview) => {
    if (!isAppWindow(event) || !isZoomPercent(percent)) return;
    window.webContents.setZoomFactor(percent / 100);
    if (!preview) zoomPercent = percent;
  });

  let nextDialogId = 0;
  let pendingDialog;
  function finishDialog(accepted = false) {
    const request = pendingDialog;
    pendingDialog = undefined;
    request?.resolve(accepted);
  }
  window.on('closed', () => finishDialog());
  window.webContents.on('render-process-gone', () => finishDialog());
  ipcMain.on('app:dialog-response', (event, id, accepted) => {
    if (isAppWindow(event) && pendingDialog?.id === id) finishDialog(accepted === true);
  });

  function showAppDialog(options) {
    if (window.isDestroyed() || pendingDialog) return Promise.resolve(false);
    return new Promise((resolve) => {
      const id = ++nextDialogId;
      pendingDialog = { id, resolve };
      window.webContents.send('app:dialog', { ...options, id });
    });
  }

  let activeSelection;
  let activeWorktrees = new Map();
  const savedWorktreesPath = join(app.getPath('userData'), 'saved-worktrees.json');
  let savedWorktrees = await loadSavedWorktrees(savedWorktreesPath);
  let savedWorktreesWrite = Promise.resolve();

  function persistSavedWorktrees() {
    const snapshot = savedWorktrees;
    savedWorktreesWrite = savedWorktreesWrite.catch(() => {}).then(() => saveWorktrees(savedWorktreesPath, snapshot));
    return savedWorktreesWrite;
  }

  let latestOpen = 0;
  let choosingFolder = false;
  let discarding = false;
  let writing = false;
  const pushing = new Set();
  let browsingDuringWrite = false;
  let fetching;
  function activeWorktreeMap(members) {
    return new Map(members.filter(({ error }) => !error).map((member) => [member.path, member]));
  }

  const cloneService = createCloneService();
  const visibilityCachePath = join(userData, 'repository-visibility.json');
  const visibilityData = await readFile(visibilityCachePath, 'utf8').then(JSON.parse).catch(() => null);
  const visibilityRemotes = new Map();
  const visibilityPaths = new Map();
  const visibilityRequests = new Map();
  const visibilityMaxAge = 30 * 60_000;
  for (const [name, entry] of Object.entries(visibilityData?.remotes ?? {})) {
    if (typeof entry?.restricted === 'boolean' && Number.isFinite(entry.checkedAt)) visibilityRemotes.set(name, entry);
  }
  for (const [path, name] of Object.entries(visibilityData?.paths ?? {})) {
    if (visibilityRemotes.has(name)) visibilityPaths.set(path, name);
  }
  let visibilityWrite = Promise.resolve();
  function persistVisibility() {
    visibilityWrite = visibilityWrite.then(() => {
      const paths = savedWorktrees.flatMap(({ path }) => visibilityPaths.has(path) ? [[path, visibilityPaths.get(path)]] : []);
      const remotes = [...new Set(paths.map(([, name]) => name))]
        .filter(name => visibilityRemotes.has(name)).map(name => [name, visibilityRemotes.get(name)]);
      return writeJsonAtomically(visibilityCachePath, {
        paths: Object.fromEntries(paths),
        remotes: Object.fromEntries(remotes),
      });
    }).catch(() => {});
  }
  ipcMain.handle('worktree:cached-visibility', (event) => {
    if (!isAppWindow(event)) return [];
    return savedWorktrees.flatMap(({ path }) => {
      const restricted = visibilityRemotes.get(visibilityPaths.get(path))?.restricted;
      return typeof restricted === 'boolean' ? [[path, restricted]] : [];
    });
  });
  ipcMain.handle('worktree:saved-status', async (event) => {
    if (!isAppWindow(event)) return [];
    const paths = savedWorktrees.map(({ path }) => path);
    const statuses = [];
    for (let start = 0; start < paths.length; start += 6) {
      const batch = await Promise.all(paths.slice(start, start + 6).map(async (path) => {
        const result = await openWorktree(path).catch(() => null);
        if (!result?.files) return null;
        return {
          path,
          dirty: result.files.length > 0,
          outgoing: Boolean(result.push?.pendingCommit) || result.push?.ahead > 0,
          incoming: result.push?.behind > 0,
        };
      }));
      statuses.push(...batch.filter(Boolean));
    }
    return statuses;
  });
  ipcMain.handle('worktree:visibility', async (event, path) => {
    if (!isAppWindow(event) || !savedWorktrees.some(saved => saved.path === path)) return null;
    try {
      const remote = await readGithubRepo(path);
      if (!remote) return visibilityRemotes.get(visibilityPaths.get(path))?.restricted ?? null;
      const name = new URL(remote.url).pathname.slice(1).toLowerCase();
      if (visibilityPaths.get(path) !== name) {
        visibilityPaths.set(path, name);
        persistVisibility();
      }
      const cached = visibilityRemotes.get(name);
      if (cached && Date.now() - cached.checkedAt < visibilityMaxAge) return cached.restricted;
      if (!visibilityRequests.has(name)) {
        const request = cloneService.visibility(name, () => readGithubHttpsCredential(remote.repo, remote.url))
          .then(restricted => {
            if (typeof restricted !== 'boolean') return cached?.restricted ?? null;
            visibilityRemotes.set(name, { restricted, checkedAt: Date.now() });
            persistVisibility();
            return restricted;
          })
          .catch(() => cached?.restricted ?? null)
          .finally(() => visibilityRequests.delete(name));
        visibilityRequests.set(name, request);
      }
      return await visibilityRequests.get(name);
    } catch {
      return null;
    }
  });
  ipcMain.handle('clone:list', async (event) => {
    if (!isAppWindow(event)) return { error: 'Ventana no autorizada.' };
    return cloneService.list().catch(() => ({ error: 'No se pudieron consultar las cuentas de GitHub.' }));
  });
  ipcMain.handle('clone:repository', async (event, request) => {
    if (!isAppWindow(event) || writing || discarding || choosingFolder) {
      return { error: 'No se puede clonar durante otra operación.' };
    }
    writing = true;
    try {
      return await cloneService.clone(request);
    } catch {
      return { error: 'No se pudo completar la clonación.' };
    } finally {
      writing = false;
    }
  });

  ipcMain.handle('worktree:choose-folder', async (event, forClone) => {
    if (!isAppWindow(event)) return { error: 'No se pudo abrir el selector de carpetas desde esta ventana.' };
    if (choosingFolder || writing) return { error: 'Espera a que termine la operación en curso.' };
    choosingFolder = true;
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(window, {
        title: forClone === true ? 'Elegir carpeta para clonar' : 'Agregar repositorio',
        buttonLabel: 'Seleccionar carpeta',
        properties: ['openDirectory'],
      });
      return canceled ? {} : { path: filePaths[0] };
    } finally {
      choosingFolder = false;
    }
  });

  ipcMain.handle('worktree:open', async (event, path) => {
    if (!isAppWindow(event)) {
      return { error: 'No se pudo abrir el árbol de trabajo desde esta ventana.' };
    }
    if (writing && !browsingDuringWrite) return { error: 'Espera a que termine la operación en curso.' };
    const request = ++latestOpen;
    const selection = { type: 'worktree', worktrees: [] };
    activeSelection = selection;
    activeWorktrees = new Map();
    let result = await openWorktree(path);
    if (request === latestOpen && activeSelection === selection && !result.error) {
      const saved = savedWorktrees.find(({ path: savedPath }) => savedPath === result.path);
      selection.worktrees = [{ path: result.path, name: saved?.name ?? null }];
      activeWorktrees = new Map([[result.path, { ...result, name: saved?.name ?? null }]]);
      savedWorktrees = addSavedWorktree(savedWorktrees, result.path);
      try {
        await persistSavedWorktrees();
      } catch {
        result = { ...result, saveError: 'El repositorio se abrió, pero no se pudo guardar en la lista.' };
      }
      if (request === latestOpen && !window.isDestroyed()) {
        window.webContents.send('worktree:saved', { path: result.path, repositories: savedWorktrees });
      }
    }
    return result;
  });

  ipcMain.handle('worktree:open-group', async (event, groupName) => {
    if (!isAppWindow(event) || typeof groupName !== 'string') {
      return { error: 'No se pudo abrir el grupo desde esta ventana.' };
    }
    if (writing && !browsingDuringWrite) return { error: 'Espera a que termine la operación en curso.' };
    const worktrees = findSavedWorktreeGroup(savedWorktrees, groupName);
    if (!worktrees) return { error: 'El grupo ya no contiene varios worktrees guardados.' };

    const request = ++latestOpen;
    const selection = {
      type: 'group',
      name: groupName,
      worktrees: worktrees.map(({ path, name }) => ({ path, name })),
    };
    activeSelection = selection;
    activeWorktrees = new Map();

    const members = await readSavedWorktreeGroup(selection.worktrees, openWorktree);
    if (request === latestOpen && activeSelection === selection) activeWorktrees = activeWorktreeMap(members);
    return { groupName, members };
  });

  ipcMain.handle('worktree:get-saved', (event) => {
    if (!isAppWindow(event)) return [];
    return savedWorktrees;
  });

  ipcMain.handle('worktree:remove-saved', async (event, path) => {
    if (!isAppWindow(event) || typeof path !== 'string') return { error: 'No se pudo quitar el repositorio guardado.' };
    if (!savedWorktrees.some((worktree) => worktree.path === path)) {
      return { error: 'El repositorio seleccionado ya no está en la lista.', repositories: savedWorktrees };
    }
    if (writing || discarding || fetching) return { error: 'Espera a que termine la operación de Git en curso.' };

    writing = true;
    try {
      const confirmed = await showAppDialog({
        title: 'Remover repositorio',
        message: '¿Mover el repositorio y todos sus archivos a la papelera?',
        detail: `${path}\n\nTambién se moverán los cambios sin commit y los archivos sin seguimiento.`,
        action: 'Mover a la papelera',
        confirm: true,
      });
      if (!confirmed) return { canceled: true };

      let folder;
      try {
        const worktree = await openWorktree(path);
        if (worktree.error || worktree.path !== path) throw new Error('Repositorio inválido.');
        folder = await desktopPath(path);
        const canonical = await realpath(folder);
        const comparable = (value) => process.platform === 'win32' ? resolve(value).toLowerCase() : resolve(value);
        const metadata = await lstat(join(folder, '.git'));
        if (dirname(canonical) === canonical || comparable(canonical) !== comparable(folder) ||
            (!metadata.isDirectory() && !metadata.isFile())) throw new Error('Carpeta inválida.');
      } catch {
        return { error: 'No se pudo validar la carpeta del repositorio. Se conservó en la lista.' };
      }

      try {
        if (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(folder)) await trashWslWorktree(path);
        else await shell.trashItem(folder);
      } catch {
        return { error: 'No se pudo mover la carpeta a la papelera. Se conservó en la lista.' };
      }

      savedWorktrees = removeSavedWorktree(savedWorktrees, path);
      visibilityPaths.delete(path);
      persistVisibility();
      const viewCleared = Boolean(activeSelection?.worktrees.some(worktree => worktree.path === path));
      if (viewCleared) {
        latestOpen += 1;
        activeSelection = undefined;
        activeWorktrees.clear();
      }
      const result = { repositories: savedWorktrees, viewCleared };
      try {
        await persistSavedWorktrees();
      } catch {
        result.error = 'La carpeta se movió a la papelera, pero no se pudo guardar el cambio en la lista.';
      }
      return result;
    } finally {
      writing = false;
    }
  });

  ipcMain.handle('worktree:rename-saved', async (event, path, name) => {
    if (!isAppWindow(event) || typeof path !== 'string' || typeof name !== 'string' || [...name].length > 80) {
      return { error: 'El nombre visible no es válido.' };
    }
    const updated = renameSavedWorktree(savedWorktrees, path, name);
    if (!updated) return { error: 'No se encontró el worktree guardado.' };

    const previous = savedWorktrees;
    savedWorktrees = updated;
    try {
      await persistSavedWorktrees();
    } catch {
      if (savedWorktrees === updated) savedWorktrees = previous;
      return { error: 'No se pudo guardar el nombre del worktree.', repositories: savedWorktrees };
    }
    return { repositories: savedWorktrees };
  });

  ipcMain.handle('worktree:refresh', async (event) => {
    if (!isAppWindow(event) || !activeSelection?.worktrees.length) {
      return { error: 'No se pudo actualizar el árbol de trabajo.' };
    }
    const active = activeSelection;
    if (active.type === 'group') {
      const members = await readSavedWorktreeGroup(active.worktrees, openWorktree);
      if (activeSelection === active) activeWorktrees = activeWorktreeMap(members);
      return { groupName: active.name, members };
    }

    const path = active.worktrees[0].path;
    const result = await openWorktree(path);
    if (activeSelection === active && !result.error) {
      const name = active.worktrees[0].name;
      activeWorktrees = new Map([[path, { ...result, name }]]);
    }
    return result;
  });

  ipcMain.handle('worktree:branches', async (event, paths) => {
    if (!isAppWindow(event) || !Array.isArray(paths) || paths.length < 1 || paths.length > 100 ||
        paths.some((path) => typeof path !== 'string') || new Set(paths).size !== paths.length) {
      return { error: 'No se pudo leer la lista de ramas del proyecto.' };
    }
    const worktrees = paths.map((path) => activeWorktrees.get(path));
    if (worktrees.some((worktree) => !worktree)) return { error: 'El worktree ya no está disponible.' };
    const results = await Promise.all(worktrees.map(async (worktree) => ({
      path: worktree.path,
      ...await readBranches(worktree),
    })));
    return { results };
  });

  function validBranchActionRequest(selection) {
    return selection && typeof selection.path === 'string' && selection.path.length <= 32_768 &&
      typeof selection.name === 'string' && selection.name.length > 0 && selection.name.length <= 1024 && !selection.name.includes('\0') &&
      ['local', 'remote'].includes(selection.kind) &&
      typeof selection.expectedHash === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(selection.expectedHash) &&
      (selection.currentBranch === null || typeof selection.currentBranch === 'string') &&
      (selection.currentHead === null || typeof selection.currentHead === 'string' &&
        /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(selection.currentHead)) &&
      typeof selection.gitExe === 'string';
  }

  async function readBranchActionTarget(selection) {
    const worktree = activeWorktrees.get(selection.path);
    if (!worktree || !activeSelection?.worktrees.some(({ path }) => path === selection.path)) {
      return { error: 'El worktree seleccionado ya no está disponible.' };
    }
    if (worktree.branch !== selection.currentBranch || worktree.head !== selection.currentHead ||
        (worktree.gitExe ?? '') !== selection.gitExe) {
      return { error: 'El worktree cambió. Actualiza el repositorio y vuelve a intentarlo.' };
    }
    const available = await readBranches(worktree);
    if (available.error) return available;
    const branch = available.branches.find(({ name, kind }) => name === selection.name && kind === selection.kind);
    if (!branch || branch.hash !== selection.expectedHash) {
      return { error: 'La rama cambió o ya no está disponible. Actualiza la lista de ramas.' };
    }
    return { worktree, branch };
  }

  async function applyBranchOperation(path, active, result) {
    const original = activeWorktrees.get(path);
    if (activeSelection !== active || !original) {
      return { error: 'El repositorio activo cambió. Vuelve a seleccionarlo e inténtalo otra vez.' };
    }
    if (result.worktree && !result.worktree.error) {
      activeWorktrees.set(path, { ...result.worktree, name: original.name ?? null });
    } else if (result.changed) {
      const refreshed = await openWorktree(path);
      if (!refreshed.error) activeWorktrees.set(path, { ...refreshed, name: original.name ?? null });
    }
    return result;
  }

  ipcMain.handle('worktree:branch-menu', async (event, selection) => {
    if (!isAppWindow(event) || !validBranchActionRequest(selection)) return;
    if (writing || discarding || fetching) return;
    const target = await readBranchActionTarget(selection);
    if (target.error) {
      await showFileError(target.error);
      return;
    }
    const { worktree, branch } = target;
    const active = activeSelection;
    const session = latestOpen;
    const mutation = !writing && !discarding && !fetching;
    const worktreeLabel = worktree.name || posix.basename(worktree.path) || worktree.path;
    const duplicateLabel = active?.worktrees.some(({ path, name }) =>
      path !== worktree.path && (name || posix.basename(path) || path) === worktreeLabel);
    const operation = {
      path: worktree.path,
      name: branch.name,
      oldName: branch.name,
      kind: branch.kind,
      branchName: branch.branchName ?? branch.name,
      remote: branch.remote,
      remoteDefault: branch.remoteDefault === true,
      expectedHash: branch.hash,
      currentBranch: worktree.branch ?? null,
      currentHead: worktree.head ?? null,
      gitExe: worktree.gitExe ?? '',
    };
    Menu.buildFromTemplate([
      {
        label: 'Renombrar',
        enabled: mutation && !branch.remoteDefault,
        click: () => {
          if (activeSelection === active && session === latestOpen && !writing && !discarding && !fetching) {
            window.webContents.send('worktree:branch-rename-request', operation);
          }
        },
      },
      {
        label: 'Copiar nombre',
        click: () => {
          if (session === latestOpen && !window.isDestroyed()) clipboard.writeText(branch.name);
        },
      },
      { type: 'separator' },
      {
        label: 'Merge con la rama actual',
        enabled: mutation && Boolean(worktree.branch && worktree.head) &&
          !worktree.mergeHead && !branch.current && !branch.remoteDefault,
        click: () => { void runMergeAction(worktree, active, session, {
          title: 'Merge con la rama actual',
          message: `¿Integrar «${branch.name}» en «${worktree.branch}»?`,
          detail: active?.type === 'group'
            ? (duplicateLabel ? `${worktreeLabel} · ${worktree.path}` : worktreeLabel)
            : undefined,
          action: 'Hacer merge',
        }, (current) => mergeWorktreeBranch(current, operation)); },
      },
      {
        label: 'Eliminar',
        enabled: mutation && !branch.current && !branch.remoteDefault,
        click: () => { void confirmBranchDelete(worktree, operation, active, session); },
      },
    ]).popup({ window });
  });

  async function offerConflictResolution({ repo, files, stash }) {
    if (!files?.length) return;
    const stashDetails = stash
      ? `\n\nSe conservó el respaldo en git stash (${stash.slice(0, 7)}).`
      : '';
    const shouldOpenInCode = await showAppDialog({
      title: stash ? 'Conflictos al restaurar los cambios' : 'Conflictos pendientes',
      message: stash
        ? 'Al restaurar los cambios locales se produjeron conflictos. Puedes abrir los archivos afectados para resolverlos.'
        : 'Hay conflictos sin resolver. Abre los archivos afectados para resolverlos antes de continuar.',
      detail: `${repo.name ? `${repo.name}\n` : ''}${repo.path}\n\n${files.join('\n')}${stashDetails}`,
      action: 'Resolver en VS Code',
      cancelAction: 'Cerrar',
      confirm: true,
    });
    if (!shouldOpenInCode) return;
    try {
      await openInCode(repo.path, files, repo);
    } catch {
      return process.platform === 'win32'
        ? 'No se pudo abrir VS Code. Comprueba que Visual Studio Code esté instalado en Windows.'
        : 'No se pudo abrir VS Code. Comprueba que puedas ejecutar code desde una terminal.';
    }
  }

  async function showConflictDialog(repo, files, stash) {
    const error = await offerConflictResolution({ repo, files, stash });
    if (error) await showFileError(error);
  }

  async function runMergeAction(worktree, active, session, confirmation, execute) {
    if (writing || discarding || fetching || session !== latestOpen || activeSelection !== active) return;
    writing = true;
    try {
      const confirmed = await showAppDialog({ ...confirmation, confirm: true });
      if (!confirmed || session !== latestOpen || activeSelection !== active) return;
      const current = activeWorktrees.get(worktree.path);
      if (!current) return;
      const result = await applyBranchOperation(worktree.path, active, await execute(current));
      if (session !== latestOpen || window.isDestroyed()) return;
      if (result.changed) {
        window.webContents.send('worktree:changed');
        window.webContents.send('worktree:branches-changed');
      }
      if (!worktree.mergeHead && result.worktree?.mergeHead) {
        const files = result.worktree.files.filter(file => file.conflict).map(file => file.path);
        await showConflictDialog(worktree, files);
      }
      if (result.error) await showFileError(result.error);
    } catch {
      if (session === latestOpen) await showFileError('No se pudo completar la operación de merge.');
    } finally {
      writing = false;
    }
  }

  ipcMain.handle('worktree:resolve-merge', (event, selection) => {
    if (!isAppWindow(event) || !['finish', 'abort'].includes(selection?.action)) return;
    const worktree = activeWorktrees.get(selection.path);
    if (!worktree?.mergeHead || worktree.mergeHead !== selection.mergeHead ||
        worktree.branch !== selection.branch || worktree.head !== selection.head) {
      return showFileError('El merge cambió. Actualiza la lista e inténtalo nuevamente.');
    }
    const abort = selection.action === 'abort';
    return runMergeAction(worktree, activeSelection, latestOpen, {
      title: abort ? 'Abortar merge' : 'Finalizar merge',
      detail: worktree.path,
      message: abort
        ? '¿Abortar el merge y descartar las resoluciones hechas durante esta operación?'
        : 'Confirma que resolviste los conflictos. Se prepararán los archivos en conflicto y se creará el commit de merge.',
      action: abort ? 'Abortar merge' : 'Finalizar merge',
    }, (current) => resolveWorktreeMerge(current, selection));
  });

  async function confirmBranchDelete(worktree, selection, active, session) {
    if (writing || discarding || fetching || session !== latestOpen || activeSelection !== active) return;
    writing = true;
    try {
      const prepared = await prepareBranchDeletion(worktree, selection);
      if (session !== latestOpen || activeSelection !== active) return;
      if (prepared.error) return await showFileError(prepared.error);
      const { targets } = prepared;
      const { local, remote } = targets;
      const confirmed = await showAppDialog({
        title: 'Eliminar rama',
        message: local && remote
          ? `¿Eliminar la rama local «${local}» y la rama remota «${remote}»?`
          : local ? `¿Eliminar la rama local «${local}»?` : `¿Eliminar «${remote}» del servidor?`,
        detail: remote
          ? 'La rama remota se eliminará del servidor y puede afectar a otras personas.'
          : 'Git solo permitirá eliminarla si ya está integrada. La rama no se forzará ni se borrarán sus commits.',
        action: 'Eliminar rama',
        confirm: true,
      });
      if (!confirmed || session !== latestOpen || activeSelection !== active) return;
      const current = activeWorktrees.get(selection.path);
      if (!current) return;
      const result = await deleteWorktreeBranch(current, selection, targets);
      const applied = await applyBranchOperation(selection.path, active, result);
      if (session !== latestOpen || window.isDestroyed()) return;
      if (applied.changed || applied.worktree) {
        window.webContents.send('worktree:changed');
        window.webContents.send('worktree:branches-changed');
      }
      if (applied.error) await showFileError(applied.error);
    } catch {
      if (session === latestOpen) await showFileError('No se pudo eliminar la rama.');
    } finally {
      writing = false;
    }
  }

  ipcMain.handle('worktree:rename-branch', async (event, selection) => {
    if (!isAppWindow(event) || !validBranchActionRequest(selection) ||
        typeof selection.newName !== 'string' || !selection.newName || selection.newName.length > 1024 || selection.newName.includes('\0')) {
      return { error: 'No se pudo renombrar la rama.' };
    }
    if (writing || discarding || fetching) return { error: 'Espera a que termine la operación en curso.' };
    const target = await readBranchActionTarget(selection);
    if (target.error) return target;
    const { worktree } = target;
    const active = activeSelection;
    writing = true;
    try {
      const result = await renameWorktreeBranch(worktree, selection);
      return applyBranchOperation(selection.path, active, result);
    } catch {
      return { error: 'No se pudo renombrar la rama.' };
    } finally {
      writing = false;
    }
  });

  ipcMain.handle('worktree:switch-branch', async (event, selection) => {
    if (!isAppWindow(event) || !selection || typeof selection.path !== 'string' ||
        typeof selection.name !== 'string' || !selection.name || selection.name.length > 1024 || selection.name.includes('\0') ||
        !['local', 'remote'].includes(selection.kind) ||
        (selection.currentBranch !== null && typeof selection.currentBranch !== 'string') ||
        (selection.currentHead !== null && (typeof selection.currentHead !== 'string' ||
          !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(selection.currentHead))) ||
        typeof selection.gitExe !== 'string' ||
        (selection.choice !== undefined && !['leave', 'bring'].includes(selection.choice))) {
      return { error: 'No se pudo cambiar a la rama seleccionada.' };
    }
    if (writing || discarding || fetching) return { error: 'Espera a que termine la operación en curso.' };
    const worktree = activeWorktrees.get(selection.path);
    if (!worktree) return { error: 'El worktree seleccionado ya no está disponible.' };
    const active = activeSelection;

    writing = true;
    try {
      const result = await switchWorktreeBranch(worktree, selection);
      if (activeSelection !== active || !activeWorktrees.has(selection.path)) {
        return { error: 'El repositorio activo cambió. Vuelve a seleccionarlo e inténtalo otra vez.' };
      }
      if (result.requiresChoice || result.unchanged) return result;
      let worktreeUpdated = false;
      if (result.updatedWorktree && !result.updatedWorktree.error) {
        activeWorktrees.set(selection.path, { ...result.updatedWorktree, name: worktree.name ?? null });
        worktreeUpdated = true;
      }
      if (result.branchChanged) {
        const refreshed = await openWorktree(selection.path);
        if (!refreshed.error) {
          activeWorktrees.set(selection.path, { ...refreshed, name: worktree.name ?? null });
          worktreeUpdated = true;
        }
      }
      if (result.error) return { error: result.error, branchChanged: result.branchChanged, worktreeUpdated };
      activeWorktrees.set(selection.path, { ...result, name: worktree.name ?? null });
      const { path, branch, warning, conflicts, stash } = result;
      if (conflicts?.length) await showConflictDialog(worktree, conflicts, stash);
      return { path, branch, warning, conflicts, stash };
    } finally {
      writing = false;
    }
  });

  ipcMain.handle('worktree:create-branch', async (event, selection) => {
    if (!isAppWindow(event) || !selection || typeof selection.path !== 'string' ||
        typeof selection.name !== 'string' || !selection.name.trim() || selection.name.length > 1024 ||
        (selection.currentBranch !== null && typeof selection.currentBranch !== 'string') ||
        (selection.currentHead !== null && (typeof selection.currentHead !== 'string' ||
          !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(selection.currentHead))) || typeof selection.gitExe !== 'string') {
      return { error: 'No se pudo crear la rama.' };
    }
    if (writing || discarding || fetching) return { error: 'Espera a que termine la operación en curso.' };
    const worktree = activeWorktrees.get(selection.path);
    if (!worktree) return { error: 'El worktree seleccionado ya no está disponible.' };
    const active = activeSelection;

    writing = true;
    try {
      const result = await createWorktreeBranch(worktree, selection);
      if (activeSelection !== active || !activeWorktrees.has(selection.path)) {
        return { error: 'El repositorio activo cambió. Vuelve a seleccionarlo e inténtalo otra vez.' };
      }
      if (result.branchChanged) {
        const refreshed = await openWorktree(selection.path);
        if (!refreshed.error) activeWorktrees.set(selection.path, { ...refreshed, name: worktree.name ?? null });
        return { error: result.error, branchChanged: true };
      }
      if (result.error) return result;
      activeWorktrees.set(selection.path, { ...result, name: worktree.name ?? null });
      return { path: result.path, branch: result.branch };
    } finally {
      writing = false;
    }
  });

  function validBranchStashSelection(selection) {
    return selection && typeof selection.path === 'string' && typeof selection.branch === 'string' &&
      selection.branch.length > 0 && typeof selection.head === 'string' &&
      /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(selection.head) && typeof selection.hash === 'string' &&
      /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(selection.hash);
  }

  function selectedBranchStash(selection) {
    if (!validBranchStashSelection(selection)) return undefined;
    const worktree = activeWorktrees.get(selection.path);
    if (!worktree || worktree.branch !== selection.branch || worktree.head !== selection.head ||
        !worktree.stashes?.some((stash) => stash.hash === selection.hash && stash.branch === selection.branch)) return undefined;
    return worktree;
  }

  ipcMain.handle('worktree:stash-files', async (event, selection) => {
    if (!isAppWindow(event)) return { error: 'No se pudo leer el cambio guardado desde esta ventana.' };
    const worktree = selectedBranchStash(selection);
    if (!worktree) return { error: 'La rama cambió o el cambio guardado ya no está disponible. Actualiza la vista.' };
    return readBranchChangeStashFiles(worktree, selection);
  });

  ipcMain.handle('worktree:stash-diff', async (event, selection, path) => {
    if (!isAppWindow(event) || typeof path !== 'string') return { error: 'No se pudo leer el diff guardado desde esta ventana.' };
    const worktree = selectedBranchStash(selection);
    if (!worktree) return { error: 'La rama cambió o el cambio guardado ya no está disponible. Actualiza la vista.' };
    return readBranchChangeStashDiff(worktree, selection, path);
  });

  ipcMain.handle('worktree:stash-restore', async (event, selection) => {
    if (!isAppWindow(event) || !validBranchStashSelection(selection)) {
      return { error: 'No se pudo restaurar el cambio guardado.' };
    }
    if (writing || discarding || fetching) return { error: 'Espera a que termine la operación en curso.' };
    const worktree = selectedBranchStash(selection);
    if (!worktree) return { error: 'La rama cambió o el cambio guardado ya no está disponible. Actualiza la vista.' };
    const active = activeSelection;
    writing = true;
    try {
      const result = await restoreBranchChangeStash(worktree, selection);
      if (activeSelection !== active || !activeWorktrees.has(selection.path)) {
        return { error: 'El repositorio activo cambió. Vuelve a seleccionarlo e inténtalo otra vez.' };
      }
      if (result.repo && !result.repo.error) {
        activeWorktrees.set(selection.path, { ...result.repo, name: worktree.name ?? null });
      }
      const { conflicts, warning, error } = result;
      if (conflicts?.length) await showConflictDialog(worktree, conflicts, result.stash);
      return { conflicts, warning, error };
    } finally {
      writing = false;
    }
  });

  ipcMain.handle('worktree:stash-discard', async (event, selection) => {
    if (!isAppWindow(event) || !validBranchStashSelection(selection)) {
      return { error: 'No se pudo descartar el cambio guardado.' };
    }
    if (writing || discarding || fetching) return { error: 'Espera a que termine la operación en curso.' };
    const worktree = selectedBranchStash(selection);
    if (!worktree) return { error: 'La rama cambió o el cambio guardado ya no está disponible. Actualiza la vista.' };
    const active = activeSelection;
    const request = latestOpen;
    discarding = true;
    try {
      const confirmed = await showAppDialog({
        title: 'Descartar cambios guardados',
        message: 'Se eliminará este stash y no podrás recuperarlo desde Visor Git.',
        detail: `${selection.branch}\n${worktree.name ? `${worktree.name}\n` : ''}${worktree.path}\n\n${selection.hash}`,
        action: 'Descartar',
        cancelAction: 'Cancelar',
        confirm: true,
      });
      if (!confirmed) return { canceled: true };
      if (latestOpen !== request || activeSelection !== active || selectedBranchStash(selection) !== worktree) {
        return { error: 'El repositorio o el stash cambió. Actualiza la vista e inténtalo otra vez.' };
      }
      const result = await discardBranchChangeStash(worktree, selection);
      if (result.repo && !result.repo.error) {
        activeWorktrees.set(selection.path, { ...result.repo, name: worktree.name ?? null });
      }
      return { error: result.error };
    } finally {
      discarding = false;
    }
  });

  const { suggestCommit } = require('./commit-suggestion');
  let suggestingCommit = false;
  ipcMain.handle('worktree:suggest-commit', async (event, path, fileIds) => {
    const worktree = isAppWindow(event) && activeWorktrees.get(path);
    if (!worktree || activeSelection?.type === 'group') return { error: 'Abre un repositorio individual para generar el mensaje.' };
    if (!Array.isArray(fileIds) || !fileIds.length || fileIds.length > worktree.files.length ||
        fileIds.some((id) => typeof id !== 'string')) {
      return { error: 'Marca los archivos que quieres incluir en la sugerencia.' };
    }
    const selectedIds = new Set(fileIds);
    if (suggestingCommit) return { error: 'Ya se está generando un mensaje.' };
    const selection = activeSelection;
    suggestingCommit = true;
    try {
      let apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        try {
          const env = await readFile(join(app.getAppPath(), '.env'), 'utf8');
          apiKey = parseEnv(env).GEMINI_API_KEY?.trim();
        } catch (error) {
          if (error.code !== 'ENOENT') return { error: 'No se pudo leer la configuración de Gemini en .env.' };
        }
      }
      if (!apiKey) return { error: 'Configura GEMINI_API_KEY en .env o en el entorno de Visor Git.' };
      const current = await openWorktree(path);
      if (current.error) return { error: current.error };
      if (selection !== activeSelection || current.branch !== worktree.branch || current.head !== worktree.head) {
        return { error: 'Cambió el repositorio o la rama. Vuelve a intentarlo.' };
      }
      const files = current.files.filter(({ id }) => selectedIds.has(id));
      if (files.length !== selectedIds.size) return { error: 'Los archivos seleccionados cambiaron. Revisa la selección.' };
      return await suggestCommit({ ...current, files }, readDiff, apiKey);
    } finally {
      suggestingCommit = false;
    }
  });

  ipcMain.handle('worktree:diff', (event, path, fileId, view, fingerprintOnly, contextFor) => {
    if (!isAppWindow(event) || typeof path !== 'string' || typeof fileId !== 'string') {
      return { error: 'No se pudo abrir el diff desde esta ventana.' };
    }
    const worktree = activeWorktrees.get(path);
    if (!worktree) return { error: 'El worktree seleccionado ya no está disponible.' };
    const file = worktree.files.find(({ id }) => id === fileId);
    return readDiff(worktree, file, view, fingerprintOnly === true,
      typeof contextFor === 'string' && /^[a-f0-9]{64}$/.test(contextFor) ? contextFor : undefined);
  });

  ipcMain.handle('history:list', (event, path, offset) => {
    const worktree = isAppWindow(event) && activeWorktrees.get(path);
    if (!worktree || !Number.isSafeInteger(offset) || offset < 0) return { error: 'El repositorio ya no está disponible.' };
    return readHistory(worktree, offset);
  });

  ipcMain.handle('history:commit', (event, path, hash, file) => {
    const worktree = isAppWindow(event) && activeWorktrees.get(path);
    if (!worktree || (file !== undefined && typeof file !== 'string')) return { error: 'El repositorio ya no está disponible.' };
    return readCommitHistory(worktree, hash, file);
  });

  async function runWorktrees(worktrees, run) {
    const results = [];
    for (const worktree of worktrees) {
      results.push({ path: worktree.path, ...await run(worktree) });
    }
    return { results };
  }

  async function writeWorktrees(worktrees, write, { allowBrowsing = false } = {}) {
    writing = true;
    browsingDuringWrite = allowBrowsing;
    try {
      return await runWorktrees(worktrees, write);
    } finally {
      browsingDuringWrite = false;
      writing = false;
    }
  }

  ipcMain.handle('worktree:fetch', async (event, manual) => {
    if (!isAppWindow(event)) return { error: 'No se pudo iniciar el fetch desde esta ventana.' };
    if (writing || discarding) return { skipped: true };
    if (manual === true) {
      if (fetching) return { skipped: true };
      if (!activeWorktrees.size) return { error: 'No hay árboles de trabajo para actualizar.' };
      return writeWorktrees([...activeWorktrees.values()], (worktree) => fetchAndPullWorktree(worktree, {
        confirmStash: ({ repo, files }) => showAppDialog({
          title: 'Cambios locales impiden el pull',
          message: 'El pull reemplazaría estos archivos. ¿Quieres guardar los cambios y continuar?',
          detail: `${repo.name ? `${repo.name}\n` : ''}${repo.path}\n\n${files.join('\n')}\n\nSe guardarán temporalmente los cambios preparados, pendientes y sin seguimiento.`,
          action: 'Guardar cambios y continuar',
          cancelAction: 'Cerrar',
          confirm: true,
        }),
        onConflicts: offerConflictResolution,
      }), { allowBrowsing: true });
    }
    if (fetching) return fetching.selection === activeSelection ? fetching.result : { skipped: true };
    const worktrees = [...activeWorktrees.values()].filter(({ push }) => push);
    if (!worktrees.length) return { error: 'No hay árboles de trabajo para consultar.' };

    const fetch = {
      selection: activeSelection,
      result: (async () => {
        const results = [];
        for (const worktree of worktrees) {
          const { branch, push, error } = await fetchBranch(worktree);
          results.push({ path: worktree.path, branch: branch ?? worktree.branch, behind: push?.behind ?? 0, error });
        }
        return { results };
      })(),
    };
    fetching = fetch;
    try {
      return await fetch.result;
    } finally {
      fetching = undefined;
    }
  });

  ipcMain.handle('worktree:commit', async (event, selections, message) => {
    if (!isAppWindow(event)) return { error: 'No se pudo iniciar el commit desde esta ventana.' };
    if (writing || discarding) return { error: 'Espera a que termine la operación en curso.' };
    if (!Array.isArray(selections) || !selections.length ||
        typeof message !== 'string' || !message.trim() || message.length > 500 || message.includes('\0')) {
      return { error: 'Selecciona archivos y escribe un mensaje para el commit.' };
    }

    const partials = selections.filter((selection) => selection?.lines !== undefined);
    for (const selection of partials) {
      if (
          !Array.isArray(selection.lines) || !selection.lines.length ||
          selection.lines.some((line) => typeof line !== 'string' || !/^[+-]\d+$/.test(line)) ||
          typeof selection.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(selection.fingerprint)) {
        return { error: 'La selección de líneas no es válida. Vuelve a intentarlo.' };
      }
    }

    const worktrees = new Map();
    for (const selection of selections) {
      const worktree = activeWorktrees.get(selection?.path);
      if (!worktree || typeof selection.id !== 'string' || !worktree.files.some(({ id }) => id === selection.id)) {
        return { error: 'La selección cambió. Actualiza la lista y vuelve a intentarlo.' };
      }
      if (!worktrees.has(worktree)) worktrees.set(worktree, new Set());
      worktrees.get(worktree).add(selection.id);
    }

    const confirmedConflictIds = new Map();
    const conflictDetails = [];
    for (const [worktree, selectedIds] of worktrees) {
      const conflicts = worktree.files.filter(({ conflict }) => conflict);
      if (conflicts.length && partials.some(({ path }) => path === worktree.path)) {
        return { error: 'Resuelve los conflictos antes de hacer un commit por líneas.' };
      }
      if (conflicts.some(({ id }) => !selectedIds.has(id))) {
        return { error: 'Incluye todos los archivos en conflicto en la selección, o resuélvelos antes de crear el commit.' };
      }
      if (conflicts.length) {
        confirmedConflictIds.set(worktree, conflicts.map(({ id }) => id));
        conflictDetails.push(`${worktree.path}\n${conflicts.map(({ path }) => path).join('\n')}`);
      }
    }

    if (conflictDetails.length) {
      const session = latestOpen;
      const confirmed = await showAppDialog({
        title: 'Confirmar archivos resueltos',
        message: 'Se preparará el contenido actual de estos archivos y se incluirá en el commit.',
        detail: `${conflictDetails.join('\n\n')}\n\nAsegúrate de haber resuelto los cambios en VS Code y quitado los marcadores de conflicto.`,
        action: 'Preparar y crear commit',
        cancelAction: 'Cancelar',
        confirm: true,
      });
      if (!confirmed) return { cancelled: true, message: 'Commit cancelado. No se preparó ni confirmó ningún archivo.' };
      if (session !== latestOpen || writing || discarding) {
        return { error: 'Cambió el repositorio o comenzó otra operación. Revisa la selección y vuelve a intentarlo.' };
      }
    }

    return writeWorktrees(worktrees.keys(), (worktree) => {
      const lineSelections = partials.filter(({ path }) => path === worktree.path);
      const ids = [...worktrees.get(worktree)];
      if (lineSelections.length) {
        return commitLines(worktree, lineSelections, message.trim(),
          ids.filter((id) => !lineSelections.some((selection) => selection.id === id)));
      }
      return commitFiles(
      worktree,
      ids,
      message.trim(),
      confirmedConflictIds.get(worktree) ?? [],
      );
    }, { allowBrowsing: true });
  });

  ipcMain.handle('worktree:push', async (event, selections) => {
    if (!isAppWindow(event)) return { error: 'No se pudo iniciar el push desde esta ventana.' };
    if (writing || discarding) return { error: 'Espera a que termine la operación en curso.' };
    if (!Array.isArray(selections) || !selections.length || selections.length > activeWorktrees.size) {
      return { error: 'Selecciona las ramas que quieres pushear.' };
    }
    const worktrees = new Set();
    for (const selection of selections) {
      const worktree = activeWorktrees.get(selection?.path);
      if (!worktree?.push || worktree.branch !== selection.branch || worktree.head !== selection.head ||
          worktree.push.key !== selection.key || (!worktree.push.publish && !worktree.push.ahead)) {
        return { error: 'La rama o su destino cambió. Revisa la selección y vuelve a intentarlo.' };
      }
      worktrees.add(worktree);
    }
    const keys = selections.map(({ path, branch }) => JSON.stringify([path, branch]));
    if (keys.some((key) => pushing.has(key))) return { error: 'Ya hay un push en curso para esa rama.' };
    for (const key of keys) pushing.add(key);
    try {
      await fetching?.result;
      return await runWorktrees(worktrees, pushBranch);
    } finally {
      for (const key of keys) pushing.delete(key);
    }
  });

  ipcMain.handle('worktree:revert-pending', (event, selection) => {
    if (!isAppWindow(event)) return { error: 'No se pudo revertir el commit desde esta ventana.' };
    if (writing || discarding) return { error: 'Espera a que termine la operación en curso.' };
    if (!selection || typeof selection.path !== 'string' || typeof selection.branch !== 'string' ||
        typeof selection.head !== 'string' || typeof selection.key !== 'string' ||
        typeof selection.commitHash !== 'string') {
      return { error: 'El commit seleccionado ya no está disponible.' };
    }

    const worktree = activeWorktrees.get(selection.path);
    if (!worktree || worktree.branch !== selection.branch || worktree.head !== selection.head ||
        worktree.push?.key !== selection.key || worktree.push?.pendingCommit?.hash !== selection.commitHash) {
      return { error: 'La rama o el commit cambió. Actualiza la lista y vuelve a intentarlo.' };
    }

    const pendingFetch = fetching?.result;
    return writeWorktrees([worktree], async (active) => {
      await pendingFetch;
      return revertPendingCommit(active, selection);
    });
  });

  function showFileError(message) {
    return showAppDialog({ title: 'No se pudo completar la acción', message, action: 'Aceptar' });
  }

  async function confirmHistoryRevert(worktree, commitHash, session) {
    if (writing || discarding || session !== latestOpen ||
        activeWorktrees.get(worktree.path)?.head !== commitHash) return;
    discarding = true;
    let result;
    try {
      const confirmed = await showAppDialog({
        title: 'Revertir commit',
        message: '¿Revertir el último commit de esta rama?',
        detail: `${worktree.branch} · ${commitHash.slice(0, 12)}\n${worktree.path}\n\nLa rama local retrocederá y los cambios del commit volverán a la lista de cambios pendientes. Si ya publicaste el commit, el remoto lo conservará y la rama local puede quedar atrasada.`,
        action: 'Revertir commit',
        confirm: true,
      });
      if (!confirmed || session !== latestOpen) return;
      await fetching?.result;
      if (session !== latestOpen) return;
      result = await revertHistoryCommit(worktree, {
        branch: worktree.branch,
        head: worktree.head,
        commitHash,
      });
    } catch {
      result = { error: 'No se pudo confirmar la reversión. Revisa el estado de Git.' };
    } finally {
      discarding = false;
    }
    if (session !== latestOpen || window.isDestroyed()) return;
    if (result.error) {
      window.webContents.send('worktree:changed');
      await showFileError(result.error);
    } else {
      window.webContents.send('history:reverted');
    }
  }

  const loadAvatar = createAvatarLoader((url, options) => net.fetch(url, options), join(userData, 'history-avatars.json'));

  async function copyHistorySha(path, hash, session) {
    const worktree = activeWorktrees.get(path);
    const commit = worktree && await readHistoryCommitInfo(worktree, hash);
    if (!commit || commit.error || session !== latestOpen || window.isDestroyed()) {
      return { error: 'No se pudo copiar el SHA del commit seleccionado.' };
    }
    clipboard.writeText(commit.hash);
    return {};
  }

  ipcMain.handle('history:copy-sha', (event, path, hash) => {
    if (!isAppWindow(event)) return { error: 'No se pudo copiar el SHA.' };
    return copyHistorySha(path, hash, latestOpen);
  });

  ipcMain.handle('history:avatar', async (event, path, hash) => {
    const worktree = isAppWindow(event) && activeWorktrees.get(path);
    if (!worktree) return null;
    const session = latestOpen;
    const commit = await readHistoryCommitInfo(worktree, hash);
    if (session !== latestOpen || !commit.url) return null;
    return loadAvatar(commit.url, () => readGithubHttpsCredential(worktree, commit.url));
  });

  ipcMain.handle('history:commit-menu', async (event, path, hash) => {
    const worktree = isAppWindow(event) && activeWorktrees.get(path);
    if (!worktree) return;
    const session = latestOpen;
    const commit = await readHistoryCommitInfo(worktree, hash);
    if (session !== latestOpen || window.isDestroyed()) return;
    if (commit.error) return showFileError(commit.error);
    const withCurrentView = (action) => async () => {
      if (session !== latestOpen || window.isDestroyed()) return;
      try {
        await action();
      } catch {
        if (session === latestOpen) await showFileError('No se pudo completar la acción del commit.');
      }
    };
    Menu.buildFromTemplate([
      {
        label: 'Revertir commit',
        enabled: Boolean(worktree.branch && worktree.head === hash && !writing && !discarding),
        click: () => { void confirmHistoryRevert(worktree, hash, session); },
      },
      { type: 'separator' },
      { label: 'Copiar mensaje commit', click: withCurrentView(() => clipboard.writeText(commit.message)) },
      { label: 'Copiar SHA', click: withCurrentView(async () => {
        const result = await copyHistorySha(path, hash, session);
        if (result.error && session === latestOpen) await showFileError(result.error);
      }) },
      {
        label: 'Ver en GitHub',
        enabled: Boolean(commit.url),
        click: withCurrentView(() => commit.url && shell.openExternal(commit.url)),
      },
    ]).popup({ window });
  });

  async function openContainingFolder(path, isRepository = false) {
    const directory = await desktopPath(isRepository ? path : posix.dirname(path));
    if (!(await stat(directory)).isDirectory()) throw new Error('La ruta no es una carpeta.');
    const error = await shell.openPath(directory);
    if (error) throw new Error(error);
  }

  async function confirmDiscard(session, selections) {
    if (discarding || writing || session !== latestOpen) return;
    const targets = selections.map(({ path, fileId }) => {
      const worktree = activeWorktrees.get(path);
      const file = worktree?.files.find(({ id }) => id === fileId);
      return worktree && canDiscard(worktree, file) ? { worktree, file, path, fileId } : null;
    });
    if (!targets.length || targets.some((target) => !target)) return;

    discarding = true;
    let errors = [];
    try {
      const [first] = targets;
      const multiple = targets.length > 1;
      const removesFile = first.file.untracked || first.file.indexStatus === 'A';
      const detail = multiple
        ? `${targets.slice(0, 8).map(({ file, worktree }) => worktree.name ? `${file.path} (${worktree.name})` : file.path).join('\n')}${targets.length > 8 ? `\n… y ${targets.length - 8} más` : ''}\n\nLos cambios preparados y pendientes se perderán. Los archivos sin seguimiento se eliminarán.`
        : `${first.file.path}\n\n${removesFile
          ? 'Se eliminará del disco y Git no tiene una versión para restaurarlo.'
          : first.file.conflict
            ? 'Se quitará el conflicto y se perderán los cambios de este archivo que no estén en HEAD. El stash de respaldo, si existe, se conservará.'
            : 'Se restaurará la versión del último commit. Se perderán sus cambios preparados y pendientes.'}`;
      const confirmed = await showAppDialog({
        title: 'Descartar cambios',
        message: multiple
          ? `¿Descartar los cambios de los ${targets.length} archivos seleccionados?`
          : removesFile
            ? '¿Eliminar este archivo nuevo?'
            : first.file.conflict
              ? '¿Descartar el conflicto y restaurar la versión actual de HEAD?'
              : '¿Descartar los cambios de este archivo?',
        detail,
        action: multiple ? 'Descartar todos' : removesFile ? 'Eliminar archivo' : 'Descartar cambios',
        confirm: true,
      });
      if (!confirmed || session !== latestOpen) return;

      const currentWorktrees = new Map();
      for (const { path } of targets) {
        if (currentWorktrees.has(path)) continue;
        const active = activeWorktrees.get(path);
        const current = await openWorktree(path);
        if (session !== latestOpen) return;
        if (current.error) {
          errors.push(`${path}: ${current.error}`);
          continue;
        }
        if (!active || current.branch !== active.branch || current.head !== active.head || current.gitExe !== active.gitExe) {
          errors.push(`${path}: La rama, el último commit o Git cambió. Vuelve a intentarlo.`);
          continue;
        }
        currentWorktrees.set(path, current);
      }
      if (errors.length) return await showFileError(errors.join('\n'));

      for (const { path, fileId, file } of targets) {
        const current = currentWorktrees.get(path);
        const refreshedFile = current?.files.find(({ id }) => id === fileId);
        if (!refreshedFile || !canDiscard(current, refreshedFile)) {
          errors.push(`${file.path}: El cambio ya no está disponible para descartar.`);
          continue;
        }
        try {
          const result = await discardChanges(current, refreshedFile);
          if (result.error) errors.push(`${file.path}: ${result.error}`);
        } catch {
          errors.push(`${file.path}: No se pudo descartar este archivo.`);
        }
      }
    } catch {
      errors.push('No se pudieron descartar todos los archivos seleccionados.');
    } finally {
      discarding = false;
    }

    if (session !== latestOpen || window.isDestroyed()) return;
    window.webContents.send('worktree:changed');
    if (errors.length) await showFileError(errors.join('\n'));
  }

  function fileMenuTarget(path, fileId) {
    if (typeof path !== 'string' || (fileId !== null && typeof fileId !== 'string')) return;
    const worktree = activeWorktrees.get(path) ??
      (fileId === null && savedWorktrees.some(saved => saved.path === path) ? { path, files: [] } : undefined);
    if (!worktree) return;
    const file = worktree.files.find(({ id }) => id === fileId);
    if (!file && fileId !== null) return;
    const session = latestOpen;
    const exists = !file || (file.worktreeStatus !== 'D' && (file.indexStatus !== 'D' || file.untracked));
    return { worktree, file, session, actions: fileActions(worktree, file, session, exists) };
  }

  function fileActions(worktree, file, session, fileExists, folderExists = true) {
    const absolute = file ? absoluteFilePath(worktree.path, file.path) : worktree.path;
    const supported = !file?.unsupportedPath;
    const subject = file ? 'del archivo' : 'del repositorio';

    function fileAction(id, label, action, error, enabled = supported) {
      return {
        id,
        label,
        enabled,
        click: async () => {
          if (session !== latestOpen) return;
          try {
            await action();
          } catch {
            if (session === latestOpen) await showFileError(error);
          }
        },
      };
    }

    return [
      fileAction('copy-absolute', `Copiar ruta ${subject}`, () => clipboard.writeText(absolute), 'No se pudo copiar la ruta al portapapeles.'),
      fileAction('copy-relative', `Copiar ruta relativa ${subject}`, () => clipboard.writeText(file?.path ?? '.'), 'No se pudo copiar la ruta al portapapeles.'),
      fileAction('open-code', 'Abrir en Visual Studio Code', () => openInCode(absolute),
        process.platform === 'win32'
          ? 'No se pudo abrir el archivo en Visual Studio Code. Comprueba que el archivo exista y que Visual Studio Code esté instalado en Windows.'
          : 'No se pudo abrir el archivo en Visual Studio Code. Comprueba que exista y que el comando code esté disponible en el PATH.',
        supported && fileExists),
      fileAction('show-explorer', file ? 'Abrir carpeta del archivo' : 'Abrir carpeta del repositorio', () => openContainingFolder(absolute, !file), 'No se pudo abrir la carpeta del archivo.',
        supported && folderExists),
    ];
  }

  ipcMain.handle('worktree:file-action', (event, path, fileId, actionId) => {
    if (!isAppWindow(event)) return;
    const target = fileMenuTarget(path, fileId);
    const action = target?.actions.find(({ id }) => id === actionId);
    if (action?.enabled) return action.click();
  });

  function showFileContextMenu(actions, discard, showDiscard = true) {
    const template = [];
    if (showDiscard) {
      template.push({
        label: 'Descartar cambios',
        enabled: Boolean(discard),
        click: discard ?? (() => {}),
      }, { type: 'separator' });
    }
    template.push(...actions.slice(0, 2), { type: 'separator' }, ...actions.slice(2));
    Menu.buildFromTemplate(template).popup({ window });
  }

  ipcMain.handle('worktree:file-menu', async (event, path, fileId, commitHash, selectedFiles) => {
    if (!isAppWindow(event) || typeof path !== 'string' || (fileId !== null && typeof fileId !== 'string')) return;
    if (commitHash === undefined) {
      const target = fileMenuTarget(path, fileId);
      if (!target) return;
      const { worktree, file, session, actions } = target;
      if (fileId === null) {
        showFileContextMenu(actions, undefined, false);
        return;
      }
      const clickedFileIsSelected = Array.isArray(selectedFiles) && selectedFiles.some((selection) =>
        selection?.path === path && selection?.fileId === fileId);
      const discardTargets = clickedFileIsSelected
        ? selectedFiles.map((selection) => {
          if (!selection || typeof selection.path !== 'string' || typeof selection.fileId !== 'string') return null;
          const selectedWorktree = activeWorktrees.get(selection.path);
          const selectedFile = selectedWorktree?.files.find(({ id }) => id === selection.fileId);
          return selectedWorktree && canDiscard(selectedWorktree, selectedFile)
            ? { path: selection.path, fileId: selection.fileId }
            : null;
        })
        : canDiscard(worktree, file) ? [{ path, fileId }] : [];
      const discard = !discarding && !writing && discardTargets.length > 0 && discardTargets.every(Boolean)
        ? () => { void confirmDiscard(session, discardTargets); }
        : undefined;
      showFileContextMenu(actions, discard, true);
      return;
    }

    const worktree = activeWorktrees.get(path);
    if (!worktree) return;
    const session = latestOpen;
    const { files } = await readCommitHistory(worktree, commitHash);
    const file = files?.find((entry) => entry.path === fileId && !entry.unsupportedPath);
    if (!file || session !== latestOpen || window.isDestroyed()) return;

    const absolute = absoluteFilePath(worktree.path, file.path);
    const fileInfo = (location) => desktopPath(location).then(stat).catch(() => null);
    const [currentFile, currentFolder] = await Promise.all([
      fileInfo(absolute),
      fileInfo(posix.dirname(absolute)),
    ]);
    if (session !== latestOpen || window.isDestroyed()) return;
    showFileContextMenu(fileActions(worktree, file, session, currentFile?.isFile() === true, currentFolder?.isDirectory() === true), undefined, false);
  });

  return window.loadURL(page);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});

app.on('window-all-closed', () => app.quit());
