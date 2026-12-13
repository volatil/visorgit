const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtemp, rm, unlink, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { openWorktree, readDiff } = require('../src/worktree');

test('muestra la imagen nueva y distingue el contenido preparado de los cambios pendientes', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'visorgit-preview-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { windowsHide: true });
  git('init', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  const name = 'imagen café.SVG';
  const path = join(root, name);
  const original = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>');
  const updated = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"/>');
  await writeFile(path, original);

  let repo = await openWorktree(root);
  let file = repo.files.find(({ path }) => path === name);
  const added = await readDiff(repo, file, 'untracked');
  assert.deepEqual(added.image, { type: 'image/svg+xml', bytes: original });
  assert.deepEqual(await readDiff(repo, file, 'untracked', true), { fingerprint: added.fingerprint });
  await writeFile(path, updated);
  assert.notEqual((await readDiff(repo, file, 'untracked', true)).fingerprint, added.fingerprint);

  git('add', '--', name);
  await writeFile(path, original);
  repo = await openWorktree(root);
  file = repo.files.find(({ path }) => path === name);
  assert.deepEqual((await readDiff(repo, file, 'staged')).image.bytes, updated);
  assert.deepEqual((await readDiff(repo, file, 'unstaged')).image.bytes, original);

  await unlink(path);
  repo = await openWorktree(root);
  file = repo.files.find(({ path }) => path === name);
  assert.equal((await readDiff(repo, file, 'unstaged')).image, undefined);
  assert.deepEqual((await readDiff(repo, file, 'staged')).image.bytes, updated);
});
