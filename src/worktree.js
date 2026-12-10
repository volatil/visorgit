const { execFile } = require('node:child_process');
const { createHash } = require('node:crypto');
const { join, posix } = require('node:path');
const { promisify } = require('node:util');
const { parseStatus } = require('./git-status');
const { parseDiff } = require('./git-diff');

const run = promisify(execFile);
const distribution = 'Ubuntu';
const windows = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
const wslLaunchers = ['System32', 'Sysnative'].map((directory) => join(windows, directory, 'wsl.exe'));
if (process.env.LOCALAPPDATA) {
  wslLaunchers.push(join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'wsl.exe'));
}

function normalizeWorktreePath(value) {
  if (typeof value !== 'string' || value.includes('\0')) return undefined;

  let path = value.trim().replace(/\\/g, '/');
  const unc = /^\/{2,}(wsl\.localhost|wsl\$)\/([^/]+)(?:\/(.*))?$/i.exec(path);
  if (unc) {
    if (unc[2].toLowerCase() !== distribution.toLowerCase()) return undefined;
    path = `/${unc[3] ?? ''}`;
  } else if (path.startsWith('//')) {
    return undefined;
  }

  if (!path.startsWith('/')) return undefined;
  return path.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
}

function normalizeWindowsDrivePath(value) {
  if (typeof value !== 'string' || value.includes('\0')) return undefined;
  const match = /^([a-z]):[\\/](.*)$/i.exec(value.trim());
  if (!match) return undefined;
  const remainder = match[2].replace(/[\\/]+/g, '\\');
  return `${match[1].toUpperCase()}:\\${remainder}`;
}

async function runInWsl(args, acceptChanges = false) {
  const command = ['-d', distribution, '--exec', 'env', 'LC_ALL=C', ...args];
  const options = {
    encoding: 'buffer',
    windowsHide: true,
    timeout: 30_000,
    maxBuffer: 32 * 1024 * 1024,
  };

  let missingLauncher;
  for (const launcher of wslLaunchers) {
    try {
      const { stdout } = await run(launcher, command, options);
      return stdout;
    } catch (error) {
      if (acceptChanges && error.code === 1 && (error.stdout.length || !error.stderr.length)) return error.stdout;
      if (error.code !== 'ENOENT') throw error;
      missingLauncher = error;
    }
  }
  throw missingLauncher;
}

async function resolveWorktreePath(value) {
  const path = normalizeWorktreePath(value);
  if (path) return path;

  const windowsPath = normalizeWindowsDrivePath(value);
  if (!windowsPath) return undefined;
  const converted = await runInWsl(['wslpath', '-u', windowsPath]);
  return normalizeWorktreePath(converted.toString('utf8').trim());
}

function absoluteFilePath(worktreePath, relativePath) {
  return `${worktreePath.replace(/\/+$/, '')}/${relativePath}`;
}

async function openInCode(path) {
  const type = await runInWsl(['stat', '-L', '--format=%F', '--', path]);
  const option = type.toString('utf8').trim() === 'directory' ? '--folder-uri' : '--file-uri';
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  await runInWsl(['code', option, `vscode-remote://wsl+${distribution}${encoded}`]);
}

async function windowsPath(path) {
  const stdout = await runInWsl(['wslpath', '-w', path]);
  return stdout.toString('utf8').replace(/\n$/, '');
}

function git(path, args, acceptChanges = false, environment = []) {
  return runInWsl([
    ...environment, 'git', '--no-optional-locks', '--literal-pathspecs', '-c', 'core.fsmonitor=false', '-C', path, ...args,
  ], acceptChanges);
}

function diffViews(file) {
  const views = [];
  if (file.conflict) views.push('conflict');
  else {
    if (file.indexStatus) views.push('staged');
    if (file.worktreeStatus) views.push('unstaged');
  }
  if (file.untracked) views.push('untracked');
  return views;
}

async function readPushState(path, { branch, head }) {
  if (!branch || !head) return null;
  const localRef = `refs/heads/${branch}`;
  const info = await git(path, [
    'for-each-ref', '--format=%(upstream:remotename)%00%(upstream:remoteref)%00%(upstream)', localRef,
  ]);
  const [upstreamRemote, upstreamRef, trackingRef] = info.toString('utf8').trimEnd().split('\0');
  const remote = upstreamRemote || 'origin';
  const ref = upstreamRef || localRef;
  if (remote === '.' || !ref.startsWith('refs/heads/')) return null;

  let urls;
  try {
    urls = await git(path, ['remote', 'get-url', '--push', '--all', '--', remote]);
  } catch (error) {
    if (error.code === 2) return null;
    throw error;
  }

  const tracking = trackingRef || `refs/remotes/${remote}/${ref.slice('refs/heads/'.length)}`;
  const remoteHead = await git(path, ['rev-parse', '--verify', '--quiet', tracking], true);
  const publish = !remoteHead.length;
  const counts = publish ? null : await git(path, ['rev-list', '--left-right', '--count', `${head}...${remoteHead.toString().trim()}`]);
  const [ahead, behind] = counts ? counts.toString().trim().split(/\s+/).map(Number) : [null, 0];
  const key = createHash('sha256').update(JSON.stringify([remote, ref, tracking, Boolean(upstreamRemote), urls.toString()])).digest('hex');
  return { remote, ref, tracking, key, ahead, behind, publish, setUpstream: !upstreamRemote };
}

async function fetchBranch({ path, push }) {
  if (!push?.tracking.startsWith('refs/remotes/')) {
    return { error: 'No se pudo localizar la referencia remota de seguimiento de esta rama.' };
  }

  try {
    await git(path, [
      'fetch', '--no-tags', '--no-prune', '--no-recurse-submodules', '--no-auto-maintenance', '--no-write-fetch-head', '--refmap=',
      '--', push.remote, `+${push.ref}:${push.tracking}`,
    ], false, ['GIT_TERMINAL_PROMPT=0', 'GIT_ASKPASS=/bin/false', 'GCM_INTERACTIVE=Never', 'SSH_ASKPASS_REQUIRE=never']);
  } catch (error) {
    const missingRef = error.code === 128 && error.stderr?.toString().split(/\r?\n/)
      .includes(`fatal: couldn't find remote ref ${push.ref}`);
    if (!missingRef || !push.publish) {
      return { error: error.killed
        ? 'El remoto tardó demasiado en responder al fetch.'
        : 'No se pudo consultar la rama remota. Revisa la conexión, el acceso y el destino.' };
    }
  }
  return openWorktree(path);
}

async function openWorktree(path) {
  const windowsInput = normalizeWindowsDrivePath(path);
  const inputPath = typeof path === 'string' ? path.trim() : '';
  try {
    path = await resolveWorktreePath(path);
  } catch (error) {
    if (error.code === 'ENOENT') return { error: 'El visor no pudo iniciar wsl.exe.', normalizedPath: inputPath };
    if (error.killed) return { error: 'WSL tardó demasiado en responder.', normalizedPath: inputPath };
    if (windowsInput) return { error: 'No se pudo convertir la ruta de Windows a Ubuntu WSL.', normalizedPath: inputPath };
    return { error: 'No se pudo normalizar la ruta del árbol de trabajo.', normalizedPath: inputPath };
  }
  if (!path) {
    return { error: 'Ingresa una ruta POSIX de Ubuntu WSL, una ruta de red de Ubuntu o una ruta absoluta de Windows.' };
  }

  let location;
  try {
    location = await git(path, ['rev-parse', '--is-inside-work-tree', '--show-prefix']);
  } catch (error) {
    if (error.code === 'ENOENT') return { error: 'El visor no pudo iniciar wsl.exe.', normalizedPath: path };
    if (error.killed) return { error: 'WSL tardó demasiado en responder.', normalizedPath: path };
    return { error: 'No se pudo acceder a la ruta con Git en Ubuntu WSL.', normalizedPath: path };
  }

  if (location.toString('utf8') !== 'true\n\n') {
    return { error: 'Ingresa la ruta de la raíz del árbol de trabajo Git.', normalizedPath: path };
  }

  try {
    const stdout = await git(path, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all']);
    const status = parseStatus(stdout);
    for (const file of status.files) file.views = diffViews(file);
    const push = await readPushState(path, status).catch(() => null);
    return { path, ...status, push };
  } catch (error) {
    if (error.killed) return { error: 'Git tardó demasiado en leer los cambios.', normalizedPath: path };
    return { error: 'No se pudo leer el estado de Git en este árbol de trabajo.', normalizedPath: path };
  }
}

async function readDiff(path, file, view, fingerprintOnly) {
  if (!file?.views.includes(view)) return { error: 'El estado seleccionado ya no está disponible.' };
  if (file.unsupportedPath) return { error: 'La ruta del archivo no se puede representar en UTF-8.' };
  if (view === 'untracked' && file.path.endsWith('/')) {
    return { fingerprint: 'folder', message: 'Git muestra esta carpeta como una sola entrada sin seguimiento.' };
  }

  const args = ['diff', '--patch', '--no-color', '--no-ext-diff', '--no-textconv', '--unified=3', '--submodule=short'];
  const untracked = view === 'untracked';
  if (untracked) args.push('--no-index', '--', '/dev/null', `./${file.path}`);
  else {
    if (view === 'staged') args.push('--cached');
    if (view === 'conflict') args.push('--ours');
    const status = view === 'staged' ? file.indexStatus : file.worktreeStatus;
    if (status === 'R') args.push('--find-renames');
    if (status === 'C') args.push('--find-copies');
    args.push('--', file.path);
    if (file.originalPath && (status === 'R' || status === 'C')) args.push(file.originalPath);
  }

  try {
    const { hunks, binary, fingerprint } = parseDiff(await git(path, args, untracked), fingerprintOnly);
    if (fingerprintOnly) return { fingerprint };
    if (hunks.length) return { hunks, fingerprint };
    if (binary) return { fingerprint, message: 'Archivo binario. Git no ofrece un diff de texto.' };
    return { fingerprint, message: untracked ? 'El archivo nuevo está vacío.' : 'Git no devolvió cambios de texto para este estado.' };
  } catch (error) {
    if (error.killed) return { error: 'Git tardó demasiado en leer el diff.' };
    return { error: 'No se pudo leer el diff de este archivo.' };
  }
}

function canDiscard(worktree, file) {
  return Boolean(worktree.head && file && !file.unsupportedPath && !file.untracked &&
    !file.conflict && !file.submodule && !file.originalPath && file.indexStatus !== 'A' && file.worktreeStatus !== 'A' &&
    (file.indexStatus || file.worktreeStatus));
}

async function discardChanges(worktree, file) {
  if (!canDiscard(worktree, file)) return { error: 'Este archivo ya no se puede restaurar.' };
  const { path, head } = worktree;
  const name = file.path;

  try {
    const tree = await git(path, ['ls-tree', '-z', head, '--', name]);
    const [entry, terminator, ...extra] = tree.toString('utf8').split('\0');
    if (!/^(100(644|755)|120000) blob /.test(entry) || entry.slice(entry.indexOf('\t') + 1) !== name ||
        terminator !== '' || extra.length) {
      return { error: 'El último commit debe contener esta ruta como archivo.' };
    }

    const index = await git(path, ['ls-files', '--stage', '-z', '--', name]);
    const paths = index.toString('utf8').split('\0').filter(Boolean).map((line) => line.slice(line.indexOf('\t') + 1));
    if (paths.some((entryPath) => entryPath !== name)) {
      return { error: 'La ruta contiene otros archivos en el índice.' };
    }

    const parents = [];
    for (let parent = posix.dirname(name); parent !== '.'; parent = posix.dirname(parent)) {
      parents.push(`${path}/${parent}`);
    }
    try {
      await runInWsl(['sh', '-c', `
        if [ -d "$1" ] && [ ! -L "$1" ]; then exit 3; fi
        shift
        for parent do
          if [ -L "$parent" ] || { [ -e "$parent" ] && [ ! -d "$parent" ]; }; then exit 3; fi
        done
      `, 'verify-path', `${path}/${name}`, ...parents]);
    } catch (error) {
      if (error.code !== 3) throw error;
      return { error: 'Otra carpeta, archivo o enlace ocupa esta ruta. El visor no puede restaurarla.' };
    }

    await git(path, ['restore', `--source=${head}`, '--staged', '--worktree', '--no-recurse-submodules', '--', name]);
    return {};
  } catch (error) {
    if (error.killed) return { error: 'Git tardó demasiado al intentar restaurar el archivo.' };
    return { error: 'Git no pudo restaurar el archivo.' };
  }
}

function canCommitFile(file) {
  return Boolean(file && !file.conflict && !file.submodule && !file.unsupportedPath && !file.path.endsWith('/'));
}

async function commitFiles(worktree, fileIds, message) {
  const { path } = worktree;
  const current = await openWorktree(path);
  if (current.error) return { error: current.error };
  if (!current.branch || current.branch !== worktree.branch || current.head !== worktree.head) {
    return { error: 'La rama o el último commit cambió. Actualiza la lista y vuelve a intentarlo.' };
  }
  if (current.files.some(({ conflict }) => conflict)) return { error: 'Resuelve los conflictos antes de crear el commit.' };
  const selectedIds = new Set(fileIds);
  const selected = fileIds.map((id) => current.files.find((file) => file.id === id));
  if (!selected.every(canCommitFile)) return { error: 'Uno de los archivos seleccionados ya no se puede incluir.' };

  const paths = new Set(selected.map((file) => file.path));
  const renamedSources = new Set();
  for (const { originalPath, indexStatus, worktreeStatus } of selected) {
    if (originalPath && !paths.has(originalPath) && (indexStatus === 'R' || worktreeStatus === 'R')) {
      renamedSources.add(originalPath);
    }
  }
  const commitPaths = [...paths, ...renamedSources];
  if (current.files.some((file) => !selectedIds.has(file.id) &&
      commitPaths.some((path) => file.path === path || file.path.startsWith(`${path}/`)))) {
    return { error: 'La selección se cruza con otros cambios. Incluye también los archivos relacionados.' };
  }

  try {
    for (const source of renamedSources) {
      const absolute = absoluteFilePath(path, source);
      try {
        await runInWsl(['test', '!', '-e', absolute, '-a', '!', '-L', absolute]);
      } catch (error) {
        if (error.code !== 1) throw error;
        return { error: 'La ruta de origen de un renombre volvió a aparecer. Revisa qué archivos quieres incluir.' };
      }
    }

    const newPaths = selected.filter(({ untracked }) => untracked).map((file) => file.path);
    if (newPaths.length) await git(path, ['add', '--intent-to-add', '--', ...newPaths]);
    await git(path, ['commit', '--only', '-m', message, '--', ...commitPaths]);
    return { branch: current.branch };
  } catch (error) {
    return {
      error: error.killed
        ? 'Git tardó demasiado. Revisa el estado de la rama antes de volver a intentarlo.'
        : 'No se pudo crear el commit. Revisa el estado y la configuración de Git.',
    };
  }
}

async function pushBranch(worktree) {
  const { path } = worktree;
  const current = await openWorktree(path);
  if (current.error) return { error: current.error };
  function matchesTarget({ push, branch, head }) {
    return push && branch === worktree.branch && head === worktree.head && push.key === worktree.push?.key;
  }
  if (!matchesTarget(current)) {
    return { error: 'La rama, sus commits o el destino del push cambiaron. Revisa la selección y vuelve a intentarlo.' };
  }

  const refreshed = await fetchBranch(current);
  if (refreshed.error) return { error: `Push detenido. ${refreshed.error}` };
  if (!matchesTarget(refreshed)) {
    return { error: 'La rama o el destino cambió durante el fetch. Revisa la selección y vuelve a intentarlo.' };
  }
  const { push, branch } = refreshed;
  if (push.behind > 0) {
    const incoming = push.behind === 1 ? '1 commit remoto pendiente' : `${push.behind} commits remotos pendientes`;
    return { error: `Push detenido. Hay ${incoming}. Haz pull en ${branch} antes de pushear.` };
  }
  if (!push.publish && push.ahead === 0) return { error: 'Esta rama ya no tiene commits pendientes.' };

  try {
    await git(path, [
      'push', '--no-follow-tags', '--recurse-submodules=no', ...(push.setUpstream ? ['--set-upstream'] : []),
      '--', push.remote, `refs/heads/${branch}:${push.ref}`,
    ]);
    return { branch };
  } catch (error) {
    return {
      error: error.killed
        ? 'Git tardó demasiado. Revisa el estado de la rama antes de volver a intentarlo.'
        : 'No se pudo hacer push. Los commits siguen en la rama local. Revisa el estado y el acceso al remoto.',
    };
  }
}

module.exports = {
  openWorktree,
  readDiff,
  canDiscard,
  discardChanges,
  canCommitFile,
  commitFiles,
  fetchBranch,
  pushBranch,
  absoluteFilePath,
  openInCode,
  windowsPath,
  normalizeWorktreePath,
  normalizeWindowsDrivePath,
};
