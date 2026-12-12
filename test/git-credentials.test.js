const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { promisify } = require('node:util');
const { test } = require('node:test');
const { readGithubHttpsCredential } = require('../src/worktree');

const exec = promisify(execFile);

async function wsl(args) {
  return exec('wsl.exe', ['-d', 'Ubuntu', '--exec', ...args], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15_000,
  });
}

async function git(directory, args) {
  return exec('git', ['-C', directory, ...args], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 10_000,
  });
}

test('lee una credencial HTTPS de Git sin mostrarla en errores ni consultar otro host', async (t) => {
  try {
    await exec('git', ['--version'], { windowsHide: true, timeout: 5000 });
  } catch (error) {
    if (error.code === 'ENOENT') return t.skip('Git no está instalado en este entorno.');
    throw error;
  }

  const root = await mkdtemp(join(tmpdir(), 'visorgit-credential-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repositoryPath = join(root, 'repositorio');
  const credentialPath = join(root, 'credentials');
  await git(root, ['init', '-q', repositoryPath]);
  await git(repositoryPath, ['config', '--local', 'credential.helper', '']);
  const helperPath = credentialPath.replace(/\\/g, '/');
  await git(repositoryPath, ['config', '--local', '--add', 'credential.helper', `store --file="${helperPath}"`]);
  await git(repositoryPath, ['config', '--local', 'credential.useHttpPath', 'true']);
  await writeFile(credentialPath, 'https://visor-user:token-de-prueba@github.com/owner/private-repo.git\n');

  const worktree = {
    path: repositoryPath,
    nativePath: repositoryPath,
    gitExe: 'git',
  };
  const commitUrl = `https://github.com/owner/private-repo/commit/${'a'.repeat(40)}`;
  const token = await readGithubHttpsCredential(worktree, commitUrl);

  assert.equal(token, 'token-de-prueba');
  assert.equal(await readGithubHttpsCredential(worktree, 'https://example.com/owner/private-repo/commit/not-a-sha'), undefined);
});

test('lee una credencial HTTPS con Git de Ubuntu para un worktree WSL', async (t) => {
  if (process.platform !== 'win32') return t.skip('El adaptador WSL solo se usa desde Windows.');

  let root;
  try {
    root = (await wsl(['mktemp', '-d', '/tmp/visorgit-credential-XXXXXXXX'])).stdout.trim();
  } catch {
    return t.skip('Ubuntu WSL no está disponible en este entorno.');
  }
  assert.match(root, /^\/tmp\/visorgit-credential-[A-Za-z0-9]+$/);
  t.after(() => wsl(['rm', '-rf', '--', root]));

  await wsl(['git', '-C', root, 'init', '-q']);
  await wsl(['git', '-C', root, 'config', '--local', 'credential.helper', '']);
  await wsl(['git', '-C', root, 'config', '--local', '--add', 'credential.helper', `store --file=${root}/credentials`]);
  await wsl(['git', '-C', root, 'config', '--local', 'credential.useHttpPath', 'true']);
  await wsl(['sh', '-c', 'printf "%s\\n" "$1" > "$2"', '--',
    'https://visor-user:token-wsl@github.com/owner/private-repo.git', `${root}/credentials`]);

  const commitUrl = `https://github.com/owner/private-repo/commit/${'b'.repeat(40)}`;
  assert.equal(await readGithubHttpsCredential({ path: root }, commitUrl), 'token-wsl');
});
