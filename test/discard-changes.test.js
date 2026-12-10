const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseStatus } = require('../src/git-status');
const { canDiscard } = require('../src/worktree');

test('el descarte solo se ofrece para cambios que se pueden restaurar en una ruta individual', () => {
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
  ]);
});
