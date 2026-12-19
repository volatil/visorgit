const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { mkdir, mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { promisify } = require('node:util');
const { test } = require('node:test');
const { openWorktree, readBranches, renameWorktreeBranch, prepareBranchDeletion, deleteWorktreeBranch: executeBranchDeletion } = require('../src/worktree');

async function deleteWorktreeBranch(worktree, selection) {
  const prepared = await prepareBranchDeletion(worktree, selection);
  return prepared.error ? prepared : executeBranchDeletion(worktree, selection, prepared.targets);
}

const exec = promisify(execFile);

async function git(directory, args) {
  return (await exec('git', ['-C', directory, ...args], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15_000,
  })).stdout.trimEnd();
}

async function wslRun(args) {
  return exec('wsl.exe', ['-d', 'Ubuntu', '--exec', ...args], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30_000,
  });
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'visorgit-branches-'));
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
  await writeFile(join(local, 'archivo.txt'), 'base\n');
  await git(local, ['add', '--', 'archivo.txt']);
  await git(local, ['commit', '-m', 'base']);
  await git(local, ['remote', 'add', 'origin', remote]);
  await git(local, ['push', '--set-upstream', 'origin', 'main']);
  await git(remote, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
  return { root, remote, local };
}

async function selectionFor(repo, name, kind = 'local') {
  const worktree = await openWorktree(repo.local);
  assert.equal(worktree.error, undefined);
  const { branches } = await readBranches(worktree);
  const branch = branches.find((item) => item.name === name && item.kind === kind);
  assert.ok(branch, `${kind} ${name} debe estar disponible`);
  return {
    path: worktree.path,
    oldName: branch.name,
    name: branch.name,
    kind,
    expectedHash: branch.hash,
    currentBranch: worktree.branch,
    currentHead: worktree.head,
    gitExe: worktree.gitExe ?? '',
  };
}

test('renombra una rama local actual sin modificar la rama del remoto', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  const worktree = await openWorktree(repo.local);
  const selection = await selectionFor(repo, 'main');
  const result = await renameWorktreeBranch(worktree, { ...selection, newName: 'navidad/nueva' });
  assert.equal(result.error, undefined);
  assert.equal(result.worktree.branch, 'navidad/nueva');
  assert.equal(await git(repo.local, ['rev-parse', 'HEAD']), selection.expectedHash);
  assert.equal(await git(repo.remote, ['rev-parse', 'refs/heads/main']), selection.expectedHash);
  assert.equal(await git(repo.local, ['show-ref', '--verify', '--quiet', 'refs/heads/main']).then(() => true, () => false), false);
});

test('rechaza nombres locales inválidos o duplicados al renombrar', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  await git(repo.local, ['branch', 'ya-existe']);
  const selection = await selectionFor(repo, 'main');
  const worktree = await openWorktree(repo.local);
  assert.match((await renameWorktreeBranch(worktree, { ...selection, newName: 'rama..invalida' })).error, /no es válido/);
  assert.match((await renameWorktreeBranch(worktree, { ...selection, newName: 'ya-existe' })).error, /Ya existe/);
  assert.equal(await git(repo.local, ['branch', '--show-current']), 'main');
});

test('no fuerza la eliminación local de una rama con commits no integrados', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  await git(repo.local, ['switch', '-c', 'experimento']);
  await writeFile(join(repo.local, 'archivo.txt'), 'cambio sin integrar\n');
  await git(repo.local, ['add', 'archivo.txt']);
  await git(repo.local, ['commit', '-m', 'sin integrar']);
  await git(repo.local, ['switch', 'main']);
  const worktree = await openWorktree(repo.local);
  const selection = await selectionFor(repo, 'experimento');
  const result = await deleteWorktreeBranch(worktree, selection);
  assert.match(result.error, /integrada/);
  assert.equal(await git(repo.local, ['show-ref', '--verify', '--quiet', 'refs/heads/experimento']).then(() => true, () => false), true);
});

test('elimina la rama local y la remota del mismo nombre', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  await git(repo.local, ['branch', 'feature/local']);
  await git(repo.local, ['push', 'origin', 'main:refs/heads/feature/local']);
  await git(repo.local, ['fetch', 'origin']);
  const selection = await selectionFor(repo, 'feature/local');
  const result = await deleteWorktreeBranch(await openWorktree(repo.local), selection);
  assert.equal(result.error, undefined);
  const localRefs = await git(repo.local, ['for-each-ref', '--format=%(refname)', 'refs/heads']);
  const remoteRefs = await git(repo.remote, ['for-each-ref', '--format=%(refname)', 'refs/heads']);
  assert.doesNotMatch(localRefs, /refs\/heads\/feature\/local$/m);
  assert.doesNotMatch(remoteRefs, /refs\/heads\/feature\/local$/m);
});

test('renombra una rama remota de forma atómica y actualiza las referencias locales', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  await git(repo.local, ['push', 'origin', 'main:refs/heads/feature/vieja']);
  await git(repo.local, ['fetch', 'origin']);
  await git(repo.local, ['branch', '--track', 'local-vieja', 'origin/feature/vieja']);
  const selection = await selectionFor(repo, 'origin/feature/vieja', 'remote');
  const result = await renameWorktreeBranch(await openWorktree(repo.local), { ...selection, newName: 'feature/nueva' });
  assert.equal(result.error, undefined);
  const remoteRefs = await git(repo.local, ['ls-remote', '--heads', 'origin']);
  assert.match(remoteRefs, /refs\/heads\/feature\/nueva$/m);
  assert.doesNotMatch(remoteRefs, /refs\/heads\/feature\/vieja$/m);
  const localRefs = await git(repo.local, ['for-each-ref', '--format=%(refname)', 'refs/remotes/origin/feature']);
  assert.match(localRefs, /refs\/remotes\/origin\/feature\/nueva/);
  assert.doesNotMatch(localRefs, /refs\/remotes\/origin\/feature\/vieja/);
  assert.equal(await git(repo.local, ['config', 'branch.local-vieja.merge']), 'refs/heads/feature/vieja');
  assert.equal(await git(repo.local, ['show-ref', '--verify', '--quiet', 'refs/heads/local-vieja']).then(() => true, () => false), true);
  assert.equal(result.worktree.branch, 'main');
});

test('elimina una rama remota del servidor y de la referencia local', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  await git(repo.local, ['push', 'origin', 'main:refs/heads/feature/eliminar']);
  await git(repo.local, ['fetch', 'origin']);
  await git(repo.local, ['branch', '--track', 'local-eliminar', 'origin/feature/eliminar']);
  const selection = await selectionFor(repo, 'origin/feature/eliminar', 'remote');
  const result = await deleteWorktreeBranch(await openWorktree(repo.local), selection);
  assert.equal(result.error, undefined);
  const remoteRefs = await git(repo.local, ['ls-remote', '--heads', 'origin']);
  assert.doesNotMatch(remoteRefs, /refs\/heads\/feature\/eliminar$/m);
  const localRefs = await git(repo.local, ['for-each-ref', '--format=%(refname)', 'refs/remotes/origin/feature']);
  assert.doesNotMatch(localRefs, /refs\/remotes\/origin\/feature\/eliminar/);
  assert.equal(await git(repo.local, ['show-ref', '--verify', '--quiet', 'refs/heads/local-eliminar']).then(() => true, () => false), false);
});

test('bloquea renombrar o eliminar la rama predeterminada remota', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  await git(repo.local, ['fetch', 'origin']);
  const selection = await selectionFor(repo, 'origin/main', 'remote');
  const worktree = await openWorktree(repo.local);
  assert.match((await renameWorktreeBranch(worktree, { ...selection, newName: 'principal' })).error, /predeterminada/);
  assert.match((await deleteWorktreeBranch(worktree, selection)).error, /predeterminada/);
  assert.match(await git(repo.remote, ['for-each-ref', '--format=%(refname)', 'refs/heads']), /refs\/heads\/main/);
});

test('rechaza el renombrado remoto si ya existe la rama de destino', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  await git(repo.local, ['push', 'origin', 'main:refs/heads/feature/vieja']);
  await git(repo.local, ['push', 'origin', 'main:refs/heads/feature/existente']);
  await git(repo.local, ['fetch', 'origin']);
  const selection = await selectionFor(repo, 'origin/feature/vieja', 'remote');
  const result = await renameWorktreeBranch(await openWorktree(repo.local), { ...selection, newName: 'feature/existente' });
  assert.match(result.error, /Ya existe/);
  const remoteRefs = await git(repo.local, ['ls-remote', '--heads', 'origin']);
  assert.match(remoteRefs, /refs\/heads\/feature\/vieja$/m);
  assert.match(remoteRefs, /refs\/heads\/feature\/existente$/m);
});

test('rechaza mutar una referencia remota cuyo SHA cambió desde que se abrió el menú', async (t) => {
  const repo = await fixture(t);
  if (!repo) return;
  await git(repo.local, ['push', 'origin', 'main:refs/heads/feature/vieja']);
  await git(repo.local, ['fetch', 'origin']);
  const selection = await selectionFor(repo, 'origin/feature/vieja', 'remote');
  await writeFile(join(repo.local, 'archivo.txt'), 'nuevo contenido\n');
  await git(repo.local, ['add', 'archivo.txt']);
  await git(repo.local, ['commit', '-m', 'avanza remoto']);
  await git(repo.local, ['push', 'origin', 'HEAD:refs/heads/feature/vieja']);

  const result = await deleteWorktreeBranch(await openWorktree(repo.local), selection);
  assert.match(result.error, /cambió/);
  assert.match(await git(repo.local, ['ls-remote', '--heads', 'origin']), /refs\/heads\/feature\/vieja$/m);
});

test('renombra ramas remotas usando Git de Ubuntu desde Windows WSL', { skip: process.platform !== 'win32' }, async (t) => {
  const id = randomUUID();
  const worktreePath = `/tmp/visorgit-branch-adapter-${id}`;
  const remotePath = `${worktreePath}-remote.git`;
  try {
    await wslRun(['git', '--version']);
  } catch {
    t.skip('Ubuntu WSL o Git de Ubuntu no están disponibles en este entorno.');
    return;
  }
  t.after(async () => {
    try {
      await wslRun(['bash', '-lc', `rm -rf -- '${worktreePath}' '${remotePath}'`]);
    } catch {}
  });

  await wslRun(['bash', '-lc', [
    `git init --bare '${remotePath}'`,
    `git init -b main '${worktreePath}'`,
    `git -C '${worktreePath}' config user.name 'Visor Git'`,
    `git -C '${worktreePath}' config user.email 'visor@example.test'`,
    `git -C '${worktreePath}' config commit.gpgsign false`,
    `printf 'base\\n' > '${worktreePath}/archivo.txt'`,
    `git -C '${worktreePath}' add -- archivo.txt`,
    `git -C '${worktreePath}' commit -m base`,
    `git -C '${worktreePath}' remote add origin '${remotePath}'`,
    `git -C '${worktreePath}' push --set-upstream origin main`,
    `git --git-dir='${remotePath}' symbolic-ref HEAD refs/heads/main`,
    `git -C '${worktreePath}' push origin main:refs/heads/feature/vieja`,
    `git -C '${worktreePath}' fetch origin`,
  ].join(' && ')]);

  const worktree = await openWorktree(worktreePath);
  assert.equal(worktree.error, undefined);
  const { branches } = await readBranches(worktree);
  const branch = branches.find(({ name, kind }) => name === 'origin/feature/vieja' && kind === 'remote');
  assert.ok(branch);
  const result = await renameWorktreeBranch(worktree, {
    path: worktree.path,
    name: branch.name,
    oldName: branch.name,
    kind: branch.kind,
    expectedHash: branch.hash,
    currentBranch: worktree.branch,
    currentHead: worktree.head,
    gitExe: worktree.gitExe ?? '',
    newName: 'feature/nueva',
  });
  assert.equal(result.error, undefined);
  const refs = (await wslRun(['git', '--git-dir', remotePath, 'for-each-ref', '--format=%(refname)', 'refs/heads'])).stdout;
  assert.match(refs, /refs\/heads\/feature\/nueva$/m);
  assert.doesNotMatch(refs, /refs\/heads\/feature\/vieja$/m);

  await wslRun(['bash', '-lc', `git -C '${worktreePath}' push origin main:refs/heads/feature/eliminar && git -C '${worktreePath}' fetch origin`]);
  const refreshed = await openWorktree(worktreePath);
  const remoteBranch = (await readBranches(refreshed)).branches.find(({ name, kind }) =>
    name === 'origin/feature/eliminar' && kind === 'remote');
  assert.ok(remoteBranch);
  const deleted = await deleteWorktreeBranch(refreshed, {
    path: refreshed.path,
    name: remoteBranch.name,
    oldName: remoteBranch.name,
    kind: remoteBranch.kind,
    expectedHash: remoteBranch.hash,
    currentBranch: refreshed.branch,
    currentHead: refreshed.head,
    gitExe: refreshed.gitExe ?? '',
  });
  assert.equal(deleted.error, undefined);
  const updatedRefs = (await wslRun(['git', '--git-dir', remotePath, 'for-each-ref', '--format=%(refname)', 'refs/heads'])).stdout;
  assert.doesNotMatch(updatedRefs, /refs\/heads\/feature\/eliminar$/m);
});
