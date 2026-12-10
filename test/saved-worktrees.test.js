const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const {
  addSavedWorktree,
  loadSavedWorktrees,
  normalizeSavedWorktrees,
  removeSavedWorktree,
  renameSavedWorktree,
  saveWorktrees,
} = require('../src/saved-worktrees');

test('normaliza rutas guardadas antiguas y registros con nombre', () => {
  assert.deepEqual(normalizeSavedWorktrees([
    '/home/paulo/repo/tag_navidad/',
    { path: '/home/paulo/otro/tag_navidad', name: '  Buscalibre  ' },
    { path: '/home/paulo/otro/tag_navidad', name: 'duplicado' },
    { path: 'C:\\repo' },
  ]), [
    { path: '/home/paulo/repo/tag_navidad', name: null },
    { path: '/home/paulo/otro/tag_navidad', name: 'Buscalibre' },
  ]);
});

test('reabrir conserva nombre, renombrar solo cambia la etiqueta y se puede restablecer', () => {
  const initial = normalizeSavedWorktrees([
    { path: '/home/paulo/repo/tag_navidad', name: 'Navidad Buscalibre' },
    '/home/paulo/otro/tag_navidad',
  ]);
  const reopened = addSavedWorktree(initial, '/home/paulo/repo/tag_navidad/');
  assert.deepEqual(reopened[0], { path: '/home/paulo/repo/tag_navidad', name: 'Navidad Buscalibre' });
  assert.deepEqual(reopened[1], initial[1]);

  const renamed = renameSavedWorktree(reopened, '/home/paulo/otro/tag_navidad', ' Tag Navidad ');
  assert.deepEqual(renamed[1], { path: '/home/paulo/otro/tag_navidad', name: 'Tag Navidad' });
  assert.equal(renamed[0].path, '/home/paulo/repo/tag_navidad');
  assert.equal(renameSavedWorktree(renamed, '/home/paulo/otro/tag_navidad', '')[1].name, null);
  assert.equal(renameSavedWorktree(renamed, '/home/paulo/no-guardado', 'nombre'), undefined);

  assert.deepEqual(removeSavedWorktree(renamed, '/home/paulo/repo/tag_navidad'), [renamed[1]]);
});

test('migra la lista anterior y conserva rutas y orden', async (context) => {
  const directory = await mkdtemp(join(tmpdir(), 'visorgit-saved-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const filePath = join(directory, 'saved-worktrees.json');
  const legacyPaths = ['/home/paulo/repo/tag_navidad', '/home/paulo/repo/reforestacion'];
  await writeFile(filePath, JSON.stringify({ version: 1, repositories: legacyPaths }));

  const worktrees = await loadSavedWorktrees(filePath);
  assert.deepEqual(worktrees, legacyPaths.map((path) => ({ path, name: null })));
  const migrated = JSON.parse(await readFile(filePath, 'utf8'));
  assert.equal(migrated.version, 2);
  assert.deepEqual(migrated.repositories, worktrees);
});

test('guarda los nombres personalizados para la próxima apertura', async (context) => {
  const directory = await mkdtemp(join(tmpdir(), 'visorgit-saved-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const filePath = join(directory, 'saved-worktrees.json');
  const worktrees = normalizeSavedWorktrees([
    { path: '/home/paulo/repo/tag_navidad', name: 'Navidad frontend' },
    '/home/paulo/bladmin/tag_navidad',
  ]);

  await saveWorktrees(filePath, worktrees);
  assert.deepEqual(await loadSavedWorktrees(filePath), worktrees);

  const reset = renameSavedWorktree(worktrees, '/home/paulo/repo/tag_navidad', '');
  await saveWorktrees(filePath, reset);
  assert.deepEqual(await loadSavedWorktrees(filePath), reset);
});
