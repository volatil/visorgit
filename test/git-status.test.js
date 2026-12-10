const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseStatus } = require('../src/git-status');

const oid = 'a'.repeat(40);
const headers = [`# branch.oid ${oid}`, '# branch.head prueba', '# branch.extra ignorada'];
const tracked = `N... 100644 100644 100644 ${oid} ${oid}`;
const unmerged = `N... 100644 100644 100644 100644 ${oid} ${oid} ${oid}`;

function parse(...records) {
  return parseStatus(Buffer.from([...records, ''].join('\0')));
}

test('lee una fila por ruta y conserva sus estados', () => {
  const result = parse(
    ...headers,
    `1 M. ${tracked} preparado.txt`,
    `1 .M ${tracked} pendiente.txt`,
    `1 MM ${tracked} subcarpeta/cambios mixtos á.txt`,
    '? nuevo/café.txt',
    '? nuevo/archivo\ncon salto.txt',
    '? repo-anidado/',
  );

  assert.equal(result.branch, 'prueba');
  assert.equal(result.head, oid);
  assert.deepEqual(result.files.map((file) => [file.path, file.indexStatus, file.worktreeStatus, file.untracked]), [
    ['preparado.txt', 'M', null, false],
    ['pendiente.txt', null, 'M', false],
    ['subcarpeta/cambios mixtos á.txt', 'M', 'M', false],
    ['nuevo/café.txt', null, null, true],
    ['nuevo/archivo\ncon salto.txt', null, null, true],
    ['repo-anidado/', null, null, true],
  ]);
});

test('usa el destino del renombre y une la eliminación preparada con la recreación sin seguimiento', () => {
  const { files } = parse(
    ...headers,
    `2 R. ${tracked} R100 destino nuevo.txt`,
    '? origen.txt',
    `1 D. ${tracked} recreado.txt`,
    '? recreado.txt',
  );

  assert.deepEqual(files, [
    { id: 'ZGVzdGlubyBudWV2by50eHQ=', path: 'destino nuevo.txt', originalPath: '? origen.txt', indexStatus: 'R', worktreeStatus: null, untracked: false, conflict: false },
    { id: 'cmVjcmVhZG8udHh0', path: 'recreado.txt', indexStatus: 'D', worktreeStatus: null, untracked: true, conflict: false },
  ]);
});

test('conserva el código de conflicto y el identificador de HEAD separado', () => {
  const result = parse(`# branch.oid ${oid}`, '# branch.head (detached)', `u UU ${unmerged} conflicto.txt`);

  assert.equal(result.branch, null);
  assert.equal(result.head, oid);
  assert.deepEqual(result.files, [
    { id: 'Y29uZmxpY3RvLnR4dA==', path: 'conflicto.txt', indexStatus: 'U', worktreeStatus: 'U', untracked: false, conflict: true },
  ]);
});

test('identifica una ruta por sus bytes aunque cambien su estado y su posición', () => {
  const first = parse(...headers, `1 .M ${tracked} café.txt`);
  const second = parse(...headers, `1 .M ${tracked} a.txt`, `1 M. ${tracked} café.txt`);
  assert.equal(first.files[0].id, second.files[1].id);

  const { files } = parseStatus(Buffer.concat([
    Buffer.from(`${headers.join('\0')}\0? `), Buffer.from([0xfe, 0, 0x3f, 0x20, 0xff, 0]),
  ]));
  assert.equal(files[0].path, files[1].path);
  assert.notEqual(files[0].id, files[1].id);
});

test('lee un repositorio limpio con o sin primer commit', () => {
  assert.deepEqual(parse(...headers), { branch: 'prueba', head: oid, files: [] });
  assert.deepEqual(parse('# branch.oid (initial)', '# branch.head nueva'), {
    branch: 'nueva', head: null, files: [],
  });
});

test('detecta la salida truncada y un renombre sin ruta de origen', () => {
  assert.throws(() => parseStatus(Buffer.from(`${headers.join('\0')}\0? corte`)), /incompleto/);
  assert.throws(() => parse(...headers, `2 R. ${tracked} R100 destino.txt`), /ruta de origen/);
});
