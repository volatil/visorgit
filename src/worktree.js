const { execFile, spawn } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const { lstat, mkdir, mkdtemp, open, realpath, rm, rmdir, stat, unlink, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { dirname, join, posix, win32 } = require('node:path');
const { promisify } = require('node:util');
const { parseStatus } = require('./git-status');
const { parseDiff, selectDiffLines } = require('./git-diff');
const { normalizeBranchName } = require('./branch-name');

const run = promisify(execFile);
const isWindows = process.platform === 'win32';
const distribution = 'Ubuntu';
const windows = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
const wslLaunchers = isWindows ? ['System32', 'Sysnative'].map((directory) => join(windows, directory, 'wsl.exe')) : [];
if (isWindows && process.env.LOCALAPPDATA) {
  wslLaunchers.push(join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'wsl.exe'));
}
const nativeGitLaunchers = isWindows ? [...new Set([
  ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean).map((directory) => win32.join(directory, 'Git', 'cmd')),
  ...(process.env.PATH ?? '').split(';').map((directory) => directory.replace(/^"|"$/g, '')),
].filter((directory) => /^[a-z]:[\\/]/i.test(directory)).map((directory) => win32.join(directory, 'git.exe')))] : [];
const gitOptions = { encoding: 'buffer', windowsHide: true, timeout: 30_000, maxBuffer: 32 * 1024 * 1024 };
const imageTypes = new Map([
  ['.avif', 'image/avif'], ['.bmp', 'image/bmp'], ['.gif', 'image/gif'],
  ['.ico', 'image/x-icon'], ['.jpeg', 'image/jpeg'], ['.jpg', 'image/jpeg'],
  ['.png', 'image/png'], ['.svg', 'image/svg+xml'], ['.webp', 'image/webp'],
]);

function normalizeWorktreePath(value) {
  if (typeof value !== 'string' || value.includes('\0')) return undefined;
  if (!isWindows) return posix.isAbsolute(value) ? value.replace(/\/+$/, '') || '/' : undefined;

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

async function runInWsl(args, acceptChanges = false, options = gitOptions) {
  const command = ['-d', distribution, '--exec', 'env', 'LC_ALL=C', ...args];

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

function mountedWindowsPath(path) {
  const drive = /^\/mnt\/([a-z])(?:\/(.*))?$/i.exec(path ?? '');
  return drive && normalizeWindowsDrivePath(`${drive[1]}:/${drive[2] ?? ''}`);
}

function absoluteFilePath(worktreePath, relativePath) {
  return `${worktreePath.replace(/\/+$/, '')}/${relativePath}`;
}

const mergeDirectories = new Set();
process.once('exit', () => {
  for (const dir of mergeDirectories) {
    try { require('node:fs').rmSync(dir, { recursive: true, force: true }); } catch {}
  }
});

async function prepareCodeMerge(repo, file, result) {
  const info = await lstat(result).catch(() => null);
  if (!info?.isFile()) return;
  const entries = await git(repo, ['ls-files', '-u', '-z', '--', file]);
  const stages = new Map();
  for (const entry of entries.toString().split('\0')) {
    const match = /^100(?:644|755) ([a-f0-9]+) ([123])\t/.exec(entry);
    if (match && entry.slice(match[0].length) === file) stages.set(match[2], match[1]);
  }
  if (stages.size !== 3) return;
  const versions = await Promise.all(['2', '3', '1'].map(stage =>
    git(repo, ['cat-file', 'blob', stages.get(stage)])));
  if (versions.some(data => data.includes(0))) return;
  const dir = await mkdtemp(join(tmpdir(), 'visorgit-merge-'));
  try {
    const inputs = ['actual', 'entrante', 'base'].map(label =>
      join(dir, label + '-' + posix.basename(file)));
    for (const [index, input] of inputs.entries()) {
      await writeFile(input, versions[index], { mode: 0o600 });
    }
    mergeDirectories.add(dir);
    return { dir, args: ['--reuse-window', '--merge', ...inputs, result] };
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}

async function openInCode(path, conflictingFiles = [], repo) {
  const target = await desktopPath(path);
  const info = await stat(target);
  const files = [];
  const merges = [];
  if (info.isDirectory()) {
    for (const file of conflictingFiles) {
      const result = join(target, file);
      const merge = repo && await prepareCodeMerge(repo, file, result).catch(() => null);
      if (merge) merges.push(merge);
      else files.push(result);
    }
  }
  try {
    await launchCode(files.length || merges.length || isWindows ? ['--reuse-window', target, ...files] : [target]);
    for (const merge of merges) await launchCode(merge.args);
  } finally {
    // VS Code reads the inputs asynchronously after the launcher exits.
    for (const { dir } of merges) {
      setTimeout(() => {
        rm(dir, { recursive: true, force: true }).then(() => mergeDirectories.delete(dir)).catch(() => {});
      }, 3600000).unref();
    }
  }
}

async function launchCode(args) {
  if (!isWindows) {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const options = { ...gitOptions, env };
    try {
      await run('code', args, options);
    } catch (error) {
      const snapCli = '/snap/code/current/usr/share/code/bin/code';
      if (error.code !== 'ENOENT' && !error.stderr?.includes('snap-confine')) throw error;
      if (!await stat(snapCli).catch(() => null)) throw error;
      await run(snapCli, args, options);
    }
    return;
  }

  const executable = await findWindowsCode();
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  await new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      detached: true,
      stdio: 'ignore',
      env,
    });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

async function findWindowsCode() {
  const directories = [
    ...(process.env.PATH ?? '').split(';').map((directory) => directory.replace(/^"|"$/g, '')),
    ...[process.env.LOCALAPPDATA && win32.join(process.env.LOCALAPPDATA, 'Programs'),
      process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
      .filter(Boolean).map((directory) => win32.join(directory, 'Microsoft VS Code')),
  ];
  for (const directory of new Set(directories)) {
    if (!/^[a-z]:[\\/]/i.test(directory)) continue;
    const root = win32.basename(win32.normalize(directory)).toLowerCase() === 'bin'
      ? win32.dirname(directory) : directory;
    const executable = win32.join(root, 'Code.exe');
    const info = await stat(executable).catch(() => null);
    if (info?.isFile()) return executable;
  }
  throw new Error('No se encontró Code.exe en Windows.');
}

async function desktopPath(path) {
  if (!isWindows) return path;
  const native = mountedWindowsPath(path);
  if (native) return native;
  const stdout = await runInWsl(['wslpath', '-w', path]);
  return stdout.toString('utf8').replace(/\n$/, '');
}

async function trashWslWorktree(path) {
  if (!isWindows || normalizeWorktreePath(path) !== path || path === '/' || mountedWindowsPath(path)) {
    throw new Error('Ruta de Ubuntu WSL no válida para la papelera.');
  }
  await runInWsl(['gio', 'trash', '--', path]);
}

async function git(repo, args, acceptChanges = false, environment = [], literalPathspecs = true) {
  const command = [
    '--no-optional-locks', ...(literalPathspecs ? ['--literal-pathspecs'] : []),
    '-c', 'core.fsmonitor=false', '-C', repo.nativePath ?? repo.path, ...args,
  ];
  if (!repo.nativePath) return runInWsl([...environment, 'git', ...command], acceptChanges);

  const env = { ...process.env, LC_ALL: 'C' };
  for (const assignment of environment) {
    const separator = assignment.indexOf('=');
    env[assignment.slice(0, separator)] = assignment.slice(separator + 1);
  }
  try {
    return (await run(repo.gitExe, command, { ...gitOptions, env })).stdout;
  } catch (error) {
    if (acceptChanges && error.code === 1 && (error.stdout.length || !error.stderr.length)) return error.stdout;
    throw error;
  }
}

function githubCredentialPaths(commitUrl) {
  const commit = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)(?:\/commit\/(?:[a-f0-9]{40}|[a-f0-9]{64}))?$/i.exec(commitUrl ?? '');
  if (!commit) return [];
  const path = `${commit[1]}/${commit[2]}`;
  return [path, `${path}.git`];
}

function runWithInput(command, args, input, env) {
  return new Promise((resolve) => {
    let child;
    let settled = false;
    let overflow = false;
    let timer;
    const chunks = [];
    let size = 0;
    const clearChunks = () => {
      for (const chunk of chunks) chunk.fill(0);
      chunks.length = 0;
      size = 0;
    };
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearChunks();
      resolve(result);
    };

    try {
      child = spawn(command, args, { env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    } catch {
      finish(null);
      return;
    }

    timer = setTimeout(() => {
      child.kill();
      finish(null);
    }, 5000);
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      if (size > 8192) {
        overflow = true;
        child.kill();
      } else chunks.push(chunk);
    });
    child.stdin.on('error', () => {});
    child.once('error', (error) => finish({ error }));
    child.once('close', (code) => {
      const output = code === 0 && !overflow ? Buffer.concat(chunks, size) : null;
      finish(output ? { output } : null);
    });
    child.stdin.end(input);
  });
}

function credentialToken(output) {
  if (!Buffer.isBuffer(output)) return undefined;
  const password = output.toString('utf8').split(/\r?\n/)
    .find((line) => line.startsWith('password='))?.slice('password='.length);
  output.fill(0);
  return password && password.length <= 8192 && !/[\0\r\n]/.test(password) ? password : undefined;
}

async function readGitCredential(repo, path, username) {
  const gitArgs = [
    '--no-optional-locks', '--literal-pathspecs', '-c', 'core.fsmonitor=false',
    ...(username ? ['-c', 'credential.helper=', '-c', 'credential.helper=manager'] : []),
    '-c', 'credential.interactive=false', '-C', repo.nativePath ?? repo.path, 'credential', 'fill',
  ];
  const input = `protocol=https\nhost=github.com\n${path ? 'path=' + path + '\n' : ''}${username ? 'username=' + username + '\n' : ''}\n`;
  const environment = { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never' };
  let result;

  if (isWindows && !repo.nativePath) {
    for (const launcher of wslLaunchers) {
      result = await runWithInput(launcher, [
        '-d', distribution, '--exec', 'env', 'LC_ALL=C', 'GIT_TERMINAL_PROMPT=0', 'GCM_INTERACTIVE=Never',
        'git', ...gitArgs,
      ], input, environment);
      if (result?.error?.code !== 'ENOENT') break;
    }
  } else {
    result = await runWithInput(repo.gitExe || 'git', gitArgs, input, environment);
  }

  return result?.output;
}

async function cloneGitEnvironment(folder) {
  if (!isWindows) {
    const path = normalizeWorktreePath(folder);
    return { path, nativePath: path, gitExe: 'git' };
  }
  const nativePath = normalizeWindowsDrivePath(folder) ?? mountedWindowsPath(normalizeWorktreePath(folder));
  if (!nativePath) return { path: normalizeWorktreePath(folder) };
  for (const gitExe of nativeGitLaunchers) {
    if (await stat(gitExe).then(info => info.isFile()).catch(() => false)) {
      return { path: nativePath, nativePath, gitExe };
    }
  }
  return { path: '/mnt/' + nativePath[0].toLowerCase() + '/' + nativePath.slice(3).replaceAll('\\', '/') };
}

async function discoverGithubCredentials() {
  const native = await cloneGitEnvironment(isWindows ? windows : '/');
  const environments = isWindows ? [native, { path: '/' }] : [native];
  const credentials = [];
  for (const repo of environments) {
    const execute = async (command, args) => {
      try {
        const output = repo.nativePath
          ? (await run(command, args, { ...gitOptions, timeout: 5000 })).stdout
          : await runInWsl([command, ...args], false, { ...gitOptions, timeout: 5000 });
        return output.toString('utf8').trim();
      } catch { return ''; }
    };
    const validLogin = login => typeof login === 'string' && /^[a-z\d](?:[a-z\d-]{0,38})$/i.test(login);
    const status = await execute('gh', ['auth', 'status', '--hostname', 'github.com', '--json', 'hosts']);
    let accounts = [];
    try { accounts = JSON.parse(status).hosts?.['github.com'] ?? []; } catch { /* CLI unavailable. */ }
    for (const { login } of accounts) {
      if (validLogin(login)) credentials.push({ login, read: () => execute('gh', ['auth', 'token', '--hostname', 'github.com', '--user', login]) });
    }
    const listed = await execute(repo.gitExe ?? 'git', ['credential-manager', 'github', 'list']);
    const logins = listed.split(/\r?\n/).map(line => line.trim()).filter(validLogin);
    for (const login of logins) {
      credentials.push({ login, read: async () => credentialToken(await readGitCredential(repo, undefined, login)) });
    }
  }
  return credentials;
}

async function cloneRepository(folder, source, name, token) {
  const repo = await cloneGitEnvironment(folder);
  if (!repo.path) return { error: 'Selecciona una carpeta absoluta válida.' };
  const path = isWindows && repo.nativePath ? win32.join(repo.nativePath, name) : posix.join(repo.path, name);
  try {
    if (repo.nativePath) await mkdir(path);
    else await runInWsl(['mkdir', '--', path]);
  } catch {
    return { error: 'La carpeta de destino ya existe o no se puede crear. Elige otra carpeta.' };
  }
  try {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
    const args = [];
    if (token) {
      env.VISORGIT_CLONE_AUTH = 'Authorization: Basic ' + Buffer.from('x-access-token:' + token).toString('base64');
      env.WSLENV = [env.WSLENV, 'VISORGIT_CLONE_AUTH'].filter(Boolean).join(':');
      args.push('--config-env=http.https://github.com/.extraHeader=VISORGIT_CLONE_AUTH',
        '-c', 'http.followRedirects=false', '-c', 'credential.helper=');
    }
    args.push('clone', '--', source, path);
    const options = { ...gitOptions, timeout: 30 * 60_000, env };
    if (repo.nativePath) await run(repo.gitExe, args, options);
    else await runInWsl(['env', 'GIT_TERMINAL_PROMPT=0', 'git', ...args], false, options);
    return { path };
  } catch {
    try {
      if (repo.nativePath) await rmdir(path);
      else await runInWsl(['rmdir', '--', path]);
    } catch { /* Preserve any files left in the destination. */ }
    return { error: 'Git no pudo clonar el repositorio. Comprueba la dirección, la conexión y el acceso de la cuenta.' };
  }
}

async function readGithubHttpsCredential(repo, commitUrl) {
  if (!repo?.path) return undefined;
  for (const path of githubCredentialPaths(commitUrl)) {
    const token = credentialToken(await readGitCredential(repo, path));
    if (token) return token;
  }
  return undefined;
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

async function readPushState(repo, { branch, head }) {
  if (!branch || !head) return null;
  const localRef = `refs/heads/${branch}`;
  const info = await git(repo, [
    'for-each-ref', '--format=%(upstream:remotename)%00%(upstream:remoteref)%00%(upstream)', localRef,
  ]);
  const [upstreamRemote, upstreamRef, trackingRef] = info.toString('utf8').trimEnd().split('\0');
  const remote = upstreamRemote || 'origin';
  const ref = upstreamRef || localRef;
  if (remote === '.' || !ref.startsWith('refs/heads/')) return null;

  let urls;
  try {
    urls = await git(repo, ['remote', 'get-url', '--push', '--all', '--', remote]);
  } catch (error) {
    if (error.code === 2) return null;
    throw error;
  }

  const tracking = trackingRef || `refs/remotes/${remote}/${ref.slice('refs/heads/'.length)}`;
  const remoteHead = await git(repo, ['rev-parse', '--verify', '--quiet', tracking], true);
  const publish = !remoteHead.length;
  const counts = publish ? null : await git(repo, ['rev-list', '--left-right', '--count', `${head}...${remoteHead.toString().trim()}`]);
  const [ahead, behind] = counts ? counts.toString().trim().split(/\s+/).map(Number) : [null, 0];
  let pendingCommit = null;
  if (publish || ahead > 0) {
    try {
      const publishedElsewhere = publish && (await git(repo, [
        'for-each-ref', '--count=1', '--format=%(refname)', `--contains=${head}`, 'refs/remotes/',
      ])).length > 0;
      const commit = publishedElsewhere ? Buffer.alloc(0) : await git(repo, ['cat-file', 'commit', head]);
      const separator = commit.indexOf(Buffer.from('\n\n'));
      if (separator >= 0) {
        const headers = commit.subarray(0, separator).toString('ascii').split('\n');
        const parent = headers.find((line) => line.startsWith('parent '))?.slice('parent '.length) ?? null;
        const message = commit.subarray(separator + 2).toString('utf8').replace(/\n$/, '');
        pendingCommit = { hash: head, parent, message };
      }
    } catch {
      pendingCommit = null;
    }
  }
  const key = createHash('sha256').update(JSON.stringify([remote, ref, tracking, Boolean(upstreamRemote), urls.toString()])).digest('hex');
  return { remote, ref, tracking, key, ahead, behind, publish, setUpstream: !upstreamRemote, pendingCommit };
}

const fetchEnvironment = ['GIT_TERMINAL_PROMPT=0', 'GIT_ASKPASS=/bin/false', 'GCM_INTERACTIVE=Never', 'SSH_ASKPASS_REQUIRE=never'];

async function fetchWorktree(repo) {
  try {
    if (!(await git(repo, ['remote'])).length) {
      return { error: 'El repositorio no tiene remotos configurados.' };
    }
    await git(repo, ['fetch', '--all', '--no-recurse-submodules'], false, fetchEnvironment);
  } catch (error) {
    return { error: error.killed
      ? 'El remoto tardó demasiado en responder al fetch.'
      : 'No se pudieron actualizar todos los remotos. Revisa la conexión y el acceso.' };
  }
  return readWorktree(repo);
}

function overwrittenFiles(stderr) {
  const files = [];
  let listing = false;
  for (const line of stderr.split(/\r?\n/)) {
    if (/^(?:error: )?(?:Your local changes to the following files|The following untracked working tree files) would be overwritten by merge:$/.test(line)) {
      listing = true;
      continue;
    }
    if (!listing) continue;
    if (!line || /^(?:Please commit|Please move|Aborting|error: )/.test(line)) {
      listing = false;
      continue;
    }
    files.push(line.replace(/^\t/, '').replace(/^ {4}/, ''));
  }
  return [...new Set(files)];
}

function pullError(error) {
  const stderr = error.stderr?.toString() ?? '';
  const files = overwrittenFiles(stderr);
  if (files.length) return { overwrittenFiles: files };

  const reason = error.killed
    ? 'Git tardó demasiado en completar el pull.'
    : stderr.includes('Not possible to fast-forward')
      ? 'La rama local y la remota divergieron. El pull requiere una integración manual.'
      : stderr.includes('would be overwritten')
        ? 'El pull se detuvo porque sobrescribiría archivos locales.'
        : 'No se pudo hacer pull desde origin. Revisa que la rama exista y que tengas acceso.';
  return { error: `Fetch completado. ${reason}` };
}

async function pullWorktree(repo) {
  const ref = repo.push?.remote === 'origin' ? repo.push.ref : `refs/heads/${repo.branch}`;
  try {
    await git(repo, [
      '-c', 'core.quotePath=false', 'pull', '--ff-only', '--no-rebase', '--no-autostash', '--no-recurse-submodules', '--', 'origin', ref,
    ], false, fetchEnvironment);
    return { branch: repo.branch };
  } catch (error) {
    return pullError(error);
  }
}

async function findStash(repo, hash) {
  const entries = (await git(repo, ['stash', 'list', '--format=%H%x00%gd%x00%gs'], false, [], false))
    .toString('utf8').split('\n').filter(Boolean).map((line) => {
      const [entryHash, ref, subject] = line.split('\0');
      return { hash: entryHash, ref, subject };
    });
  return entries.find((entry) => entry.hash === hash);
}

function branchFromStashSubject(subject) {
  const match = /^(?:On|WIP on) (.+?): (.+)$/.exec(subject ?? '');
  return match?.[2].startsWith('Visor Git Cambio-Rama ') ? match[1] : undefined;
}

async function listBranchChangeStashes(repo, branch, head) {
  if (!branch) return [];
  const output = await git(repo, ['stash', 'list', '--format=%H%x00%gd%x00%gs%x00%ct']);
  return output.toString('utf8').split('\n').filter(Boolean).flatMap((line) => {
    const [hash, ref, subject, timestamp] = line.split('\0');
    if (!hash || !ref || branchFromStashSubject(subject) !== branch) return [];
    return [{
      hash,
      ref,
      branch,
      head,
      createdAt: /^\d+$/.test(timestamp ?? '') ? Number(timestamp) : null,
    }];
  });
}

async function verifiedBranchChangeStash(repo, { hash, branch, head }) {
  if (!isCommitHash(hash) || typeof branch !== 'string' || !branch || !isCommitHash(head)) return null;
  let currentBranch;
  let currentHead;
  try {
    [currentBranch, currentHead] = await Promise.all([
      git(repo, ['symbolic-ref', '--quiet', '--short', 'HEAD'], true),
      git(repo, ['rev-parse', '--verify', 'HEAD']),
    ]);
  } catch {
    return null;
  }
  if (currentBranch.toString('utf8').trim() !== branch || currentHead.toString('utf8').trim() !== head) return null;
  const entry = await findStash(repo, hash);
  if (!entry || branchFromStashSubject(entry.subject) !== branch) return null;
  return { ...repo, branch, head };
}

function decodeGitPath(bytes) {
  const path = bytes.toString('utf8');
  return { path, unsupportedPath: !bytes.equals(Buffer.from(path)) };
}

function parseStashNameStatus(output) {
  const fields = output.toString('latin1').split('\0');
  if (fields.at(-1) === '') fields.pop();
  const files = [];
  for (let index = 0; index < fields.length;) {
    const status = fields[index++];
    if (status?.startsWith('R') || status?.startsWith('C')) {
      const original = Buffer.from(fields[index++] ?? '', 'latin1');
      const target = Buffer.from(fields[index++] ?? '', 'latin1');
      const decodedOriginal = decodeGitPath(original);
      const decodedTarget = decodeGitPath(target);
      files.push({
        ...decodedTarget,
        originalPath: decodedOriginal.path,
        unsupportedPath: decodedOriginal.unsupportedPath || decodedTarget.unsupportedPath,
        status,
      });
      continue;
    }
    const path = Buffer.from(fields[index++] ?? '', 'latin1');
    files.push({ ...decodeGitPath(path), status });
  }
  return files;
}

async function readBranchChangeStashFiles(repo, selection) {
  const current = await verifiedBranchChangeStash(repo, selection);
  if (!current) return { error: 'La rama cambió o el cambio guardado ya no está disponible. Actualiza la vista.' };
  try {
    const output = await git(current, ['rev-list', '--parents', '-n', '1', selection.hash]);
    const [commit, ...parents] = output.toString('utf8').trim().split(' ');
    if (commit !== selection.hash || !parents[0]) return { error: 'El cambio guardado ya no está disponible.' };
    const tracked = parseStashNameStatus(await git(current, [
      'diff', '--name-status', '-z', '--find-renames', `${selection.hash}^1`, selection.hash, '--',
    ]));
    const untracked = [];
    if (parents[2]) {
      const names = (await git(current, ['ls-tree', '-r', '-z', '--name-only', `${selection.hash}^3`]))
        .toString('latin1').split('\0');
      if (names.at(-1) === '') names.pop();
      for (const name of names) untracked.push({ ...decodeGitPath(Buffer.from(name, 'latin1')), status: 'A', untracked: true });
    }
    return { files: [...tracked, ...untracked] };
  } catch (error) {
    return { error: error.killed ? 'Git tardó demasiado en leer los archivos guardados.' : 'No se pudieron leer los archivos guardados.' };
  }
}

async function readBranchChangeStashDiff(repo, selection, path) {
  if (!isSafeRepoRelativePath(path)) return { error: 'La ruta del archivo no es válida.' };
  const result = await readBranchChangeStashFiles(repo, selection);
  if (result.error) return result;
  const file = result.files.find((entry) => entry.path === path);
  if (!file) return { error: 'El archivo ya no pertenece a este cambio guardado.' };
  if (file.unsupportedPath) return { error: 'La ruta del archivo no se puede representar en UTF-8.' };
  try {
    const args = ['--patch', '--no-color', '--no-ext-diff', '--no-textconv', '--unified=3'];
    let output;
    if (file.untracked) {
      output = await git(repo, [
        'diff-tree', '--root', '--no-commit-id', '-r', ...args, `${selection.hash}^3`, '--', path,
      ]);
    } else {
      const paths = [path];
      if (file.originalPath && file.originalPath !== path) paths.push(file.originalPath);
      output = await git(repo, [
        'diff', ...args, '--find-renames', `${selection.hash}^1`, selection.hash, '--', ...paths,
      ]);
    }
    const { hunks, binary } = parseDiff(output, false, path);
    if (hunks.length) return { hunks };
    return { message: binary ? 'Archivo binario. Git no ofrece un diff de texto.' : 'Este archivo no tiene cambios de texto en el stash.' };
  } catch (error) {
    return { error: error.killed ? 'Git tardó demasiado en leer el diff guardado.' : 'No se pudo leer el diff guardado.' };
  }
}

async function discardBranchChangeStash(repo, selection) {
  const current = await verifiedBranchChangeStash(repo, selection);
  if (!current) return { error: 'La rama cambió o el cambio guardado ya no está disponible. Actualiza la vista.' };
  try {
    const stash = await findStash(current, selection.hash);
    if (!stash || branchFromStashSubject(stash.subject) !== selection.branch) {
      return { error: 'El cambio guardado ya no está disponible.' };
    }
    const currentHash = (await git(current, ['rev-parse', '--verify', stash.ref])).toString('utf8').trim();
    if (currentHash !== selection.hash) return { error: 'La lista de stashes cambió. Actualiza la vista e inténtalo otra vez.' };
    await git(current, ['stash', 'drop', stash.ref]);
    const refreshed = await readWorktree(current);
    return refreshed.error ? { error: 'El stash se descartó, pero no se pudo actualizar el worktree.' } : { repo: refreshed };
  } catch (error) {
    return { error: error.killed ? 'Git tardó demasiado en descartar el stash.' : 'No se pudo descartar el cambio guardado.' };
  }
}

async function restoreBranchChangeStash(repo, selection) {
  const current = await verifiedBranchChangeStash(repo, selection);
  if (!current) return { error: 'La rama cambió o el cambio guardado ya no está disponible. Actualiza la vista.' };
  return restoreWorktreeStash(current, selection.hash);
}

function untrackedStashConflicts(stderr) {
  return stderr.split(/\r?\n/)
    .map((line) => /^(.*) already exists, no checkout$/.exec(line)?.[1])
    .filter(Boolean);
}

async function createWorktreeStash(repo, purpose = 'Fetch-Pull') {
  const marker = `Visor Git ${purpose} ${randomUUID()}`;
  try {
    await git(repo, ['stash', 'push', '--include-untracked', '--message', marker], false, [], false);
  } catch {
    return { error: 'No se pudieron guardar temporalmente los cambios locales.' };
  }

  let entries;
  try {
    entries = (await git(repo, ['stash', 'list', '--format=%H%x00%gs'], false, [], false))
      .toString('utf8').split('\n').filter(Boolean);
  } catch {
    return { error: 'Se intentó guardar los cambios, pero no se pudo verificar el respaldo. Revisa git stash antes de continuar.' };
  }

  const stash = entries.map((line) => line.split('\0'))
    .find(([, subject]) => subject?.includes(marker));
  return stash ? { hash: stash[0] } : { unchanged: true };
}

async function restoreWorktreeStash(repo, hash) {
  try {
    await git(repo, ['stash', 'apply', '--index', hash], false, [], false);
  } catch (error) {
    const refreshed = await readWorktree(repo);
    if (refreshed.error) {
      return { error: 'No se pudieron restaurar los cambios locales. El stash se conservó para recuperarlos.' };
    }
    const stderr = error.stderr?.toString() ?? '';
    const conflicts = [...new Set([
      ...refreshed.files.filter(({ conflict }) => conflict).map(({ path }) => path),
      ...(stderr.includes('could not restore untracked files from stash') ? untrackedStashConflicts(stderr) : []),
    ])];
    if (conflicts.length) return { repo: refreshed, conflicts, stash: hash };
    const reason = stderr.trim();
    return { error: `No se pudieron restaurar los cambios locales. El stash se conservó para recuperarlos.${reason ? ` ${reason}` : ''}` };
  }

  const refreshed = await readWorktree(repo);
  if (refreshed.error) return { error: 'Se restauraron los cambios, pero no se pudo verificar el estado. El stash se conservó.' };
  if (refreshed.files.some(({ conflict }) => conflict)) {
    const conflicts = refreshed.files.filter(({ conflict }) => conflict).map(({ path }) => path);
    return { repo: refreshed, conflicts, stash: hash };
  }

  try {
    const stash = await findStash(repo, hash);
    if (stash) {
      const currentHash = (await git(repo, ['rev-parse', '--verify', stash.ref])).toString('utf8').trim();
      if (currentHash !== hash) {
        return { repo: refreshed, warning: 'Los cambios se restauraron. El respaldo sigue en git stash porque la lista cambió durante la operación.' };
      }
      await git(repo, ['stash', 'drop', stash.ref], false, [], false);
      const afterDrop = await readWorktree(repo);
      if (!afterDrop.error) return { repo: afterDrop };
    }
  } catch {
    return { repo: refreshed, warning: 'Los cambios se restauraron. No se pudo quitar el respaldo de git stash.' };
  }

  return { repo: refreshed };
}

async function fetchAndPullWorktree(repo, { confirmStash, onConflicts } = {}) {
  const fetched = await fetchWorktree(repo);
  if (fetched.error) return fetched;
  const existingConflicts = fetched.files.filter(({ conflict }) => conflict).map(({ path }) => path);
  if (existingConflicts.length) {
    const openError = await onConflicts?.({ repo: fetched, files: existingConflicts });
    return { error: `Resuelve los conflictos existentes antes de hacer pull.${openError ? ` ${openError}` : ''}` };
  }
  if (fetched.mergeHead) return { error: 'Finaliza o aborta el merge antes de hacer pull.' };
  if (!fetched.branch) return { error: 'Fetch completado. Selecciona una rama local para hacer pull desde origin.' };
  if (fetched.branch !== repo.branch || fetched.head !== repo.head) {
    return { error: 'Fetch completado. La rama o sus commits cambiaron. Vuelve a intentar el pull.' };
  }

  const pulled = await pullWorktree(fetched);
  if (pulled.error || !pulled.overwrittenFiles) return pulled;

  const accepted = await confirmStash?.({ repo: fetched, files: pulled.overwrittenFiles });
  if (!accepted) return { branch: fetched.branch, cancelled: true };

  const stashed = await createWorktreeStash(fetched);
  if (stashed.error) return stashed;
  if (stashed.unchanged) {
    const retried = await pullWorktree(fetched);
    return retried.overwrittenFiles
      ? { error: 'Los cambios locales cambiaron después de mostrar la confirmación. Vuelve a intentar Fetch / Pull.' }
      : retried;
  }

  const retried = await pullWorktree(fetched);
  if (retried.error || retried.overwrittenFiles) {
    const restored = await restoreWorktreeStash(fetched, stashed.hash);
    if (restored.conflicts) {
      const openError = await onConflicts?.({ repo: restored.repo, files: restored.conflicts, stash: restored.stash });
      return {
        error: `${retried.error ?? 'El pull se detuvo por archivos locales.'} Los cambios quedaron en conflicto al restaurarlos; se conservó el stash.${openError ? ` ${openError}` : ''}`,
      };
    }
    if (restored.error) return { error: `${retried.error ?? 'No se pudo completar el pull.'} ${restored.error}` };
    return { error: `${retried.error ?? 'El pull se detuvo por archivos locales.'} Los cambios locales se restauraron.${restored.warning ? ` ${restored.warning}` : ''}` };
  }

  const restored = await restoreWorktreeStash(fetched, stashed.hash);
  if (restored.conflicts) {
    const openError = await onConflicts?.({ repo: restored.repo, files: restored.conflicts, stash: restored.stash });
    return {
      error: `El pull se completó, pero los cambios locales entraron en conflicto al restaurarlos. Se conservó una copia en git stash.${openError ? ` ${openError}` : ''}`,
    };
  }
  if (restored.error) return { error: `El pull se completó. ${restored.error}` };
  return { branch: fetched.branch, warning: restored.warning };
}

async function fetchBranch(repo) {
  const { push } = repo;
  if (!push?.tracking.startsWith('refs/remotes/')) {
    return { error: 'No se pudo localizar la referencia remota de seguimiento de esta rama.' };
  }

  try {
    await git(repo, [
      'fetch', '--no-tags', '--no-prune', '--no-recurse-submodules', '--no-auto-maintenance', '--no-write-fetch-head', '--refmap=',
      '--', push.remote, `+${push.ref}:${push.tracking}`,
    ], false, fetchEnvironment);
  } catch (error) {
    const missingRef = error.code === 128 && error.stderr?.toString().split(/\r?\n/)
      .includes(`fatal: couldn't find remote ref ${push.ref}`);
    if (!missingRef || !push.publish) {
      return { error: error.killed
        ? 'El remoto tardó demasiado en responder al fetch.'
        : 'No se pudo consultar la rama remota. Revisa la conexión, el acceso y el destino.' };
    }
  }
  return readWorktree(repo);
}

const rootArgs = ['rev-parse', '--is-inside-work-tree', '--show-prefix'];

async function openWorktree(inputPath) {
  let path = normalizeWorktreePath(inputPath);
  if (!isWindows) {
    if (!path) return { error: 'Selecciona una carpeta con una ruta absoluta de Linux.' };
    return readWorktree({ path, nativePath: path, gitExe: 'git' });
  }

  const windowsInput = normalizeWindowsDrivePath(inputPath);
  if (!path && !windowsInput) {
    return { error: 'Ingresa una ruta POSIX de Ubuntu WSL, una ruta de red de Ubuntu o una ruta absoluta de Windows.' };
  }

  const nativePath = windowsInput || mountedWindowsPath(path);
  if (nativePath) {
    const canonical = path ?? `/mnt/${nativePath[0].toLowerCase()}/${nativePath.slice(3).replace(/\\/g, '/')}`.replace(/\/$/, '');
    for (const gitExe of nativeGitLaunchers) {
      const repo = { path: canonical, nativePath, gitExe };
      try {
        const location = await git(repo, rootArgs);
        return readWorktree(repo, location);
      } catch (error) {
        if (error.code !== 'ENOENT') break;
      }
    }
  }

  if (windowsInput) {
    try {
      path = normalizeWorktreePath((await runInWsl(['wslpath', '-u', windowsInput])).toString('utf8').trim());
    } catch {
      return { error: 'No se pudo abrir la ruta con Git para Windows ni convertirla a Ubuntu WSL.', normalizedPath: windowsInput };
    }
  }
  if (!path) return { error: 'No se pudo normalizar la ruta del árbol de trabajo.' };
  return readWorktree({ path });
}

async function readWorktree(repo, verifiedLocation) {
  const { path, nativePath, gitExe } = repo;
  let location;
  try {
    location = verifiedLocation ?? await git(repo, rootArgs);
  } catch (error) {
    if (error.killed) return { error: 'Git tardó demasiado en responder.', normalizedPath: path };
    if (error.code === 'ENOENT') {
      if (!isWindows) return { error: 'No se encontró Git. Instálalo y comprueba que git esté en el PATH.', normalizedPath: path };
      if (!nativePath) return { error: 'El visor no pudo iniciar wsl.exe.', normalizedPath: path };
    }
    return { error: 'No se pudo acceder a la ruta con Git.', normalizedPath: path };
  }

  if (location.toString('utf8').replace(/\r\n/g, '\n') !== 'true\n\n') {
    return { error: 'Ingresa la ruta de la raíz del árbol de trabajo Git.', normalizedPath: path };
  }

  try {
    const stdout = await git(repo, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all']);
    const status = parseStatus(stdout);
    const mayHaveEmptyDiff = (file) => file.worktreeStatus === 'M' &&
      !file.submodule && !file.conflict && !file.unsupportedPath;
    if (status.files.some(mayHaveEmptyDiff)) {
      // Status can report a modified file whose content matches the index after normalization.
      const diff = await git(repo, ['diff', '--name-only', '-z', '--no-ext-diff', '--no-textconv', '--no-renames', '--'])
        .catch(() => null);
      if (diff) {
        const changed = new Set(diff.toString('utf8').split('\0'));
        for (const file of status.files) {
          if (mayHaveEmptyDiff(file) && !changed.has(file.path)) file.worktreeStatus = null;
        }
      }
    }
    for (const file of status.files) file.views = diffViews(file);
    status.files = status.files.filter(({ views }) => views.length);
    const [push, stashes, mergeHead] = await Promise.all([
      readPushState(repo, status).catch(() => null),
      listBranchChangeStashes(repo, status.branch, status.head).catch(() => []),
      readMergeHead(repo),
    ]);
    return { path, nativePath, gitExe, ...status, push, stashes, mergeHead };
  } catch (error) {
    if (error.killed) return { error: 'Git tardó demasiado en leer los cambios.', normalizedPath: path };
    return { error: 'No se pudo leer el estado de Git en este árbol de trabajo.', normalizedPath: path };
  }
}

async function readBranches(repo) {
  try {
    const output = await git(repo, [
      'for-each-ref', '--format=%(refname)%00%(symref)%00%(committerdate:unix)%00%(objectname)', 'refs/heads', 'refs/remotes',
    ]);
    const configuredRemotes = (await git(repo, ['remote'])).toString('utf8').split(/\r?\n/).filter(Boolean);
    let remoteDefaultRef;
    const branches = output.toString('utf8').split('\n').flatMap((line) => {
      if (!line) return [];
      const [ref, symref, timestamp, hash] = line.replace(/\r$/, '').split('\0');
      if (!ref) return [];
      if (symref) {
        if (ref.startsWith('refs/remotes/') && ref.endsWith('/HEAD') && symref.startsWith('refs/remotes/')) {
          remoteDefaultRef = symref;
        }
        return [];
      }
      const updatedAt = /^\d+$/.test(timestamp ?? '') ? Number(timestamp) : null;
      if (ref.startsWith('refs/heads/')) {
        const name = ref.slice('refs/heads/'.length);
        return [{ name, kind: 'local', current: name === repo.branch, updatedAt, hash, default: false }];
      }
      if (ref.startsWith('refs/remotes/')) {
        const name = ref.slice('refs/remotes/'.length);
        const remote = configuredRemotes
          .filter((candidate) => name.startsWith(`${candidate}/`))
          .sort((left, right) => right.length - left.length)[0];
        const remoteName = remote ?? name.slice(0, name.indexOf('/'));
        const branchName = remote ? name.slice(remote.length + 1) : name.slice(name.indexOf('/') + 1);
        return [{
          name,
          kind: 'remote',
          current: false,
          updatedAt,
          hash,
          remote: remoteName,
          branchName,
          remoteDefault: ref === remoteDefaultRef,
          default: false,
        }];
      }
      return [];
    });
    if (repo.branch && !branches.some(({ name, kind }) => kind === 'local' && name === repo.branch)) {
      branches.push({ name: repo.branch, kind: 'local', current: true, updatedAt: null, hash: repo.head, default: false });
    }
    const remoteDefaultName = /^refs\/remotes\/[^/]+\/(.+)$/.exec(remoteDefaultRef ?? '')?.[1];
    const defaultBranch = branches.find(({ name, kind }) => kind === 'local' && name === remoteDefaultName) ??
      branches.find(({ name, kind }) => kind === 'remote' && name === remoteDefaultRef?.slice('refs/remotes/'.length)) ??
      branches.find(({ name, kind }) => kind === 'local' && name === 'main') ??
      branches.find(({ name, kind }) => kind === 'local' && name === 'master') ??
      branches.find(({ current, kind }) => current && kind === 'local') ??
      branches.find(({ kind }) => kind === 'local');
    if (defaultBranch) defaultBranch.default = true;
    branches.sort((left, right) => left.kind.localeCompare(right.kind) || left.name.localeCompare(right.name));
    return { branches };
  } catch (error) {
    return { error: error.killed ? 'Git tardó demasiado en listar las ramas.' : 'No se pudieron leer las ramas de Git.' };
  }
}

function validBranchHash(hash) {
  return typeof hash === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(hash);
}

async function validateBranchMutation(repo, selection) {
  const current = await openWorktree(repo.path);
  if (current.error) return { error: current.error };
  if (current.branch !== selection.currentBranch || current.head !== selection.currentHead ||
      (current.gitExe ?? '') !== selection.gitExe || current.branch !== repo.branch || current.head !== repo.head ||
      (current.gitExe ?? '') !== (repo.gitExe ?? '')) {
    return { error: 'La rama o el último commit cambió. Actualiza el repositorio e inténtalo de nuevo.' };
  }

  const available = await readBranches(current);
  if (available.error) return available;
  const branch = available.branches.find(({ name, kind }) => name === selection.oldName && kind === selection.kind);
  if (!branch) return { error: 'La rama ya no está disponible. Actualiza la lista de ramas.' };
  if (!validBranchHash(selection.expectedHash) || branch.hash !== selection.expectedHash) {
    return { error: 'La referencia de la rama cambió. Actualiza la lista de ramas e inténtalo de nuevo.' };
  }
  return { current, branch, branches: available.branches };
}

async function readMergeHead(repo) {
  return (await git(repo, ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD'], true)).toString().trim() || null;
}

async function mergeWorktreeBranch(repo, selection) {
  const validated = await validateBranchMutation(repo, selection);
  if (validated.error) return validated;
  const { current, branch } = validated;
  if (!current.head || !current.branch || branch.current || branch.remoteDefault) {
    return { error: 'Selecciona otra rama para integrarla en la rama actual.' };
  }
  if (current.mergeHead) return { error: 'Finaliza o aborta el merge en curso.' };
  const dirty = await git(current, ['status', '--porcelain=v2', '-z', '--untracked-files=all']);
  if (dirty.length) return { error: 'Guarda los cambios locales antes de iniciar el merge.' };
  for (const marker of ['CHERRY_PICK_HEAD', 'REVERT_HEAD', 'REBASE_HEAD', 'rebase-apply', 'rebase-merge', 'sequencer', 'BISECT_START']) {
    const location = (await git(current, ['rev-parse', '--path-format=absolute', '--git-path', marker])).toString().trimEnd();
    const local = current.nativePath ? location : await desktopPath(location);
    const exists = await stat(local).then(() => true, (error) => {
      if (error.code === 'ENOENT') return false;
      throw error;
    });
    if (exists) return { error: 'Termina la operación Git en curso antes de iniciar el merge.' };
  }
  try {
    const message = `Integrar ${branch.name} en ${current.branch}`;
    await git(current, ['merge', '--ff', '--no-edit', '-m', message, branch.hash]);
  } catch {
    const worktree = await readWorktree(current);
    if (worktree.mergeHead) return { changed: true, worktree };
    return { changed: true, error: 'Git no pudo integrar la rama. Revisa el estado del repositorio.' };
  }

  try {
    const merged = await readWorktree(current);
    if (merged.error || merged.branch !== current.branch || merged.mergeHead) {
      return { changed: true, error: 'El merge se ejecutó. Revisa la rama antes de publicar el resultado.' };
    }
    if (merged.head === current.head) return { changed: true, worktree: merged };
    if (!merged.push || merged.push.key !== current.push?.key) {
      return { changed: true, worktree: merged, error: 'El merge quedó en local. No hay un destino de push confirmado.' };
    }
    if (merged.push.publish || merged.push.ahead > 0) {
      const pushed = await pushBranch(merged);
      if (pushed.error) return { changed: true, error: `El merge quedó en local. ${pushed.error}` };
    }
    return { changed: true };
  } catch {
    return { changed: true, error: 'El merge se completó, pero no se pudo confirmar el push. Revisa el estado del remoto.' };
  }
}

async function resolveWorktreeMerge(repo, selection) {
  const current = await readWorktree(repo);
  if (current.error) return current;
  if (current.branch !== selection.branch || current.head !== selection.head ||
      !current.mergeHead || current.mergeHead !== selection.mergeHead) {
    return { error: 'El merge cambió. Actualiza el repositorio y vuelve a intentarlo.' };
  }
  try {
    if (selection.action === 'abort') await git(current, ['merge', '--abort']);
    else {
      const conflicts = current.files.filter(({ conflict }) => conflict);
      if (conflicts.some(({ unsupportedPath, submodule }) => unsupportedPath || submodule)) {
        return { error: 'Prepara las resoluciones de estos conflictos desde Git antes de finalizar.' };
      }
      if (conflicts.length) await git(current, ['add', '-A', '--', ...conflicts.map(({ path }) => path)]);
      await git(current, ['commit', '--no-edit']);
    }
    return { changed: true };
  } catch {
    return { changed: true, error: 'Git no pudo completar la acción. Revisa el estado del merge.' };
  }
}

async function validatedBranchName(repo, value) {
  const name = normalizeBranchName(value);
  if (!name || name !== value) return undefined;
  try {
    const checked = (await git(repo, ['check-ref-format', '--branch', name])).toString('utf8').trim();
    return checked === name ? name : undefined;
  } catch {
    return undefined;
  }
}

async function remoteBranchHead(repo, remote, name) {
  const output = await git(repo, ['ls-remote', '--heads', '--', remote, `refs/heads/${name}`]);
  const wantedRef = `refs/heads/${name}`;
  const line = output.toString('utf8').split(/\r?\n/).find((entry) => entry.endsWith(`\t${wantedRef}`));
  return line?.slice(0, line.indexOf('\t'));
}

async function remoteDefaultBranch(repo, remote) {
  const output = await git(repo, ['ls-remote', '--symref', '--', remote, 'HEAD']);
  const line = output.toString('utf8').split(/\r?\n/).find((entry) => entry.endsWith('\tHEAD') && entry.startsWith('ref: '));
  return /^ref: refs\/heads\/(.+)\tHEAD$/.exec(line ?? '')?.[1];
}

function remoteBranchRef(remote, name) {
  return `refs/remotes/${remote}/${name}`;
}

async function remoteTrackingHash(repo, ref) {
  const output = await git(repo, ['for-each-ref', '--format=%(refname)%00%(objectname)', ref]);
  const line = output.toString('utf8').split(/\r?\n/).find((entry) => entry.startsWith(`${ref}\0`));
  return line?.slice(ref.length + 1);
}

async function updateRemoteTrackingRef(repo, remote, oldName, newName, hash) {
  const oldRef = remoteBranchRef(remote, oldName);
  if (newName) {
    const newRef = remoteBranchRef(remote, newName);
    const currentNew = await remoteTrackingHash(repo, newRef);
    if (currentNew && currentNew !== hash) throw new Error('La referencia remota nueva cambió.');
    if (!currentNew) await git(repo, ['update-ref', newRef, hash]);
  }
  const currentOld = await remoteTrackingHash(repo, oldRef);
  if (currentOld && currentOld !== hash) throw new Error('La referencia remota anterior cambió.');
  if (currentOld) await git(repo, ['update-ref', '-d', oldRef, hash]);
}

async function renameWorktreeBranch(repo, selection) {
  const validated = await validateBranchMutation(repo, selection);
  if (validated.error) return validated;
  const { current, branch, branches } = validated;
  const newName = await validatedBranchName(current, selection.newName);
  if (!newName) return { error: 'El nombre de la rama no es válido.' };
  if (newName === (branch.kind === 'remote' ? branch.branchName : branch.name)) {
    return { worktree: current, branch: current.branch, unchanged: true };
  }

  if (branch.kind === 'local') {
    if (branches.some(({ name, kind }) => kind === 'local' && name === newName)) {
      return { error: 'Ya existe una rama local con ese nombre.' };
    }
    try {
      await git(current, ['branch', '--move', '--', branch.name, newName]);
    } catch {
      return { error: 'No se pudo renombrar la rama local. Puede estar abierta en otro worktree.' };
    }
  } else {
    const remote = branch.remote;
    const oldName = branch.branchName;
    if (!remote || !oldName || branch.remoteDefault) {
      return { error: branch.remoteDefault
        ? 'No se puede renombrar la rama predeterminada remota desde VisorGit. Cambia primero la rama predeterminada en el servidor.'
        : 'No se pudo identificar el remoto de esta rama.' };
    }
    if (branches.some(({ name, kind }) => kind === 'remote' && name === `${remote}/${newName}`)) {
      return { error: 'Ya existe una referencia local con ese nombre remoto. Actualiza las ramas e inténtalo de nuevo.' };
    }
    try {
      if (await remoteDefaultBranch(current, remote) === oldName) {
        return { error: 'No se puede renombrar la rama predeterminada remota desde VisorGit. Cambia primero la rama predeterminada en el servidor.' };
      }
      const remoteHead = await remoteBranchHead(current, remote, oldName);
      if (remoteHead !== selection.expectedHash) {
        return { error: 'La rama remota cambió o ya no existe. Actualiza las ramas e inténtalo de nuevo.' };
      }
      if (await remoteBranchHead(current, remote, newName)) {
        return { error: 'Ya existe una rama con ese nombre en el remoto.' };
      }
      await git(current, [
        'push', '--atomic',
        `--force-with-lease=refs/heads/${oldName}:${selection.expectedHash}`,
        `--force-with-lease=refs/heads/${newName}:`,
        '--', remote,
        `${selection.expectedHash}:refs/heads/${newName}`,
        `:refs/heads/${oldName}`,
      ], false, [], false);
      try {
        await updateRemoteTrackingRef(current, remote, oldName, newName, selection.expectedHash);
      } catch {
        return { error: 'La rama se renombró en el servidor, pero no se pudieron actualizar las referencias locales. Actualiza las ramas.' , changed: true };
      }
    } catch (error) {
      return { error: error.killed
        ? 'Git tardó demasiado en renombrar la rama remota.'
        : 'No se pudo renombrar la rama remota. El servidor debe admitir actualizaciones atómicas y la rama debe seguir sin cambios.' };
    }
  }

  const updated = await openWorktree(current.path);
  if (updated.error) return { error: 'La rama se renombró, pero no se pudo actualizar la vista.', changed: true };
  return { worktree: updated, branch: updated.branch };
}

async function prepareBranchDeletion(repo, selection) {
  const validated = await validateBranchMutation(repo, selection);
  if (validated.error) return validated;
  const { current, branch, branches } = validated;
  const locals = branches.filter(({ kind }) => kind === 'local');
  const remotes = branches.filter(({ kind }) => kind === 'remote');
  const tracking = (await git(current, [
    'for-each-ref', '--format=%(refname)%00%(upstream)', 'refs/heads',
  ])).toString().trimEnd().split(/\r?\n/).map((line) => line.split('\0'));
  const upstreams = new Map(tracking.map(([ref, upstream]) => [ref.slice('refs/heads/'.length), upstream]));
  const matchingLocals = branch.kind === 'remote' ? locals.filter(({ name }) =>
    upstreams.get(name) === `refs/remotes/${branch.name}` ||
    (branch.remote === 'origin' && name === branch.branchName && !upstreams.get(name))) : [];
  if (matchingLocals.length > 1) return { error: 'Varias ramas locales están asociadas a este remoto. Elige la rama local que quieres eliminar.' };
  const local = branch.kind === 'local' ? branch : matchingLocals[0];
  const upstream = local && upstreams.get(local.name);
  const remote = branch.kind === 'remote' ? branch : remotes.find(({ name }) =>
    upstream ? upstream === `refs/remotes/${name}` : name === `origin/${branch.name}`);
  if (remote?.remoteDefault || local?.current) {
    return { error: 'No puedes eliminar la rama actual ni la rama predeterminada del remoto.' };
  }
  const targets = { local: local?.name ?? null, localHash: local?.hash ?? null,
    remote: remote?.name ?? null, remoteHash: remote?.hash ?? null };
  return { current, local, remote, targets };
}

async function deleteWorktreeBranch(repo, selection, confirmedTargets) {
  const prepared = await prepareBranchDeletion(repo, selection);
  if (prepared.error) return prepared;
  const { current, local, remote: remoteBranch, targets } = prepared;
  if (JSON.stringify(targets) !== JSON.stringify(confirmedTargets)) {
    return { error: 'Las ramas que se iban a eliminar cambiaron. Vuelve a revisar la confirmación.' };
  }
  if (local && remoteBranch) {
    const worktrees = await git(current, ['worktree', 'list', '--porcelain', '-z']);
    if (worktrees.toString().split('\0').includes(`branch refs/heads/${local.name}`)) {
      return { error: 'La rama local está activa en un worktree.' };
    }
    const remaining = await git(current, ['rev-list', '--count', `${current.head}..${local.hash}`]);
    if (remaining.toString().trim() !== '0') {
      return { error: 'Integra la rama local en la rama actual antes de eliminarla junto con la remota.' };
    }
  }
  if (remoteBranch) {
    const { remote, branchName, hash } = remoteBranch;
    if (!remote || !branchName) return { error: 'No se pudo identificar el remoto de esta rama.' };
    try {
      if (await remoteDefaultBranch(current, remote) === branchName) {
        return { error: 'No se puede eliminar la rama predeterminada remota desde VisorGit.' };
      }
      const remoteHead = await remoteBranchHead(current, remote, branchName);
      if (remoteHead !== hash) {
        return { error: 'La rama remota cambió o ya no existe. Actualiza las ramas e inténtalo de nuevo.' };
      }
      await git(current, [
        'push', `--force-with-lease=refs/heads/${branchName}:${hash}`,
        '--', remote, `:refs/heads/${branchName}`,
      ], false, [], false);
      try {
        await updateRemoteTrackingRef(current, remote, branchName, undefined, hash);
      } catch {
        return { error: 'La rama se eliminó en el servidor, pero no se pudo actualizar la referencia local. Actualiza las ramas.', changed: true };
      }
    } catch (error) {
      return { error: error.killed
        ? 'Git tardó demasiado en eliminar la rama remota.'
        : 'No se pudo eliminar la rama remota. Puede haber cambiado, estar protegida o no permitir borrados.' };
    }
  }

  if (local) {
    try {
      const hash = await remoteTrackingHash(current, `refs/heads/${local.name}`);
      if (hash !== local.hash) throw new Error('La rama local cambió.');
      await git(current, ['branch', '--delete', '--', local.name]);
    } catch {
      return remoteBranch
        ? { error: 'La rama remota se eliminó, pero Git conservó la local. Revisa si cambió o está en uso.', changed: true }
        : { error: 'No se pudo eliminar la rama local. Debe estar integrada y no estar activa en ningún worktree.' };
    }
  }
  const updated = await openWorktree(current.path);
  if (updated.error) return { error: 'La rama se eliminó, pero no se pudo actualizar la vista.', changed: true };
  return { worktree: updated, branch: updated.branch };
}

async function switchWorktreeBranch(repo, selection) {
  let current = await openWorktree(repo.path);
  if (current.error) return current;
  if (current.branch !== selection.currentBranch || current.head !== selection.currentHead ||
      (current.gitExe ?? '') !== selection.gitExe || current.branch !== repo.branch || current.head !== repo.head ||
      (current.gitExe ?? '') !== (repo.gitExe ?? '')) {
    return { error: 'La rama o el último commit cambió. Actualiza el repositorio e inténtalo de nuevo.' };
  }

  const available = await readBranches(current);
  if (available.error) return available;
  const target = available.branches.find(({ name, kind }) => name === selection.name && kind === selection.kind);
  if (!target) return { error: 'La rama ya no está disponible. Actualiza la lista de ramas.' };
  if (target.current) return { branch: current.branch, unchanged: true };

  const hasChanges = current.files.length > 0;
  if (hasChanges && current.files.some(({ conflict }) => conflict)) {
    return { error: 'Resuelve los conflictos antes de guardar los cambios y cambiar de rama.' };
  }
  if (hasChanges && !selection.choice) {
    return { requiresChoice: true, currentBranch: current.branch, targetBranch: target.name };
  }
  if (hasChanges && !['leave', 'bring'].includes(selection.choice)) {
    return { error: 'Elige qué hacer con los cambios antes de cambiar de rama.' };
  }

  let stash;
  if (hasChanges) {
    stash = await createWorktreeStash(current, 'Cambio-Rama');
    if (stash.error) {
      const updatedWorktree = await openWorktree(current.path);
      return { error: stash.error, updatedWorktree: updatedWorktree.error ? undefined : updatedWorktree };
    }
    if (stash.unchanged) {
      const refreshed = await openWorktree(current.path);
      if (refreshed.error) return refreshed;
      if (refreshed.branch !== current.branch || refreshed.head !== current.head) {
        return { error: 'La rama cambió mientras se guardaban los archivos. Actualiza el repositorio e inténtalo de nuevo.' };
      }
      if (refreshed.files.length) {
        return { error: 'Los archivos cambiaron después de la confirmación. Vuelve a intentarlo.' };
      }
      current = refreshed;
    }
  }

  try {
    await git(current, selection.kind === 'remote'
      ? ['switch', '--track', '--', target.name]
      : ['switch', '--no-guess', '--', target.name]);
  } catch (error) {
    const switchError = error.killed
      ? 'Git tardó demasiado en cambiar de rama.'
      : 'Git no pudo cambiar de rama. Puede haber cambios locales que impiden el cambio o la rama estar abierta en otro worktree.';
    if (!stash?.hash) return { error: switchError };

    const restored = await restoreWorktreeStash(current, stash.hash);
    const updatedWorktree = restored.repo ?? await openWorktree(current.path);
    const restoration = restored.error
      ? ` ${restored.error}`
      : restored.conflicts
        ? ` Los cambios quedaron en conflicto y el stash ${stash.hash.slice(0, 7)} se conservó.`
        : restored.warning ? ` ${restored.warning}` : '';
    return { error: `${switchError}${restoration}`, updatedWorktree: updatedWorktree.error ? undefined : updatedWorktree };
  }

  let switched = await openWorktree(current.path);
  if (switched.error) {
    return { error: 'La rama cambió, pero no se pudo volver a leer el worktree. Actualízalo para ver su estado.', branchChanged: true };
  }
  if (stash?.hash && selection.choice === 'bring') {
    const restored = await restoreWorktreeStash(switched, stash.hash);
    if (restored.repo) {
      switched = restored.repo;
      if (restored.conflicts) {
        return {
          ...switched,
          warning: `La rama cambió, pero los archivos entraron en conflicto al trasladarlos. El stash ${stash.hash.slice(0, 7)} se conservó.`,
          conflicts: restored.conflicts,
          stash: stash.hash,
        };
      }
      if (restored.warning) return { ...switched, warning: restored.warning };
    } else if (restored.error) {
      const refreshed = await openWorktree(switched.path);
      if (!refreshed.error) switched = refreshed;
      return { ...switched, warning: `${restored.error} El stash ${stash.hash.slice(0, 7)} se conservó.` };
    }
  }

  return switched;
}

async function createWorktreeBranch(repo, selection) {
  const current = await openWorktree(repo.path);
  if (current.error) return current;
  if (current.branch !== selection.currentBranch || current.head !== selection.currentHead ||
      (current.gitExe ?? '') !== selection.gitExe || current.branch !== repo.branch || current.head !== repo.head ||
      (current.gitExe ?? '') !== (repo.gitExe ?? '')) {
    return { error: 'La rama o el último commit cambió. Actualiza el repositorio e inténtalo de nuevo.' };
  }
  if (!current.head) return { error: 'Crea al menos un commit antes de crear una rama.' };

  const name = normalizeBranchName(selection.name);
  if (!name) return { error: 'Escribe un nombre de rama con caracteres válidos.' };

  let validatedName;
  try {
    validatedName = (await git(current, ['check-ref-format', '--branch', name], true)).toString('utf8').trim();
  } catch {
    return { error: 'El nombre de la rama no es válido.' };
  }
  if (validatedName !== name) return { error: 'El nombre de la rama no es válido.' };

  const available = await readBranches(current);
  if (available.error) return available;
  if (available.branches.some(({ name: branchName, kind }) => kind === 'local' && branchName === name)) {
    return { error: 'Ya existe una rama local con ese nombre.' };
  }

  try {
    await git(current, ['switch', '--no-track', '--no-guess', '--create', name]);
  } catch (error) {
    return {
      error: error.killed
        ? 'Git tardó demasiado en crear la rama.'
        : 'Git no pudo crear la rama. Comprueba el nombre y vuelve a intentarlo.',
    };
  }

  const created = await openWorktree(current.path);
  if (created.error) {
    return { error: 'La rama se creó, pero no se pudo volver a leer el worktree.', branchChanged: true };
  }
  return created;
}

async function readWorkingImage(repo, path) {
  if (!isSafeRepoRelativePath(path) || (isWindows && /[\\:]/.test(path))) return;
  const paths = isWindows ? win32 : posix;
  const root = await realpath(repo.nativePath ?? await desktopPath(repo.path));
  const candidate = paths.join(root, path);
  if (!(await lstat(candidate)).isFile()) return;
  const resolved = await realpath(candidate);
  const relative = paths.relative(root, resolved);
  if (relative === '..' || relative.startsWith('..' + paths.sep) || paths.isAbsolute(relative)) return;
  const handle = await open(resolved, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > gitOptions.maxBuffer) return;
    const stream = handle.createReadStream({ end: gitOptions.maxBuffer, autoClose: false });
    return Buffer.concat(await stream.toArray());
  } finally {
    await handle.close();
  }
}

async function readImageDiff(repo, file, view, fingerprintOnly) {
  const type = imageTypes.get(posix.extname(file.path).toLowerCase());
  if (!type || file.submodule || view === 'conflict') return;
  if ((view === 'staged' ? file.indexStatus : file.worktreeStatus) === 'D') return;

  try {
    const bytes = view === 'staged'
      ? await git(repo, ['cat-file', 'blob', `:${file.path}`])
      : await readWorkingImage(repo, file.path);
    if (!bytes?.length || bytes.length > gitOptions.maxBuffer) return;
    const fingerprint = 'image-' + createHash('sha256').update(bytes).digest('hex');
    return fingerprintOnly ? { fingerprint } : { fingerprint, image: { type, bytes } };
  } catch {
    return undefined;
  }
}

async function readDiff(repo, file, view, fingerprintOnly, contextFor) {
  if (!file?.views.includes(view)) return { error: 'El estado seleccionado ya no está disponible.' };
  if (file.unsupportedPath) return { error: 'La ruta del archivo no se puede representar en UTF-8.' };
  if (view === 'untracked' && file.path.endsWith('/')) {
    return { fingerprint: 'folder', message: 'Git muestra esta carpeta como una sola entrada sin seguimiento.' };
  }

  const image = await readImageDiff(repo, file, view, fingerprintOnly);
  if (image) return image;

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
    const diff = await git(repo, args, untracked);
    const { hunks, binary, fingerprint } = parseDiff(diff, fingerprintOnly || Boolean(contextFor), file.path);
    if (contextFor) {
      if (fingerprint !== contextFor) return { error: 'El diff cambió. Vuelve a abrir el archivo.' };
      const expanded = await git(repo, ['-c', 'diff.interHunkContext=2147483647', ...args], untracked);
      if (!(await git(repo, args, untracked)).equals(diff)) return { error: 'El diff cambió. Vuelve a abrir el archivo.' };
      return { hunks: parseDiff(expanded, false, file.path).hunks };
    }
    if (fingerprintOnly) return { fingerprint };
    if (hunks.length) return { hunks, fingerprint, selectable: view === 'unstaged' && canCommitLines(file) &&
      Buffer.from(diff.toString('utf8')).equals(diff) };
    if (binary) return { fingerprint, message: 'Archivo binario. Git no ofrece un diff de texto.' };
    return { fingerprint, message: untracked ? 'El archivo nuevo está vacío.' : 'Git no devolvió cambios de texto para este estado.' };
  } catch (error) {
    if (error.killed) return { error: 'Git tardó demasiado en leer el diff.' };
    return { error: 'No se pudo leer el diff de este archivo.' };
  }
}

async function readHistory(worktree, offset) {
  if (!worktree.head) return { commits: [], more: false };
  try {
    const output = await git(worktree, [
      'log', '-z', '--format=%H%x00%an%x00%aI%x00%s', '--max-count=51', `--skip=${offset}`, worktree.head, '--',
    ]);
    const fields = output.toString('utf8').split('\0');
    fields.pop();
    const commits = [];
    for (let index = 0; index < fields.length; index += 4) {
      const [hash, author, date, subject] = fields.slice(index, index + 4);
      commits.push({ hash, author, date, subject });
    }
    return { commits: commits.slice(0, 50), more: commits.length > 50 };
  } catch {
    return { error: 'No se pudo leer el historial de este repositorio.' };
  }
}

async function readCommitHistory(worktree, hash, path) {
  if (!isCommitHash(hash) || !worktree.head) {
    return { error: 'El commit seleccionado ya no está disponible.' };
  }
  try {
    await git(worktree, ['merge-base', '--is-ancestor', hash, worktree.head]);
    const parents = (await git(worktree, ['rev-list', '--parents', '-n', '1', hash])).toString().trim().split(' ');
    if (parents[0] !== hash) return { error: 'El commit seleccionado ya no está disponible.' };
    const args = ['diff-tree', '--root', '--no-commit-id', '-r', '--no-renames'];
    const revisions = parents[1] ? [parents[1], hash] : [hash];
    if (path === undefined) {
      const output = await git(worktree, [...args, '--name-status', '-z', ...revisions, '--']);
      const fields = output.toString('latin1').split('\0');
      fields.pop();
      const files = [];
      for (let index = 0; index < fields.length; index += 2) {
        const bytes = Buffer.from(fields[index + 1], 'latin1');
        const name = bytes.toString('utf8');
        files.push({ path: name, status: fields[index], unsupportedPath: !bytes.equals(Buffer.from(name)) });
      }
      return { files };
    }
    if (!isSafeRepoRelativePath(path)) return { error: 'La ruta del archivo no es válida.' };
    const output = await git(worktree, [...args, '--patch', '--no-color', '--no-ext-diff', '--no-textconv', ...revisions, '--', path]);
    const { hunks, binary } = parseDiff(output, false, path);
    if (hunks.length) return { hunks };
    return { message: binary ? 'Archivo binario. Git no ofrece un diff de texto.' : 'Este archivo no tiene cambios de texto en el commit.' };
  } catch {
    return { error: 'No se pudo leer el commit seleccionado.' };
  }
}

function isCommitHash(hash) {
  return typeof hash === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(hash);
}

function githubRepoUrl(remoteUrl) {
  const scp = /^(?:git@)?github\.com:([\w.-]+)\/([\w.-]+)$/i.exec(remoteUrl);
  const uri = /^(?:https?:\/\/github\.com|ssh:\/\/git@github\.com(?::22)?|ssh:\/\/git@ssh\.github\.com:443)\/([\w.-]+)\/([\w.-]+)\/?$/i.exec(remoteUrl);
  const match = scp ?? uri;
  if (!match) return undefined;
  const [, owner, repository] = match;
  const name = repository.replace(/\.git$/i, '');
  if (!name || [owner, name].some((part) => part === '.' || part === '..')) return undefined;
  return `https://github.com/${owner}/${name}`;
}

async function readGithubRepo(path) {
  const repo = await cloneGitEnvironment(path);
  if (!repo.path) return;
  const output = await git(repo, ['remote', 'get-url', '--', 'origin']).catch(() => null);
  const url = githubRepoUrl(output?.toString().trim() ?? '');
  if (url) return { repo, url };
}

async function readHistoryCommitInfo(worktree, hash) {
  const unavailable = { error: 'El commit seleccionado ya no está disponible en el historial.' };
  if (!isCommitHash(hash) || !worktree.head) return unavailable;
  try {
    await git(worktree, ['merge-base', '--is-ancestor', hash, worktree.head]);
    const commit = (await git(worktree, ['show', '-s', '--format=format:%H%x00%B', hash, '--'])).toString('utf8');
    const separator = commit.indexOf('\0');
    if (commit.slice(0, separator) !== hash) return unavailable;
    const message = commit.slice(separator + 1).replace(/\r?\n$/, '');
    const upstream = worktree.branch ? (await git(worktree, [
      'for-each-ref', '--format=%(upstream:remotename)', `refs/heads/${worktree.branch}`,
    ])).toString().trim() : '';
    for (const remote of new Set([upstream, 'origin'])) {
      if (!remote || remote === '.') continue;
      const result = await git(worktree, ['remote', 'get-url', '--', remote]).catch(() => null);
      if (!result) continue;
      const url = githubRepoUrl(result.toString().trim());
      if (url) return { hash, message, url: `${url}/commit/${hash}` };
    }
    return { hash, message };
  } catch {
    return unavailable;
  }
}

function isSafeRepoRelativePath(path) {
  return typeof path === 'string' && path.length > 0 && !path.includes('\0') && !path.startsWith('/') &&
    !path.split('/').some((part) => !part || part === '.' || part === '..');
}

function canDiscard(worktree, file) {
  if (!file || !isSafeRepoRelativePath(file.path) || file.unsupportedPath || file.submodule || file.originalPath) {
    return false;
  }
  if (isWindows && (worktree.nativePath
    ? file.path.includes('\\') || file.path.includes(':')
    : /^[a-z]:/i.test(file.path))) return false;
  if (file.untracked || file.indexStatus === 'A') return true;
  return Boolean(worktree.head && file.indexStatus !== 'A' && file.worktreeStatus !== 'A' &&
    (file.indexStatus || file.worktreeStatus));
}

function nativeFilePath(repo, relativePath) {
  return isWindows ? win32.join(repo.nativePath, relativePath) : absoluteFilePath(repo.nativePath, relativePath);
}

async function nativeFileInfo(repo, relativePath) {
  try {
    return await lstat(nativeFilePath(repo, relativePath));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

async function discardUntrackedFile(worktree, name) {
  const { path } = worktree;
  const parents = [];
  for (let parent = posix.dirname(name); parent !== '.'; parent = posix.dirname(parent)) {
    parents.push(parent);
  }

  try {
    if (worktree.nativePath) {
      for (const parent of parents.reverse()) {
        const info = await nativeFileInfo(worktree, parent);
        if (!info || !info.isDirectory() || info.isSymbolicLink()) {
          return { error: 'La ruta del archivo cambió o contiene una carpeta o enlace inesperado.' };
        }
      }

      const info = await nativeFileInfo(worktree, name);
      if (!info) return { error: 'El archivo ya no existe. Actualiza la lista e inténtalo otra vez.' };
      if (info.isDirectory() && !info.isSymbolicLink()) {
        return { error: 'El visor solo puede eliminar archivos sin seguimiento, no carpetas.' };
      }
      await unlink(nativeFilePath(worktree, name));
      return {};
    }

    const target = absoluteFilePath(path, name);
    await runInWsl(['sh', '-c', `
      target=$1
      shift
      for parent do
        if [ -L "$parent" ] || [ ! -d "$parent" ]; then exit 3; fi
      done
      if [ ! -e "$target" ] && [ ! -L "$target" ]; then exit 4; fi
      if [ -d "$target" ] && [ ! -L "$target" ]; then exit 3; fi
    `, 'verify-untracked-file', target, ...parents.reverse().map((parent) => absoluteFilePath(path, parent))]);
    await runInWsl(['rm', '--', target]);
    return {};
  } catch (error) {
    if (error.code === 3) return { error: 'El visor solo puede eliminar archivos sin seguimiento, no carpetas ni rutas con enlaces en sus directorios.' };
    if (error.code === 4) return { error: 'El archivo ya no existe. Actualiza la lista e inténtalo otra vez.' };
    if (error.killed) return { error: 'La operación tardó demasiado al intentar eliminar el archivo.' };
    return { error: 'No se pudo eliminar el archivo sin seguimiento.' };
  }
}

async function discardChanges(worktree, file) {
  if (!canDiscard(worktree, file)) return { error: 'Este archivo ya no se puede descartar.' };
  if (file.untracked) return discardUntrackedFile(worktree, file.path);

  const { path, head } = worktree;
  const name = file.path;

  try {
    const tree = head ? await git(worktree, ['ls-tree', '-z', head, '--', name]) : Buffer.alloc(0);
    const [entry, terminator, ...extra] = tree.toString('utf8').split('\0');
    if (entry && (!/^(100(644|755)|120000) blob /.test(entry) || entry.slice(entry.indexOf('\t') + 1) !== name ||
        terminator !== '' || extra.length)) {
      return { error: 'El último commit debe contener esta ruta como archivo.' };
    }
    if (!entry && (tree.length || (!file.conflict && file.indexStatus !== 'A'))) {
      return { error: 'El último commit debe contener esta ruta como archivo.' };
    }

    const index = await git(worktree, ['ls-files', '--stage', '-z', '--', name]);
    const paths = index.toString('utf8').split('\0').filter(Boolean).map((line) => line.slice(line.indexOf('\t') + 1));
    if (!paths.length || paths.some((entryPath) => entryPath !== name)) {
      return { error: 'La ruta contiene otros archivos en el índice.' };
    }

    const parents = [];
    for (let parent = posix.dirname(name); parent !== '.'; parent = posix.dirname(parent)) {
      parents.push(parent);
    }
    const occupied = { error: 'Otra carpeta, archivo o enlace ocupa esta ruta. El visor no puede restaurarla.' };
    if (worktree.nativePath) {
      for (const parent of parents.reverse()) {
        const info = await nativeFileInfo(worktree, parent);
        if (info && (!info.isDirectory() || info.isSymbolicLink())) return occupied;
      }
      if ((await nativeFileInfo(worktree, name))?.isDirectory()) return occupied;
    } else try {
      await runInWsl(['sh', '-c', `
        if [ -d "$1" ] && [ ! -L "$1" ]; then exit 3; fi
        shift
        for parent do
          if [ -L "$parent" ] || { [ -e "$parent" ] && [ ! -d "$parent" ]; }; then exit 3; fi
        done
      `, 'verify-path', `${path}/${name}`, ...parents.map((parent) => `${path}/${parent}`)]);
    } catch (error) {
      if (error.code !== 3) throw error;
      return occupied;
    }

    if (entry) {
      await git(worktree, ['restore', `--source=${head}`, '--staged', '--worktree', '--no-recurse-submodules', '--', name]);
    } else {
      await git(worktree, ['rm', '--force', '--', name]);
    }
    return {};
  } catch (error) {
    if (error.killed) return { error: 'Git tardó demasiado al intentar restaurar el archivo.' };
    return { error: 'Git no pudo restaurar el archivo.' };
  }
}

function canCommitFile(file) {
  return Boolean(file && !file.submodule && !file.unsupportedPath && !file.path.endsWith('/'));
}

function canCommitLines(file) {
  return file && !file.conflict && !file.submodule && !file.unsupportedPath && !file.untracked &&
    !file.indexStatus && ['M', 'D'].includes(file.worktreeStatus) && isSafeRepoRelativePath(file.path) &&
    !(isWindows && /[:\\]/.test(file.path));
}

async function commitLines(worktree, selections, message, fullIds = []) {
  const changed = { error: 'El diff, el índice o la rama cambió. Recarga el diff y vuelve a seleccionar las líneas.' };
  const current = await readWorktree(worktree);
  if (current.error) return current;
  if (!current.head || !current.branch || current.head !== worktree.head || current.branch !== worktree.branch) return changed;
  if (current.mergeHead) return { error: 'Finaliza o aborta el merge antes de crear otro commit.' };
  const lineSelections = (Array.isArray(selections) ? selections : [selections]).map((selection) => ({
    ...selection, file: current.files.find(({ id }) => id === selection.id),
  }));
  if (lineSelections.some(({ file }) => !canCommitLines(file)) || current.files.some(({ conflict }) => conflict)) return changed;
  const partialIds = new Set(lineSelections.map(({ id }) => id));
  if (partialIds.size !== lineSelections.length) return changed;
  const useAlternateIndex = fullIds.length > 0 || lineSelections.length > 1;
  const fullFiles = fullIds.map((fullId) => current.files.find(({ id }) => id === fullId));
  if (!fullFiles.every(canCommitFile)) return changed;
  const fullPaths = new Set(fullFiles.map(({ path }) => path));
  for (const { originalPath, indexStatus, worktreeStatus } of fullFiles) {
    if (originalPath && (indexStatus === 'R' || worktreeStatus === 'R')) fullPaths.add(originalPath);
  }
  const selectedIds = new Set([...partialIds, ...fullIds]);
  if (lineSelections.some(({ file }) => [...fullPaths].some((path) =>
      file.path === path || file.path.startsWith(path + '/') || path.startsWith(file.path + '/'))) ||
      current.files.some((entry) => !selectedIds.has(entry.id) &&
        [...fullPaths].some((path) => entry.path === path || entry.path.startsWith(path + '/')))) return changed;
  let localTemp;
  try {
    const temp = current.nativePath
      ? await mkdtemp(join(tmpdir(), 'visorgit-lines-'))
      : (await runInWsl(['mktemp', '-d', '/tmp/visorgit-lines-XXXXXXXX'])).toString().trim();
    localTemp = current.nativePath ? temp : await desktopPath(temp);
    const gitDir = (await git(current, ['rev-parse', '--absolute-git-dir'])).toString('utf8').trimEnd();
    const tempTree = `${temp}/tree`;
    await mkdir(join(localTemp, 'tree'));
    const alternate = ['-C', tempTree, `--git-dir=${gitDir}`, `--work-tree=${tempTree}`, '-c', 'core.filemode=false'];
    const partialEntries = [];
    for (const { file, lines, fingerprint } of lineSelections) {
      const diff = await readDiff(current, file, 'unstaged');
      if (!diff.selectable || diff.fingerprint !== fingerprint) return changed;
      const entry = (await git(current, ['ls-tree', '-z', current.head, '--', file.path])).toString('utf8');
      if (!/^100(?:644|755) blob /.test(entry)) return changed;
      const blob = await git(current, ['cat-file', 'blob', `${current.head}:${file.path}`]);
      const original = blob.toString('utf8');
      if (!Buffer.from(original).equals(blob) || original.includes('\0')) return { error: 'Este archivo no admite commits por línea.' };
      const content = selectDiffLines(original, diff.hunks, lines);
      if (content === original) return { error: 'Las líneas elegidas no producen cambios en el archivo.' };

      let partialHash;
      if (file.worktreeStatus !== 'D' || content !== '') {
        const target = join(localTemp, 'tree', ...file.path.split('/'));
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, content, { flag: 'wx' });
        const rawHash = await git(current, [...alternate, 'hash-object', '--no-filters', '--', file.path]);
        const filteredHash = await git(current, [...alternate, 'hash-object', `--path=${file.path}`, '--', file.path]);
        if (!rawHash.equals(filteredHash)) return { error: 'Los filtros de Git cambian el contenido de este archivo. Inclúyelo completo.' };
        if (useAlternateIndex) {
          partialHash = (await git(current, [...alternate, 'hash-object', '-w', '--no-filters', '--', file.path])).toString().trim();
        }
      }
      partialEntries.push(partialHash
        ? ['--add', '--cacheinfo', entry.slice(0, 6), partialHash, file.path]
        : ['--force-remove', '--', file.path]);
    }

    const latest = await readWorktree(worktree);
    if (latest.head !== current.head || latest.branch !== current.branch) return changed;
    for (const { id, fingerprint } of lineSelections) {
      const latestFile = latest.files?.find((candidate) => candidate.id === id);
      if (!canCommitLines(latestFile) ||
        (await readDiff(latest, latestFile, 'unstaged', true)).fingerprint !== fingerprint) return changed;
    }
    const partialPaths = lineSelections.map(({ file }) => file.path);
    if (useAlternateIndex) {
      for (const operation of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'REBASE_HEAD']) {
        const marker = await git(current, ['rev-parse', '--verify', '--quiet', operation], true);
        if (marker.length) return { error: 'Termina la operación Git en curso antes de crear este commit.' };
      }
      // Start from HEAD so unrelated staged changes stay outside this commit.
      const index = [`GIT_INDEX_FILE=${temp}/mixed-index`];
      await git(current, ['read-tree', current.head], false, index);
      if (fullPaths.size) await git(current, ['add', '-A', '--', ...fullPaths], false, index);
      for (const entry of partialEntries) await git(current, ['update-index', ...entry], false, index);
      await git(current, ['commit', '-m', message], false, index);
      try {
        await git(current, ['reset', '-q', 'HEAD', '--', ...partialPaths, ...fullPaths]);
      } catch {
        return { error: 'El commit se creó, pero no se pudo actualizar el índice. Revisa los cambios preparados.' };
      }
    } else {
      // Git commits the temporary copy and updates only this path in the real index.
      await git(current, [...alternate, 'commit', '--only', '-m', message, '--', ...partialPaths]);
    }
    return { branch: current.branch };
  } catch {
    return { error: 'No se pudo confirmar el commit por líneas. Revisa el estado de Git antes de reintentar.' };
  } finally {
    if (localTemp) await rm(localTemp, { recursive: true, force: true }).catch(() => {});
  }
}

async function commitFiles(worktree, fileIds, message, confirmedConflictIds = []) {
  const { path } = worktree;
  const current = await readWorktree(worktree);
  if (current.error) return { error: current.error };
  if (current.mergeHead) return { error: 'Finaliza o aborta el merge antes de crear otro commit.' };
  if (!current.branch || current.branch !== worktree.branch || current.head !== worktree.head) {
    return { error: 'La rama o el último commit cambió. Actualiza la lista y vuelve a intentarlo.' };
  }
  const selectedIds = new Set(fileIds);
  const selected = fileIds.map((id) => current.files.find((file) => file.id === id));
  if (!selected.every(canCommitFile)) return { error: 'Uno de los archivos seleccionados ya no se puede incluir.' };
  const conflicts = current.files.filter(({ conflict }) => conflict);
  if (conflicts.some(({ id }) => !selectedIds.has(id))) {
    return { error: 'Incluye todos los archivos en conflicto o resuélvelos antes de crear el commit.' };
  }
  const confirmed = new Set(confirmedConflictIds);
  if (conflicts.some(({ id }) => !confirmed.has(id))) {
    return { error: 'Confirma que quieres incluir los archivos en conflicto en el commit.' };
  }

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
      const recreated = { error: 'La ruta de origen de un renombre volvió a aparecer. Revisa qué archivos quieres incluir.' };
      if (current.nativePath) {
        if (await nativeFileInfo(current, source)) return recreated;
        continue;
      }
      const absolute = absoluteFilePath(path, source);
      try {
        await runInWsl(['test', '!', '-e', absolute, '-a', '!', '-L', absolute]);
      } catch (error) {
        if (error.code !== 1) throw error;
        return recreated;
      }
    }

    const resolvedConflicts = selected.filter(({ conflict }) => conflict).map(({ path: name }) => name);
    if (resolvedConflicts.length) await git(current, ['add', '--', ...resolvedConflicts]);
    const newPaths = selected.filter(({ untracked }) => untracked).map((file) => file.path);
    if (newPaths.length) await git(current, ['add', '--intent-to-add', '--', ...newPaths]);
    await git(current, ['commit', '--only', '-m', message, '--', ...commitPaths]);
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
  const current = await readWorktree(worktree);
  if (current.error) return { error: current.error };
  const { branch, head } = worktree;
  if (current.branch === branch && current.mergeHead) return { error: 'Finaliza o aborta el merge antes de hacer push.' };
  // A commit or checkout during the fetch must not change what was selected.
  async function selectedPush(state) {
    if (state.branch === branch && state.head === head) return state.push;
    try {
      await git(worktree, ['merge-base', '--is-ancestor', head, `refs/heads/${branch}`]);
      return await readPushState(worktree, { branch, head });
    } catch {
      return null;
    }
  }
  const initial = await selectedPush(current);
  if (!initial || initial.key !== worktree.push?.key) {
    return { error: 'La rama, sus commits o el destino del push cambiaron. Revisa la selección y vuelve a intentarlo.' };
  }

  const refreshed = await fetchBranch({ ...worktree, push: initial });
  if (refreshed.error) return { error: `Push detenido. ${refreshed.error}` };
  const push = await selectedPush(refreshed);
  if (!push || push.key !== initial.key) {
    return { error: 'La rama o el destino cambió durante el fetch. Revisa la selección y vuelve a intentarlo.' };
  }
  if (push.behind > 0) {
    const incoming = push.behind === 1 ? '1 commit remoto pendiente' : `${push.behind} commits remotos pendientes`;
    return { error: `Push detenido. Hay ${incoming}. Haz pull en ${branch} antes de pushear.` };
  }
  if (!push.publish && push.ahead === 0) return { error: 'Esta rama ya no tiene commits pendientes.' };

  try {
    await git(refreshed, [
      'push', '--no-follow-tags', '--recurse-submodules=no',
      '--', push.remote, `${head}:${push.ref}`,
    ]);
    // Git cannot infer a local upstream from a raw commit ID.
    if (push.setUpstream) {
      try {
        await git(worktree, ['branch', `--set-upstream-to=${push.tracking}`, '--', branch]);
      } catch {
        return { branch, warning: `Push completado en ${branch}, pero no se pudo configurar el seguimiento remoto.` };
      }
    }
    return { branch };
  } catch (error) {
    return {
      error: error.killed
        ? 'Git tardó demasiado. Revisa el estado de la rama antes de volver a intentarlo.'
        : 'No se pudo hacer push. Los commits siguen en la rama local. Revisa el estado y el acceso al remoto.',
    };
  }
}

async function revertPendingCommit(worktree, selection) {
  return revertLatestCommit(worktree, selection, true);
}

async function revertHistoryCommit(worktree, selection) {
  return revertLatestCommit(worktree, selection, false);
}

async function revertLatestCommit(worktree, selection, pendingOnly) {
  const current = await readWorktree(worktree);
  if (current.error) return { error: current.error };

  const pendingCommit = current.push?.pendingCommit;
  const targetMatches = current.branch && current.branch === worktree.branch && current.branch === selection?.branch &&
    isCommitHash(current.head) && current.head === worktree.head && current.head === selection?.head &&
    current.head === selection?.commitHash;
  const publicationMatches = current.push &&
    current.push?.key === worktree.push?.key && current.push?.key === selection?.key &&
    pendingCommit?.hash === worktree.push?.pendingCommit?.hash && pendingCommit?.hash === selection?.commitHash &&
    (current.push.publish || current.push.ahead > 0);
  if (!targetMatches || (pendingOnly && !publicationMatches)) {
    return { error: 'La rama, el commit o su estado de publicación cambió. Actualiza la lista y vuelve a intentarlo.' };
  }

  if (current.files.some(({ conflict }) => conflict)) {
    return { error: 'Resuelve los conflictos antes de revertir el commit.' };
  }
  const symbolicHead = (await git(current, ['symbolic-ref', '--quiet', 'HEAD'], true)).toString('utf8').trim();
  if (symbolicHead !== `refs/heads/${current.branch}`) {
    return { error: 'La rama cambió. Actualiza la lista y vuelve a intentarlo.' };
  }
  for (const operation of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'REBASE_HEAD']) {
    const marker = await git(current, ['rev-parse', '--verify', '--quiet', operation], true);
    if (marker.length) return { error: 'Termina la operación Git en curso antes de revertir el commit.' };
  }

  try {
    for (const marker of ['rebase-merge', 'rebase-apply', 'sequencer', 'BISECT_START']) {
      const location = (await git(current, ['rev-parse', '--path-format=absolute', '--git-path', marker])).toString('utf8').trimEnd();
      const local = current.nativePath ? location : await desktopPath(location);
      const active = await stat(local).then(() => true).catch((error) => {
        if (error.code === 'ENOENT') return false;
        throw error;
      });
      if (active) return { error: 'Termina la operación Git en curso antes de revertir el commit.' };
    }
    const commit = (await git(current, ['cat-file', 'commit', current.head])).toString('utf8');
    const separator = commit.indexOf('\n\n');
    if (separator < 0) return { error: 'No se pudo leer el commit.' };
    const parent = commit.slice(0, separator).split('\n')
      .find((line) => line.startsWith('parent '))?.slice('parent '.length);
    const message = commit.slice(separator + 2).replace(/\r?\n$/, '');
    const ref = `refs/heads/${current.branch}`;
    const pathsChangedBy = async (args) => (await git(current, args)).toString('latin1')
      .split('\0').filter(Boolean).map((name) => decodeGitPath(Buffer.from(name, 'latin1')));
    const committedPaths = await pathsChangedBy([
      'diff-tree', '--root', '-r', '--no-commit-id', '--no-renames', '--name-only', '-z',
      ...(parent ? [parent, current.head] : [current.head]), '--',
    ]);
    const stagedPaths = await pathsChangedBy([
      'diff', '--cached', '--no-renames', '--name-only', '-z', current.head, '--',
    ]);
    if ([...committedPaths, ...stagedPaths].some(({ unsupportedPath }) => unsupportedPath)) {
      return { error: 'El commit o el índice contiene rutas que no se pueden representar en UTF-8.' };
    }
    const pathsToUnstage = committedPaths.map(({ path }) => path).filter((path) =>
      !stagedPaths.some(({ path: staged }) =>
        path === staged || path.startsWith(staged + '/') || staged.startsWith(path + '/')));
    // Supplying the old HEAD makes the update atomic if another Git process changes the branch meanwhile.
    if (parent) {
      await git(current, ['update-ref', '-m', 'reset: undo commit', ref, parent, current.head]);
    } else {
      await git(current, ['update-ref', '-m', 'reset: undo commit', '-d', ref, current.head]);
    }
    if (pathsToUnstage.length) {
      try {
        await git(current, ['reset', '-q', ...(parent ? [parent] : []), '--', ...pathsToUnstage]);
      } catch {
        return { error: 'El commit se deshizo, pero Git no pudo quitar sus cambios del índice. Revisa la lista de cambios.' };
      }
    }
    return { branch: current.branch, message };
  } catch (error) {
    return {
      error: error.killed
        ? 'Git tardó demasiado. Actualiza el estado de la rama antes de volver a intentarlo.'
        : 'No se pudo revertir el commit. Revisa el estado de la rama e inténtalo de nuevo.',
    };
  }
}

module.exports = {
  prepareBranchDeletion,
  mergeWorktreeBranch,
  resolveWorktreeMerge,
  trashWslWorktree,
  cloneRepository,
  discoverGithubCredentials,
  openWorktree,
  readBranches,
  renameWorktreeBranch,
  deleteWorktreeBranch,
  switchWorktreeBranch,
  createWorktreeBranch,
  readBranchChangeStashFiles,
  readBranchChangeStashDiff,
  restoreBranchChangeStash,
  discardBranchChangeStash,
  readDiff,
  readHistory,
  readCommitHistory,
  readHistoryCommitInfo,
  readGithubHttpsCredential,
  readGithubRepo,
  canDiscard,
  discardChanges,
  canCommitFile,
  commitFiles,
  commitLines,
  fetchBranch,
  fetchWorktree,
  fetchAndPullWorktree,
  pushBranch,
  revertPendingCommit,
  revertHistoryCommit,
  absoluteFilePath,
  openInCode,
  desktopPath,
  normalizeWorktreePath,
  normalizeWindowsDrivePath,
};
