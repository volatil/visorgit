const { randomUUID } = require('node:crypto');
const { mkdir, readFile, rename, unlink, writeFile } = require('node:fs/promises');
const { dirname } = require('node:path');

function normalizePath(path) {
  return typeof path === 'string' && path.startsWith('/') && !path.includes('\0')
    ? path.replace(/\/+$/, '') || '/'
    : undefined;
}

function normalizeSavedWorktrees(value) {
  if (!Array.isArray(value)) return [];
  const repositories = new Set();
  for (const entry of value) {
    const path = normalizePath(entry);
    if (path) repositories.add(path);
  }
  return [...repositories];
}

async function loadSavedWorktrees(filePath) {
  try {
    const saved = JSON.parse(await readFile(filePath, 'utf8'));
    return normalizeSavedWorktrees(saved?.repositories);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    if (error instanceof SyntaxError) return [];
    throw error;
  }
}

async function saveWorktrees(filePath, repositories) {
  await mkdir(dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, JSON.stringify({ version: 1, repositories }, null, 2), {
      encoding: 'utf8',
      flag: 'wx',
    });
    await rename(temporaryPath, filePath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => {});
    throw error;
  }
}

function addSavedWorktree(repositories, path) {
  const normalizedPath = normalizePath(path);
  if (!normalizedPath) return repositories;
  return [normalizedPath, ...repositories.filter((saved) => saved !== normalizedPath)];
}

function removeSavedWorktree(repositories, path) {
  return repositories.filter((saved) => saved !== normalizePath(path));
}

module.exports = {
  addSavedWorktree,
  loadSavedWorktrees,
  normalizeSavedWorktrees,
  removeSavedWorktree,
  saveWorktrees,
};
