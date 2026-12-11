const assert = require('node:assert/strict');
const { mkdtemp, mkdir, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { openInCode } = require('../src/worktree');

test('al resolver conflictos abre el repositorio y los archivos afectados en VS Code', {
  skip: process.platform === 'win32' ? 'La prueba usa un comando code simulado de Linux.' : false,
}, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'visorgit-open-code-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = join(root, 'repositorio con espacios');
  const bin = join(root, 'bin');
  const capture = join(root, 'argumentos.txt');
  await mkdir(directory);
  await mkdir(bin);
  await writeFile(join(directory, 'README.md'), '<<<<<<< Updated upstream\nremoto\n=======\nlocal\n>>>>>>> Stashed changes\n');
  await writeFile(join(directory, 'otro archivo.md'), 'conflicto\n');
  await writeFile(join(bin, 'code'), '#!/bin/sh\nprintf \'%s\\n\' "$@" >> "$CODE_CAPTURE"\nprintf \'%s\\n\' \'--END--\' >> "$CODE_CAPTURE"\n', { mode: 0o755 });

  const previousPath = process.env.PATH;
  const previousCapture = process.env.CODE_CAPTURE;
  process.env.PATH = `${bin}:${previousPath ?? ''}`;
  process.env.CODE_CAPTURE = capture;
  try {
    await openInCode(directory, ['README.md', 'otro archivo.md']);
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    if (previousCapture === undefined) delete process.env.CODE_CAPTURE;
    else process.env.CODE_CAPTURE = previousCapture;
  }

  const calls = (await readFile(capture, 'utf8')).split('--END--\n').filter(Boolean)
    .map((call) => call.split(/\r?\n/).filter(Boolean));
  assert.deepEqual(calls, [
    [directory],
    ['--reuse-window', join(directory, 'README.md')],
    ['--reuse-window', join(directory, 'otro archivo.md')],
  ]);
});
