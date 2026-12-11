const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { normalizeBranchName, normalizeBranchNameInput } = require('../src/branch-name');

test('reemplaza espacios y caracteres no permitidos por un solo guion', () => {
  assert.equal(normalizeBranchName('feature/nueva rama'), 'feature/nueva-rama');
  assert.equal(normalizeBranchName('feature/avance? *: final'), 'feature/avance-final');
  assert.equal(normalizeBranchName('feature/a---b'), 'feature/a-b');
  assert.equal(normalizeBranchName('feature/a\u0000\t b'), 'feature/a-b');
});

test('conserva caracteres válidos, Unicode y separadores de rama', () => {
  assert.equal(normalizeBranchName('feature/acción_navideña-2'), 'feature/acción_navideña-2');
  assert.equal(normalizeBranchName('fix/cambio-área'), 'fix/cambio-área');
  assert.equal(normalizeBranchName('feature/@'), 'feature/@');
});

test('corrige secuencias estructurales que Git no acepta', () => {
  assert.equal(normalizeBranchName('//feature//api/'), 'feature/api');
  assert.equal(normalizeBranchName('feature/a..b'), 'feature/a-b');
  assert.equal(normalizeBranchName('feature/@{tema}'), 'feature/@-tema}');
  assert.equal(normalizeBranchName('feature/.cache'), 'feature/-cache');
  assert.equal(normalizeBranchName('feature/cache.lock'), 'feature/cache-lock');
  assert.equal(normalizeBranchName('-feature'), 'feature');
});

test('conserva una barra final durante la escritura, pero no permite crearla incompleta', () => {
  assert.equal(normalizeBranchName('feature/', { preserveTrailingSlash: true }), 'feature/');
  assert.equal(normalizeBranchName('feature/'), 'feature');
  assert.notEqual(
    normalizeBranchName('feature/', { preserveTrailingSlash: true }),
    normalizeBranchName('feature/'),
  );
});

test('mapea el cursor tras reemplazar caracteres y permite seguir escribiendo una subrama', () => {
  const value = 'feature/nueva rama';
  const cursor = value.indexOf(' ') + 1;
  const normalized = normalizeBranchNameInput(value, cursor, cursor, 'none');
  assert.equal(normalized.value, 'feature/nueva-rama');
  assert.equal(normalized.selectionStart, 'feature/nueva-'.length);
  assert.equal(normalized.selectionEnd, normalized.selectionStart);

  const subbranch = normalizeBranchNameInput('feature/', 8, 8);
  assert.equal(subbranch.value, 'feature/');
  assert.equal(subbranch.selectionStart, 8);
});

test('expone el mismo normalizador al renderer del navegador', () => {
  const context = {};
  context.globalThis = context;
  vm.runInNewContext(readFileSync(require.resolve('../src/branch-name'), 'utf8'), context);
  assert.equal(context.VisorGitBranchNames.normalizeBranchName('feature/nueva rama'), 'feature/nueva-rama');
});

test('devuelve un nombre vacío cuando no queda ningún componente utilizable', () => {
  for (const value of ['', '  ', '///', '-', '   /..//']) assert.equal(normalizeBranchName(value), '');
});
