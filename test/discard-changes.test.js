const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { parseStatus } = require('../src/git-status');
const { canDiscard, discardChanges, openWorktree, readDiff } = require('../src/worktree');

test('el descarte solo se ofrece para archivos individuales que se pueden restaurar o eliminar', () => {
  const head = 'a'.repeat(40);
  const tracked = `N... 100644 100644 100644 ${head} ${head}`;
  const records = [
    `# branch.oid ${head}`,
    '# branch.head prueba',
    `1 MM ${tracked} modificado.txt`,
    `1 .D ${tracked} eliminado.txt`,
    `1 .A ${tracked} intento.txt`,
    `1 D. N... 160000 000000 000000 ${head} ${head} submodulo`,
    `2 R. ${tracked} R100 destino.txt`,
    'origen.txt',
    '? nuevo.txt',
    '',
  ];
  const worktree = parseStatus(Buffer.from(records.join('\0')));

  assert.deepEqual(worktree.files.filter((file) => canDiscard(worktree, file)).map(({ path }) => path), [
    'modificado.txt',
    'eliminado.txt',
    'nuevo.txt',
  ]);
});

test('lee y descarta cambios con Git local y conserva los archivos fuera del worktree', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'visorgit-discard-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const linux = process.platform === 'linux';
  const repo = join(root, linux ? 'repo café\\local ' : 'repo café local');
  const untracked = linux ? 'a: café\\nuevo.txt' : 'archivo café nuevo.txt';
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', windowsHide: true });
  await mkdir(repo);
  git('init', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  await writeFile(join(repo, 'seguido.txt'), 'base\n');
  git('add', '--', 'seguido.txt');
  git('-c', 'user.name=Visor Git', '-c', 'user.email=visor@example.test', '-c', 'commit.gpgsign=false', 'commit', '-m', 'base');

  await writeFile(join(repo, 'seguido.txt'), 'preparado\n');
  git('add', '--', 'seguido.txt');
  await writeFile(join(repo, 'seguido.txt'), 'pendiente\n');
  await writeFile(join(repo, untracked), 'sin seguimiento\n');
  const worktree = await openWorktree(repo);
  assert.equal(worktree.error, undefined);
  assert.equal(worktree.nativePath, repo);
  const changed = worktree.files.find(({ path }) => path === 'seguido.txt');
  const added = worktree.files.find(({ path }) => path === untracked);
  assert.deepEqual(changed.views, ['staged', 'unstaged']);
  for (const [file, view] of [[changed, 'staged'], [changed, 'unstaged'], [added, 'untracked']]) {
    const diff = await readDiff(worktree, file, view);
    assert.equal(diff.error, undefined);
    assert.ok(diff.hunks.length);
  }
  assert.deepEqual(await discardChanges(worktree, changed), {});
  assert.equal(await readFile(join(repo, 'seguido.txt'), 'utf8'), 'base\n');
  assert.equal(git('diff', '--cached', '--', 'seguido.txt'), '');
  assert.deepEqual(await discardChanges(worktree, added), {});
  await assert.rejects(readFile(join(repo, untracked)), { code: 'ENOENT' });

  if (linux) {
    const directory = join(repo, 'carpeta');
    const outside = join(root, 'fuera');
    await mkdir(directory);
    await mkdir(outside);
    await writeFile(join(directory, 'archivo.txt'), 'dentro');
    await writeFile(join(outside, 'archivo.txt'), 'fuera');
    const before = await openWorktree(repo);
    const nested = before.files.find(({ path }) => path === 'carpeta/archivo.txt');
    assert.ok(nested);
    await rename(directory, join(root, 'carpeta-original'));
    await symlink(outside, directory);
    assert.match((await discardChanges(before, nested)).error, /enlace/);
    assert.equal(await readFile(join(outside, 'archivo.txt'), 'utf8'), 'fuera');
  }
});
