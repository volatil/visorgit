const assert = require('node:assert/strict');
const { test } = require('node:test');
const { describeSavedRepositories } = require('../src/saved-repo-labels');

test('muestra nombres cortos para rutas de Windows, WSL y Linux sin cambiar su orden', () => {
  const paths = [
    '/mnt/c/Users/paulo/Proyectos/visorgit',
    '/home/paulo/.worktrees/frontend-buscalibre/tag_navidad',
    '/srv/proyectos/moiji',
    '/home/paulo/.worktrees/bladmin2/tag_navidad',
    '/home/paulo/.worktrees/buscalibre/tag_navidad',
  ];
  const groups = describeSavedRepositories(paths.map((path) => ({ path })));

  assert.deepEqual(groups.map(({ name }) => name), ['visorgit', 'tag_navidad', 'moiji']);
  assert.deepEqual(groups[0].members.map(({ label }) => label), ['visorgit']);
  assert.deepEqual(groups[2].members.map(({ label }) => label), ['moiji']);
  const tag = groups[1];
  assert.ok(tag.grouped);
  assert.deepEqual(tag.members.map(({ label }) => label), ['frontend-buscalibre', 'bladmin2', 'buscalibre']);
  assert.deepEqual(tag.members.map(({ path }) => path), [paths[1], paths[3], paths[4]]);
  assert.equal(tag.members[0].selectedLabel, 'tag_navidad · frontend-buscalibre');
});

test('distingue alias repetidos y carpetas padre con el mismo nombre', () => {
  const groups = describeSavedRepositories([
    { path: '/empresa/tienda/campaña', name: 'Ventas' },
    { path: '/personal/tienda/campaña', name: 'Ventas' },
    { path: '/empresa/admin/campaña' },
    { path: '/proyectos/frontend', name: 'Portal' },
    { path: '/proyectos/backend', name: 'Portal' },
    { path: '/proyectos/pruebas', name: 'QA' },
  ]);

  assert.deepEqual(groups.map(({ members }) => members.map(({ label }) => label)), [
    ['Ventas · empresa/tienda', 'Ventas · personal/tienda', 'admin'],
    ['Portal · frontend'],
    ['Portal · backend'],
    ['QA'],
  ]);
});
