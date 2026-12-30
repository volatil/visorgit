const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { mkdtemp, mkdir, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { promisify } = require('node:util');
const { test } = require('node:test');
const { openWorktree, commitFiles, fetchBranch, fetchWorktree, fetchAndPullWorktree, pushBranch, revertPendingCommit,
  revertHistoryCommit, readHistoryCommitInfo } = require('../src/worktree');

const exec = promisify(execFile);

async function git(directory, args) {
  return (await exec('git', ['-C', directory, ...args], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15_000,
  })).stdout.trimEnd();
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'visorgit-pending-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const remote = join(root, 'remoto.git');
  const local = join(root, 'repositorio con espacios');

  try {
    await git(root, ['--version']);
  } catch (error) {
    if (error.code === 'ENOENT') {
      t.skip('Git no está instalado en este entorno.');
      return undefined;
    }
    throw error;
  }

  await git(root, ['init', '--bare', remote]);
  await mkdir(local);
  await git(local, ['init', '-b', 'main']);
  await git(local, ['config', 'user.name', 'Visor Git']);
  await git(local, ['config', 'user.email', 'visor@example.test']);
  await git(local, ['config', 'commit.gpgsign', 'false']);
  await writeFile(join(local, 'objetivo.txt'), 'base\n');
  await writeFile(join(local, 'otro.txt'), 'base\n');
  await git(local, ['add', '--', 'objetivo.txt', 'otro.txt']);
  await git(local, ['commit', '-m', 'base']);
  await git(local, ['remote', 'add', 'origin', remote]);
  await git(local, ['push', '--set-upstream', 'origin', 'main']);
  return { root, local };
}

async function commitTarget(local, message, content) {
  await writeFile(join(local, 'objetivo.txt'), content);
  const worktree = await openWorktree(local);
  assert.equal(worktree.error, undefined);
  const file = worktree.files.find(({ path }) => path === 'objetivo.txt');
  assert.ok(file, 'el archivo seleccionado debe aparecer en Git status');
  const result = await commitFiles(worktree, [file.id], message);
  assert.equal(result.error, undefined);
  return openWorktree(local);
}

function selectionFor(worktree) {
  return {
    path: worktree.path,
    branch: worktree.branch,
    head: worktree.head,
    key: worktree.push.key,
    commitHash: worktree.push.pendingCommit.hash,
  };
}

test('revierte el último commit publicado solo en local y conserva el índice y el árbol', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  const { local, root } = repo;
  const initial = await git(local, ['rev-parse', 'HEAD']);
  await commitTarget(local, 'Publicado\n\nDetalle del commit', 'publicado\n');
  await git(local, ['push', 'origin', 'main']);
  await writeFile(join(local, 'otro.txt'), 'preparado\n');
  await git(local, ['add', 'otro.txt']);
  await writeFile(join(local, 'otro.txt'), 'pendiente\n');
  const worktree = await openWorktree(local);
  const selection = { branch: worktree.branch, head: worktree.head, commitHash: worktree.head };
  const indexBefore = await git(local, ['write-tree']);
  const old = await revertHistoryCommit(worktree, { ...selection, commitHash: initial });
  assert.match(old.error, /cambió/);
  await git(local, ['switch', '-c', 'otra']);
  assert.match((await revertHistoryCommit(worktree, selection)).error, /cambió/);
  await git(local, ['switch', 'main']);
  assert.deepEqual(await revertHistoryCommit(worktree, selection), {
    branch: 'main', message: 'Publicado\n\nDetalle del commit',
  });
  assert.equal(await git(local, ['rev-parse', 'HEAD']), initial);
  assert.equal(await git(join(root, 'remoto.git'), ['rev-parse', 'refs/heads/main']), worktree.head);
  assert.equal(await git(local, ['write-tree']), indexBefore);
  assert.equal(await readFile(join(local, 'otro.txt'), 'utf8'), 'pendiente\n');
  assert.equal(await git(local, ['show', ':objetivo.txt']), 'publicado');
});

test('lee el mensaje completo y resuelve el remoto de GitHub del historial', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  const worktree = await commitTarget(repo.local, 'Asunto\n\nDetalle uno\nDetalle dos', 'texto\n');
  const { head } = worktree;
  await git(repo.local, ['remote', 'set-url', 'origin', 'https://github.com/Equipo/proyecto.git']);
  const remote = await readHistoryCommitInfo(worktree, head);
  assert.deepEqual(remote, {
    hash: head,
    message: 'Asunto\n\nDetalle uno\nDetalle dos',
    url: `https://github.com/Equipo/proyecto/commit/${head}`,
  });
  await git(repo.local, ['remote', 'add', 'equipo', 'git@github.com:Otro/proyecto.git']);
  await git(repo.local, ['config', 'branch.main.remote', 'equipo']);
  assert.equal((await readHistoryCommitInfo(worktree, head)).url, `https://github.com/Otro/proyecto/commit/${head}`);
  await git(repo.local, ['remote', 'set-url', 'equipo', 'https://github.com.ejemplo.invalid/Otro/proyecto.git']);
  assert.equal((await readHistoryCommitInfo(worktree, head)).url, remote.url);
  await git(repo.local, ['remote', 'set-url', 'origin', 'https://gitlab.com/Equipo/proyecto.git']);
  assert.equal((await readHistoryCommitInfo(worktree, head)).url, undefined);
});

test('expone el commit pendiente y revierte el más reciente conservando el índice y el árbol', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;

  let worktree = await commitTarget(repo.local, 'Primer commit café\nDetalle', 'primero\n');
  assert.equal(worktree.push.ahead, 1);
  assert.equal(worktree.push.pendingCommit.message, 'Primer commit café\nDetalle');

  worktree = await commitTarget(repo.local, 'Segundo commit', 'segundo\n');
  assert.equal(worktree.push.ahead, 2);
  assert.equal(worktree.push.pendingCommit.message, 'Segundo commit');

  await writeFile(join(repo.local, 'otro.txt'), 'preparado\n');
  await git(repo.local, ['add', '--', 'otro.txt']);
  await writeFile(join(repo.local, 'otro.txt'), 'preparado y pendiente\n');
  await writeFile(join(repo.local, 'nuevo.txt'), 'sin seguimiento\n');
  worktree = await openWorktree(repo.local);
  const stagedTreeBefore = await git(repo.local, ['write-tree']);
  const stagedDiffBefore = await git(repo.local, ['diff', '--cached', '--', 'otro.txt']);
  const unstagedDiffBefore = await git(repo.local, ['diff', '--', 'otro.txt']);

  const result = await revertPendingCommit(worktree, selectionFor(worktree));
  assert.equal(result.error, undefined);
  assert.equal(result.message, 'Segundo commit');

  worktree = await openWorktree(repo.local);
  assert.equal(worktree.push.ahead, 1);
  assert.equal(worktree.push.pendingCommit.message, 'Primer commit café\nDetalle');
  assert.equal(await git(repo.local, ['write-tree']), stagedTreeBefore);
  assert.equal(await git(repo.local, ['diff', '--cached', '--', 'otro.txt']), stagedDiffBefore);
  assert.equal(await git(repo.local, ['diff', '--', 'otro.txt']), unstagedDiffBefore);
  assert.ok(worktree.files.some(({ path, indexStatus, worktreeStatus }) =>
    path === 'objetivo.txt' && indexStatus === 'M' && !worktreeStatus));
  assert.ok(worktree.files.some(({ path, indexStatus, worktreeStatus }) =>
    path === 'otro.txt' && indexStatus === 'M' && worktreeStatus === 'M'));
  assert.ok(worktree.files.some(({ path, untracked }) => path === 'nuevo.txt' && untracked));

  const secondRevert = await revertPendingCommit(worktree, selectionFor(worktree));
  assert.equal(secondRevert.error, undefined);
  worktree = await openWorktree(repo.local);
  assert.equal(worktree.push.ahead, 0);
  assert.equal(worktree.push.pendingCommit, null);
  assert.ok(worktree.files.some(({ path, indexStatus }) => path === 'objetivo.txt' && indexStatus === 'M'));
});

test('rechaza revertir si HEAD cambió después de mostrar el aviso', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;

  const stale = await commitTarget(repo.local, 'Commit pendiente', 'pendiente\n');
  const selection = selectionFor(stale);
  await writeFile(join(repo.local, 'otro.txt'), 'commit externo\n');
  await git(repo.local, ['add', '--', 'otro.txt']);
  await git(repo.local, ['commit', '-m', 'Commit externo']);
  const headBefore = await git(repo.local, ['rev-parse', 'HEAD']);

  const result = await revertPendingCommit(stale, selection);
  assert.match(result.error, /cambió/i);
  assert.equal(await git(repo.local, ['rev-parse', 'HEAD']), headBefore);
});

test('quita el aviso al hacer push y rechaza después una reversión obsoleta', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;

  const pending = await commitTarget(repo.local, 'Commit para publicar', 'publicado\n');
  const selection = selectionFor(pending);
  const pushed = await pushBranch(pending);
  assert.equal(pushed.error, undefined);

  const refreshed = await openWorktree(repo.local);
  assert.equal(refreshed.push.ahead, 0);
  assert.equal(refreshed.push.pendingCommit, null);
  const headAfterPush = await git(repo.local, ['rev-parse', 'HEAD']);
  const revert = await revertPendingCommit(pending, selection);
  assert.match(revert.error, /cambió/i);
  assert.equal(await git(repo.local, ['rev-parse', 'HEAD']), headAfterPush);
});

test('publica solo el commit seleccionado y conserva el siguiente para otro push', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  await git(repo.local, ['switch', '-c', 'nueva']);
  const first = await commitTarget(repo.local, 'A', 'primero\n');
  const second = await commitTarget(repo.local, 'B', 'segundo\n');
  const remote = join(repo.root, 'remoto.git');

  assert.deepEqual(await pushBranch(first), { branch: 'nueva' });
  assert.equal(await git(remote, ['rev-parse', 'nueva']), first.head);
  assert.equal(await git(repo.local, ['rev-parse', '@{upstream}']), first.head);
  const pending = await openWorktree(repo.local);
  assert.equal(pending.push.ahead, 1);
  assert.equal(pending.push.pendingCommit.hash, second.head);
  assert.deepEqual(await pushBranch(pending), { branch: 'nueva' });
  assert.equal(await git(remote, ['rev-parse', 'nueva']), second.head);
});

test('fetch detecta commits remotos nuevos y bloquea el push de una rama atrasada', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  const pending = await commitTarget(repo.local, 'Commit local', 'local\n');
  const remote = join(repo.root, 'remoto.git');
  const other = join(repo.root, 'segundo-clon');
  await git(repo.root, ['clone', '--branch', 'main', remote, other]);
  await writeFile(join(other, 'otro.txt'), 'remoto\n');
  await git(other, ['add', '--', 'otro.txt']);
  await git(other, ['-c', 'user.name=Visor Git', '-c', 'user.email=visor@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-m', 'Commit remoto']);
  await git(other, ['push', 'origin', 'main']);

  const fetched = await fetchBranch(pending);
  assert.equal(fetched.error, undefined);
  assert.equal(fetched.push.behind, 1);
  assert.equal(fetched.push.ahead, 1);
  const pulled = await fetchAndPullWorktree(pending);
  assert.match(pulled.error, /divergieron/);
  const result = await pushBranch(pending);
  assert.match(result.error, /Push detenido.*1 commit remoto pendiente/);
  assert.equal(await git(remote, ['rev-parse', 'main']), await git(other, ['rev-parse', 'HEAD']));
  assert.equal(await git(repo.local, ['rev-parse', 'HEAD']), pending.head);
});

test('Fetch / Pull guarda cambios, hace fast-forward y restaura índice y árbol de trabajo', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  const local = repo.local;
  const publisher = join(repo.root, 'publicador');
  await writeFile(join(local, 'otro.txt'), 'base\nlinea dos\nbase remota\n');
  await git(local, ['add', '--', 'otro.txt']);
  await git(local, ['-c', 'user.name=Visor Git', '-c', 'user.email=visor@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-m', 'Base para restaurar cambios']);
  await git(local, ['push', 'origin', 'main']);
  await git(repo.root, ['clone', '--branch', 'main', join(repo.root, 'remoto.git'), publisher]);
  await writeFile(join(publisher, 'otro.txt'), 'base\nlinea dos\nremoto\n');
  await git(publisher, ['add', '--', 'otro.txt']);
  await git(publisher, ['-c', 'user.name=Visor Git', '-c', 'user.email=visor@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-m', 'Avance remoto']);
  await git(publisher, ['push', 'origin', 'main']);

  await writeFile(join(local, 'otro.txt'), 'local\nlinea dos\nbase remota\n');
  await writeFile(join(local, 'objetivo.txt'), 'preparado\n');
  await git(local, ['add', '--', 'objetivo.txt']);
  await writeFile(join(local, 'objetivo.txt'), 'preparado y pendiente\n');
  await writeFile(join(local, 'nuevo.txt'), 'sin seguimiento\n');
  const worktree = await openWorktree(local);
  let blockedFiles;
  const result = await fetchAndPullWorktree(worktree, {
    confirmStash: async ({ files }) => {
      blockedFiles = files;
      return true;
    },
  });

  assert.deepEqual(blockedFiles, ['otro.txt']);
  assert.equal(result.error, undefined);
  assert.equal(result.branch, 'main');
  const refreshed = await openWorktree(local);
  assert.equal(refreshed.push.behind, 0);
  assert.equal(refreshed.head, await git(publisher, ['rev-parse', 'HEAD']));
  assert.equal(await git(local, ['diff', '--cached', '--', 'objetivo.txt']).then((diff) => diff.includes('+preparado')), true);
  assert.equal(await git(local, ['diff', '--', 'objetivo.txt']).then((diff) => diff.includes('+preparado y pendiente')), true);
  assert.equal(await git(local, ['diff', '--', 'otro.txt']).then((diff) => diff.includes('+local')), true);
  assert.equal(await git(local, ['show', 'HEAD:otro.txt']), 'base\nlinea dos\nremoto');
  assert.equal(await git(local, ['ls-files', '--others', '--exclude-standard']), 'nuevo.txt');
  assert.equal(await git(local, ['stash', 'list', '--format=%gs']).then((list) => list.includes('Visor Git Fetch-Pull')), false);
});

test('cancelar el stash conserva cambios locales y solo completa el fetch', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  const publisher = join(repo.root, 'publicador');
  const remote = join(repo.root, 'remoto.git');
  await git(repo.root, ['clone', '--branch', 'main', remote, publisher]);
  await writeFile(join(publisher, 'otro.txt'), 'remoto\n');
  await writeFile(join(publisher, 'nuevo.txt'), 'archivo remoto\n');
  await git(publisher, ['add', '--', 'otro.txt', 'nuevo.txt']);
  await git(publisher, ['-c', 'user.name=Visor Git', '-c', 'user.email=visor@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-m', 'Avance remoto']);
  await git(publisher, ['push', 'origin', 'main']);
  await writeFile(join(repo.local, 'otro.txt'), 'preparado\n');
  await git(repo.local, ['add', '--', 'otro.txt']);
  await writeFile(join(repo.local, 'otro.txt'), 'preparado y pendiente\n');
  await writeFile(join(repo.local, 'nuevo.txt'), 'sin seguimiento\n');
  const worktree = await openWorktree(repo.local);
  const stagedTreeBefore = await git(repo.local, ['write-tree']);
  const unstagedDiffBefore = await git(repo.local, ['diff', '--', 'otro.txt']);
  let blockedFiles;

  const result = await fetchAndPullWorktree(worktree, {
    confirmStash: async ({ files }) => { blockedFiles = files; return false; },
  });

  assert.deepEqual(blockedFiles, ['otro.txt', 'nuevo.txt']);
  assert.equal(result.cancelled, true);
  assert.equal(await git(repo.local, ['rev-parse', 'HEAD']), worktree.head);
  assert.equal(await git(repo.local, ['show', 'HEAD:otro.txt']), 'base');
  assert.equal(await git(repo.local, ['write-tree']), stagedTreeBefore);
  assert.equal(await git(repo.local, ['diff', '--', 'otro.txt']), unstagedDiffBefore);
  assert.equal((await readFile(join(repo.local, 'otro.txt'), 'utf8')).replace(/\r\n/g, '\n'), 'preparado y pendiente\n');
  assert.equal(await git(repo.local, ['ls-files', '--others', '--exclude-standard']), 'nuevo.txt');
  assert.equal(await git(repo.local, ['rev-parse', 'refs/remotes/origin/main']), await git(publisher, ['rev-parse', 'HEAD']));
  assert.equal(await git(repo.local, ['stash', 'list']), '');
});

test('conserva el stash y ofrece VS Code cuando los cambios restaurados entran en conflicto', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  const publisher = join(repo.root, 'publicador');
  await git(repo.root, ['clone', '--branch', 'main', join(repo.root, 'remoto.git'), publisher]);
  await writeFile(join(publisher, 'objetivo.txt'), 'remoto\n');
  await git(publisher, ['add', '--', 'objetivo.txt']);
  await git(publisher, ['-c', 'user.name=Visor Git', '-c', 'user.email=visor@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-m', 'Cambio remoto conflictivo']);
  await git(publisher, ['push', 'origin', 'main']);
  await writeFile(join(repo.local, 'objetivo.txt'), 'local\n');
  const worktree = await openWorktree(repo.local);
  let opened;

  const result = await fetchAndPullWorktree(worktree, {
    confirmStash: async () => true,
    onConflicts: async (details) => { opened = details; },
  });

  assert.match(result.error, /conflicto/i);
  assert.deepEqual(opened.files, ['objetivo.txt']);
  assert.equal(await git(repo.local, ['rev-parse', 'HEAD']), await git(publisher, ['rev-parse', 'HEAD']));
  assert.equal((await openWorktree(repo.local)).files.find(({ path }) => path === 'objetivo.txt').conflict, true);
  assert.equal(await git(repo.local, ['stash', 'list', '--format=%H']).then((list) => list.split('\n').includes(opened.stash)), true);
  assert.match(await git(repo.local, ['stash', 'list', '--format=%gs']), /Visor Git Fetch-Pull/);
});

test('ofrece resolver en VS Code cuando ya hay conflictos antes de hacer pull', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  const publisher = join(repo.root, 'publicador');
  await git(repo.root, ['clone', '--branch', 'main', join(repo.root, 'remoto.git'), publisher]);
  await writeFile(join(publisher, 'objetivo.txt'), 'remoto\n');
  await git(publisher, ['add', '--', 'objetivo.txt']);
  await git(publisher, ['-c', 'user.name=Visor Git', '-c', 'user.email=visor@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-m', 'Cambio remoto']);
  await git(publisher, ['push', 'origin', 'main']);

  await writeFile(join(repo.local, 'objetivo.txt'), 'local\n');
  await git(repo.local, ['add', '--', 'objetivo.txt']);
  await git(repo.local, ['-c', 'user.name=Visor Git', '-c', 'user.email=visor@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-m', 'Cambio local']);
  await git(repo.local, ['fetch', 'origin']);
  await assert.rejects(git(repo.local, ['merge', '--no-edit', 'origin/main']));
  const conflicted = await openWorktree(repo.local);
  assert.equal(conflicted.files.find(({ path }) => path === 'objetivo.txt').conflict, true);
  let opened;

  const result = await fetchAndPullWorktree(conflicted, {
    onConflicts: async (details) => { opened = details; },
  });

  assert.match(result.error, /conflictos existentes/i);
  assert.deepEqual(opened.files, ['objetivo.txt']);
  assert.equal(opened.stash, undefined);
  assert.equal((await openWorktree(repo.local)).files.find(({ path }) => path === 'objetivo.txt').conflict, true);
});

test('conserva el stash y ofrece VS Code si un archivo local sin seguimiento choca con uno remoto', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  const publisher = join(repo.root, 'publicador');
  await git(repo.root, ['clone', '--branch', 'main', join(repo.root, 'remoto.git'), publisher]);
  await writeFile(join(publisher, 'nuevo.txt'), 'remoto\n');
  await git(publisher, ['add', '--', 'nuevo.txt']);
  await git(publisher, ['-c', 'user.name=Visor Git', '-c', 'user.email=visor@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-m', 'Nuevo archivo remoto']);
  await git(publisher, ['push', 'origin', 'main']);
  await writeFile(join(repo.local, 'nuevo.txt'), 'local\n');
  const worktree = await openWorktree(repo.local);
  let opened;

  const result = await fetchAndPullWorktree(worktree, {
    confirmStash: async () => true,
    onConflicts: async (details) => { opened = details; },
  });

  assert.match(result.error, /conflicto/i);
  assert.deepEqual(opened.files, ['nuevo.txt']);
  assert.equal(await git(repo.local, ['rev-parse', 'HEAD']), await git(publisher, ['rev-parse', 'HEAD']));
  assert.equal(await git(repo.local, ['show', 'HEAD:nuevo.txt']), 'remoto');
  assert.equal(await git(repo.local, ['stash', 'list', '--format=%H']).then((list) => list.split('\n').includes(opened.stash)), true);
  assert.match(await git(repo.local, ['stash', 'list', '--format=%gs']), /Visor Git Fetch-Pull/);
});

test('permite confirmar el contenido resuelto y hacer push después del conflicto de stash', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  const publisher = join(repo.root, 'publicador');
  await git(repo.root, ['clone', '--branch', 'main', join(repo.root, 'remoto.git'), publisher]);
  await writeFile(join(publisher, 'objetivo.txt'), 'remoto\n');
  await git(publisher, ['add', '--', 'objetivo.txt']);
  await git(publisher, ['-c', 'user.name=Visor Git', '-c', 'user.email=visor@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-m', 'Cambio remoto']);
  await git(publisher, ['push', 'origin', 'main']);
  await writeFile(join(repo.local, 'objetivo.txt'), 'local\n');
  const beforePull = await openWorktree(repo.local);
  const pulled = await fetchAndPullWorktree(beforePull, {
    confirmStash: async () => true,
    onConflicts: async () => {},
  });
  assert.match(pulled.error, /conflicto/i);

  await writeFile(join(repo.local, 'objetivo.txt'), 'contenido combinado\n');
  const resolved = await openWorktree(repo.local);
  const conflict = resolved.files.find(({ path }) => path === 'objetivo.txt');
  assert.equal(conflict.conflict, true);
  assert.match((await commitFiles(resolved, [conflict.id], 'Resolver conflicto')).error, /confirma/i);

  const committed = await commitFiles(resolved, [conflict.id], 'Resolver conflicto', [conflict.id]);
  assert.equal(committed.error, undefined);
  let refreshed = await openWorktree(repo.local);
  assert.equal(refreshed.files.some(({ conflict: isConflict }) => isConflict), false);
  assert.equal(refreshed.push.ahead, 1);
  assert.equal(await git(repo.local, ['show', 'HEAD:objetivo.txt']), 'contenido combinado');
  assert.equal(await git(repo.local, ['rev-parse', 'HEAD^']), await git(publisher, ['rev-parse', 'HEAD']));

  const pushed = await pushBranch(refreshed);
  assert.equal(pushed.error, undefined);
  refreshed = await openWorktree(repo.local);
  assert.equal(refreshed.push.ahead, 0);
  assert.equal(await git(join(repo.root, 'remoto.git'), ['rev-parse', 'refs/heads/main']), refreshed.head);
  assert.match(await git(repo.local, ['stash', 'list', '--format=%gs']), /Visor Git Fetch-Pull/);
});

test('restaura el stash si el pull deja de poder avanzar rápidamente', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  const publisher = join(repo.root, 'publicador');
  await git(repo.root, ['clone', '--branch', 'main', join(repo.root, 'remoto.git'), publisher]);
  await writeFile(join(publisher, 'otro.txt'), 'base\nremoto\n');
  await git(publisher, ['add', '--', 'otro.txt']);
  await git(publisher, ['-c', 'user.name=Visor Git', '-c', 'user.email=visor@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-m', 'Avance remoto']);
  await git(publisher, ['push', 'origin', 'main']);
  await writeFile(join(repo.local, 'otro.txt'), 'local\n');
  const worktree = await openWorktree(repo.local);
  let localCommit;

  const result = await fetchAndPullWorktree(worktree, {
    confirmStash: async () => {
      await writeFile(join(repo.local, 'objetivo.txt'), 'commit local\n');
      await git(repo.local, ['add', '--', 'objetivo.txt']);
      await git(repo.local, ['-c', 'user.name=Visor Git', '-c', 'user.email=visor@example.test',
        '-c', 'commit.gpgsign=false', 'commit', '-m', 'Commit local durante la confirmación']);
      localCommit = await git(repo.local, ['rev-parse', 'HEAD']);
      return true;
    },
  });

  assert.match(result.error, /divergieron/);
  assert.equal(await git(repo.local, ['rev-parse', 'HEAD']), localCommit);
  assert.equal((await readFile(join(repo.local, 'otro.txt'), 'utf8')).replace(/\r\n/g, '\n'), 'local\n');
  assert.equal(await git(repo.local, ['stash', 'list']), '');
});

test('el fetch manual trae otras ramas y etiquetas incluso con HEAD separado', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  const remote = join(repo.root, 'remoto.git');
  const head = await git(repo.local, ['rev-parse', 'HEAD']);
  await git(remote, ['update-ref', 'refs/heads/otra-rama', head]);
  await git(remote, ['update-ref', 'refs/tags/v1', head]);
  await git(repo.local, ['checkout', '--detach']);
  const worktree = await openWorktree(repo.local);
  assert.equal(worktree.push, null);
  const refreshed = await fetchWorktree(worktree);
  assert.equal(refreshed.error, undefined);
  assert.equal(refreshed.head, head);
  assert.equal(await git(repo.local, ['rev-parse', 'refs/remotes/origin/otra-rama']), head);
  assert.equal(await git(repo.local, ['rev-parse', 'refs/tags/v1']), head);
});

test('revierte el primer commit de una rama publicada como pendiente y conserva sus archivos preparados', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'visorgit-pending-root-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  try {
    await git(root, ['--version']);
  } catch (error) {
    if (error.code === 'ENOENT') {
      t.skip('Git no está instalado en este entorno.');
      return;
    }
    throw error;
  }

  const remote = join(root, 'remoto.git');
  const local = join(root, 'repositorio');
  await git(root, ['init', '--bare', remote]);
  await mkdir(local);
  await git(local, ['init', '-b', 'main']);
  await git(local, ['config', 'user.name', 'Visor Git']);
  await git(local, ['config', 'user.email', 'visor@example.test']);
  await git(local, ['config', 'commit.gpgsign', 'false']);
  await git(local, ['remote', 'add', 'origin', remote]);
  await writeFile(join(local, 'inicial.txt'), 'inicial\n');
  await git(local, ['add', '--', 'inicial.txt']);
  await git(local, ['commit', '-m', 'Primer commit']);

  let worktree = await openWorktree(local);
  assert.equal(worktree.push.publish, true);
  const stagedTreeBefore = await git(local, ['write-tree']);
  const result = await revertPendingCommit(worktree, selectionFor(worktree));
  assert.equal(result.error, undefined);

  worktree = await openWorktree(local);
  assert.equal(worktree.head, null);
  assert.equal(worktree.push, null);
  assert.equal(await git(local, ['write-tree']), stagedTreeBefore);
  assert.ok(worktree.files.some(({ path, indexStatus }) => path === 'inicial.txt' && indexStatus === 'A'));
});
