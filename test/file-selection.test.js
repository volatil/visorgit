const assert = require('node:assert/strict');
const { test } = require('node:test');
const { getFileSelectionRange, toggleCommitCheckboxes, toggleVisualSelection } = require('../src/file-selection');

const worktreePath = '/repo/feature';
const files = ['a', 'b', 'c', 'd', 'e'].map((fileId) => ({ worktreePath, fileId }));

test('selecciona el intervalo completo hacia abajo y mantiene el ancla', () => {
  const anchor = { worktreePath, fileId: 'a' };
  const result = getFileSelectionRange(files, anchor, { worktreePath, fileId: 'd' });

  assert.deepEqual(result.files.map(({ fileId }) => fileId), ['a', 'b', 'c', 'd']);
  assert.equal(result.anchor, anchor);
});

test('selecciona el intervalo completo hacia arriba', () => {
  const anchor = { worktreePath, fileId: 'd' };
  const result = getFileSelectionRange(files, anchor, { worktreePath, fileId: 'b' });

  assert.deepEqual(result.files.map(({ fileId }) => fileId), ['b', 'c', 'd']);
  assert.equal(result.anchor, anchor);
});

test('limita el intervalo al worktree y reinicia el ancla al cruzarlo', () => {
  const otherPath = '/repo/other-feature';
  const visibleFiles = [...files, { worktreePath: otherPath, fileId: 'x' }];
  const result = getFileSelectionRange(visibleFiles, { worktreePath, fileId: 'a' }, {
    worktreePath: otherPath,
    fileId: 'x',
  });

  assert.deepEqual(result.files.map(({ fileId }) => fileId), ['x']);
  assert.deepEqual(result.anchor, { worktreePath: otherPath, fileId: 'x' });
});

test('si el ancla dejó de estar visible solo selecciona el archivo pulsado', () => {
  const result = getFileSelectionRange(files, { worktreePath, fileId: 'stale' }, {
    worktreePath,
    fileId: 'c',
  });

  assert.deepEqual(result.files.map(({ fileId }) => fileId), ['c']);
  assert.deepEqual(result.anchor, { worktreePath, fileId: 'c' });
});

test('marcar el rango visual no modifica las casillas de commit', () => {
  const checkboxes = [
    { checked: true },
    { checked: false },
    { checked: false },
    { checked: true },
  ];
  const range = getFileSelectionRange(files, { worktreePath, fileId: 'b' }, {
    worktreePath,
    fileId: 'd',
  });

  assert.deepEqual(range.files.map(({ fileId }) => fileId), ['b', 'c', 'd']);
  assert.deepEqual(checkboxes.map(({ checked }) => checked), [true, false, false, true]);
});

test('Ctrl + clic agrega o quita solo el archivo visual y conserva selecciones de otros worktrees', () => {
  const first = JSON.stringify([worktreePath, 'a']);
  const second = JSON.stringify([worktreePath, 'b']);
  const otherWorktree = JSON.stringify(['/repo/other-feature', 'x']);
  const initial = new Set([first, otherWorktree]);

  const added = toggleVisualSelection(initial, second);
  assert.deepEqual([...added], [first, otherWorktree, second]);
  assert.deepEqual([...initial], [first, otherWorktree]);

  const removed = toggleVisualSelection(added, first);
  assert.deepEqual([...removed], [otherWorktree, second]);
});

test('Espacio marca todas las casillas elegibles si alguna está desmarcada', () => {
  const checkboxes = [{ checked: false }, { checked: true }, { checked: false }];

  assert.equal(toggleCommitCheckboxes(checkboxes), true);
  assert.deepEqual(checkboxes.map(({ checked }) => checked), [true, true, true]);
});

test('Espacio desmarca todas las casillas elegibles si ya están marcadas', () => {
  const checkboxes = [{ checked: true }, { checked: true }];

  assert.equal(toggleCommitCheckboxes(checkboxes), false);
  assert.deepEqual(checkboxes.map(({ checked }) => checked), [false, false]);
});

test('Espacio omite las casillas deshabilitadas y no altera las no elegibles', () => {
  const checkboxes = [
    { checked: true },
    { checked: false, disabled: true },
    { checked: true, disabled: true },
  ];

  assert.equal(toggleCommitCheckboxes(checkboxes), false);
  assert.deepEqual(checkboxes.map(({ checked }) => checked), [false, false, true]);
  assert.equal(toggleCommitCheckboxes([{ checked: true, disabled: true }]), null);
});
