const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { mkdtemp, mkdir, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { promisify } = require('node:util');
const { test } = require('node:test');
const { openWorktree, commitFiles, fetchBranch, pushBranch, revertPendingCommit } = require('../src/worktree');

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
  const result = await pushBranch(pending);
  assert.match(result.error, /Push detenido.*1 commit remoto pendiente/);
  assert.equal(await git(remote, ['rev-parse', 'main']), await git(other, ['rev-parse', 'HEAD']));
  assert.equal(await git(repo.local, ['rev-parse', 'HEAD']), pending.head);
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
