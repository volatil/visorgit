const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseDiff } = require('../src/git-diff');

function parse(...lines) {
  return parseDiff(Buffer.from([...lines, ''].join('\n')));
}

test('muestra cada edición debajo de su línea anterior y resalta los caracteres que cambiaron', () => {
  const { hunks } = parse(
    '@@ -952,4 +953,4 @@ contexto',
    ' // contexto',
    '-$fijo = 10000;',
    '-$otra = 20;',
    '+$fijo = 1000;',
    '+$otra = 22;',
    ' // fin',
  );

  assert.deepEqual(hunks[0].lines.map(({ kind, before, after, text }) => [kind, before, after, text]), [
    ['context', 952, 953, '// contexto'],
    ['removed', 953, undefined, '$fijo = 10000;'],
    ['added', undefined, 954, '$fijo = 1000;'],
    ['removed', 954, undefined, '$otra = 20;'],
    ['added', undefined, 955, '$otra = 22;'],
    ['context', 955, 956, '// fin'],
  ]);
  assert.deepEqual(hunks[0].lines[1].parts.filter(([, changed]) => changed), [['0', true]]);
  assert.deepEqual(hunks[0].lines[4].parts.filter(([, changed]) => changed), [['2', true]]);
});

test('numera los archivos nuevos desde 1 y conserva espacios y la falta de salto final', () => {
  const { hunks } = parse('@@ -0,0 +1,2 @@', '+  café', '+última', '\\ No newline at end of file');
  assert.deepEqual(hunks[0].lines, [
    { kind: 'added', after: 1, anchor: 0, text: '  café' },
    { kind: 'added', after: 2, anchor: 0, text: 'última', noNewline: true },
  ]);
});

test('reinicia la numeración en cada hunk y detecta el aviso de archivo binario', () => {
  const { hunks } = parse('@@ -3 +12 @@', '-antes', '+después', '@@ -50 +60 @@', '-a', '+b');
  assert.deepEqual(hunks.map(({ lines }) => [lines[0].before, lines[1].after]), [[3, 12], [50, 60]]);
  const binary = parse('Binary files a/a.png and b/a.png differ');
  assert.deepEqual(binary.hunks, []);
  assert.equal(binary.binary, true);
});

test('compara el contenido visible del diff sin calcular el resaltado', () => {
  const output = Buffer.from('index 111..222 100644\n@@ -1 +1 @@\n-antes\n+después\n');
  const { fingerprint } = parseDiff(output);
  assert.deepEqual(parseDiff(output, true), { fingerprint });
  assert.equal(parse('index 333..444 100644', '@@ -1 +1 @@', '-antes', '+después').fingerprint, fingerprint);
  assert.notEqual(parse('@@ -1 +1 @@', '-antes', '+otro').fingerprint, fingerprint);
});
