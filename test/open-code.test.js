const assert = require('node:assert/strict');
const { mkdtemp, mkdir, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const git = require('node:util').promisify(require('node:child_process').execFile);
const { openInCode, openWorktree } = require('../src/worktree');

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
  const runGit = (...args) => git('git', ['-C', directory, '-c', 'user.name=Test',
    '-c', 'user.email=test@example.org', '-c', 'commit.gpgsign=false', ...args]);
  const result = join(directory, 'README.md');
  async function commit(content) {
    await writeFile(result, content);
    await runGit('add', 'README.md');
    await runGit('commit', '-m', content);
  }
  await runGit('init', '-b', 'main');
  await commit('base');
  await runGit('switch', '-c', 'otra');
  await commit('entrante');
  await runGit('switch', 'main');
  await commit('actual');
  await assert.rejects(runGit('merge', 'otra'));
  // El archivo ya no contiene marcadores, pero el índice sigue sin resolver.
  await writeFile(result, 'entrante');
  const repo = await openWorktree(directory);
  await writeFile(join(directory, 'otro archivo.md'), 'conflicto\n');
  await writeFile(join(bin, 'code'), '#!/bin/sh\nprintf \'%s\\n\' "$@" >> "$CODE_CAPTURE"\nprintf \'%s\\n\' \'--END--\' >> "$CODE_CAPTURE"\n', { mode: 0o755 });

  const previousPath = process.env.PATH;
  const previousCapture = process.env.CODE_CAPTURE;
  process.env.PATH = `${bin}:${previousPath ?? ''}`;
  process.env.CODE_CAPTURE = capture;
  try {
    await openInCode(directory, ['README.md', 'otro archivo.md'], repo);
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    if (previousCapture === undefined) delete process.env.CODE_CAPTURE;
    else process.env.CODE_CAPTURE = previousCapture;
  }

  const calls = (await readFile(capture, 'utf8')).split('--END--\n').filter(Boolean)
    .map((call) => call.split(/\r?\n/).filter(Boolean));
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], ['--reuse-window', directory, join(directory, 'otro archivo.md')]);
  assert.deepEqual(calls[1].slice(0, 2), ['--reuse-window', '--merge']);
  const inputs = calls[1].slice(2, 5);
  t.after(() => rm(require('node:path').dirname(inputs[0]), { recursive: true, force: true }));
  assert.deepEqual(await Promise.all(inputs.map(path => readFile(path, 'utf8'))), ['actual', 'entrante', 'base']);
  assert.equal(calls[1][5], result);
  assert.equal(await readFile(result, 'utf8'), 'entrante');
  assert.match((await runGit('status', '--short')).stdout, /UU README.md/);
});
