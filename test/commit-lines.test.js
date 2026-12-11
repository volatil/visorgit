const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { commitLines, openWorktree, readDiff } = require('../src/worktree');

test('confirma una línea y deja intactos los demás cambios y el archivo preparado', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'visorgit-commit-lines-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', windowsHide: true });
  const source = 'cambios café.txt';
  const pending = 'arriba\nprimera\nsegunda\nabajo\n';
  git('init', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  git('config', 'user.name', 'Visor Git');
  git('config', 'user.email', 'visor@example.test');
  git('config', 'commit.gpgsign', 'false');
  await writeFile(join(root, source), 'arriba\nabajo\n');
  await writeFile(join(root, 'otro.txt'), 'base\n');
  git('add', '.');
  git('commit', '-m', 'Base');
  await writeFile(join(root, source), pending);
  await writeFile(join(root, 'otro.txt'), 'preparado\n');
  git('add', 'otro.txt');

  const worktree = await openWorktree(root);
  const file = worktree.files.find(({ path }) => path === source);
  const diff = await readDiff(worktree, file, 'unstaged');
  assert.equal(diff.selectable, true);
  const selection = { id: file.id, lines: ['+3'], fingerprint: diff.fingerprint };
  assert.deepEqual(await commitLines(worktree, selection, 'Selección'), { branch: 'main' });
  assert.equal(git('show', `HEAD:${source}`), 'arriba\nsegunda\nabajo\n');
  assert.equal(git('show', `:${source}`), 'arriba\nsegunda\nabajo\n');
  assert.equal(await readFile(join(root, source), 'utf8'), pending);
  assert.equal(git('show', ':otro.txt'), 'preparado\n');
  assert.equal(git('show', 'HEAD:otro.txt'), 'base\n');

  const refreshed = await openWorktree(root);
  assert.match((await commitLines(refreshed, selection, 'Obsoleto')).error, /cambió/);

  await writeFile(join(root, source), 'primera\nsegunda\nabajo\n');
  const withDeletion = await openWorktree(root);
  const newDiff = await readDiff(withDeletion, withDeletion.files.find(({ id }) => id === file.id), 'unstaged');
  assert.deepEqual(await commitLines(withDeletion, { ...selection, lines: ['-1'], fingerprint: newDiff.fingerprint },
    'Eliminar una línea'), { branch: 'main' });
  assert.equal(git('show', `HEAD:${source}`), 'segunda\nabajo\n');
  assert.equal(await readFile(join(root, source), 'utf8'), 'primera\nsegunda\nabajo\n');
  assert.equal(git('show', ':otro.txt'), 'preparado\n');
});
