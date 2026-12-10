const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const {
  addSavedWorktree,
  findSavedWorktreeGroup,
  groupSavedWorktrees,
  loadSavedWorktrees,
  normalizeSavedWorktrees,
  removeSavedWorktree,
  renameSavedWorktree,
  readSavedWorktreeGroup,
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

test('agrupa las rutas por nombre final y solo permite abrir grupos con varios worktrees', () => {
  const worktrees = normalizeSavedWorktrees([
    '/home/paulo/frontend/tag_navidad',
    '/home/paulo/frontend/consultas_generales',
    '/home/paulo/frontend/reforestacion',
    '/home/paulo/bladmin/tag_navidad',
    '/home/paulo/buscalibre/consultas_generales',
    '/mnt/c/Users/paulo/Proyectos/tag_navidad',
    '/mnt/c/Users/paulo/Proyectos/buscalibre-testing-unitario',
  ]);

  assert.deepEqual(groupSavedWorktrees(worktrees).map(({ name, members }) => [name, members.length]), [
    ['tag_navidad', 3],
    ['consultas_generales', 2],
    ['reforestacion', 1],
    ['buscalibre-testing-unitario', 1],
  ]);
  assert.deepEqual(findSavedWorktreeGroup(worktrees, 'tag_navidad'), [worktrees[0], worktrees[3], worktrees[5]]);
  assert.deepEqual(findSavedWorktreeGroup(worktrees, 'consultas_generales'), [worktrees[1], worktrees[4]]);
  assert.equal(findSavedWorktreeGroup(worktrees, 'reforestacion'), undefined);
  assert.equal(findSavedWorktreeGroup(worktrees, 'buscalibre-testing-unitario'), undefined);
  assert.equal(findSavedWorktreeGroup(worktrees, 'TAG_NAVIDAD'), undefined);
});

test('lee todos los miembros y conserva errores individuales del grupo', async () => {
  const worktrees = normalizeSavedWorktrees([
    { path: '/home/paulo/frontend/tag_navidad', name: 'Frontend' },
    '/home/paulo/bladmin/tag_navidad',
  ]);
  const members = await readSavedWorktreeGroup(worktrees, async (path) => {
    if (path.includes('bladmin')) return { error: 'No hay acceso.' };
    return { path, branch: 'feature', head: 'abc', files: [] };
  });

  assert.deepEqual(members, [
    { path: '/home/paulo/frontend/tag_navidad', name: 'Frontend', branch: 'feature', head: 'abc', files: [] },
    { path: '/home/paulo/bladmin/tag_navidad', name: null, error: 'No hay acceso.' },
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
