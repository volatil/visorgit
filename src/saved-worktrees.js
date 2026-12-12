const { randomUUID } = require('node:crypto');
const { mkdir, readFile, rename, unlink, writeFile } = require('node:fs/promises');
const { dirname } = require('node:path');

function normalizePath(path) {
  return typeof path === 'string' && path.startsWith('/') && !path.includes('\0')
    ? path.replace(/\/+$/, '') || '/'
    : undefined;
}

function normalizeName(name) {
  if (typeof name !== 'string') return null;
  const trimmed = name.trim();
  return trimmed || null;
}

function normalizeSavedWorktrees(value) {
  if (!Array.isArray(value)) return [];
  const worktrees = new Map();
  for (const entry of value) {
    const path = normalizePath(typeof entry === 'string' ? entry : entry?.path);
    if (path && !worktrees.has(path)) {
      worktrees.set(path, { path, name: typeof entry === 'string' ? null : normalizeName(entry?.name) });
    }
  }
  return [...worktrees.values()];
}

function savedWorktreeGroupName(path) {
  return path.split('/').filter(Boolean).at(-1) || path;
}

function groupSavedWorktrees(worktrees) {
  const groups = new Map();
  for (const worktree of worktrees) {
    const name = savedWorktreeGroupName(worktree.path);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(worktree);
  }
  return [...groups].map(([name, members]) => ({ name, members }));
}

function findSavedWorktreeGroup(worktrees, name) {
  if (typeof name !== 'string') return undefined;
  const members = worktrees.filter((worktree) => savedWorktreeGroupName(worktree.path) === name);
  return members.length > 1 ? members : undefined;
}

async function readSavedWorktreeGroup(worktrees, openWorktree) {
  return Promise.all(worktrees.map(async ({ path, name }) => {
    try {
      const result = await openWorktree(path);
      return result.error ? { path, name, error: result.error } : { ...result, name };
    } catch {
      return { path, name, error: 'No se pudo leer el estado de este worktree.' };
    }
  }));
}

async function saveWorktrees(filePath, worktrees) {
  return writeJsonAtomically(filePath, { version: 2, repositories: worktrees });
}

async function writeJsonAtomically(filePath, value) {
  await mkdir(dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, JSON.stringify(value, null, 2), {
      encoding: 'utf8',
      flag: 'wx',
    });
    await rename(temporaryPath, filePath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => {});
    throw error;
  }
}

async function loadSavedWorktrees(filePath) {
  try {
    const saved = JSON.parse(await readFile(filePath, 'utf8'));
    const worktrees = normalizeSavedWorktrees(saved?.repositories);
    if (saved?.version !== 2 || JSON.stringify(saved.repositories) !== JSON.stringify(worktrees)) {
      await saveWorktrees(filePath, worktrees).catch(() => {});
    }
    return worktrees;
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return [];
    throw error;
  }
}

function addSavedWorktree(worktrees, path) {
  const normalizedPath = normalizePath(path);
  if (!normalizedPath) return worktrees;
  const existing = worktrees.find((worktree) => worktree.path === normalizedPath);
  const updated = existing ?? { path: normalizedPath, name: null };
  return [updated, ...worktrees.filter((worktree) => worktree.path !== normalizedPath)];
}

function removeSavedWorktree(worktrees, path) {
  const normalizedPath = normalizePath(path);
  return worktrees.filter((worktree) => worktree.path !== normalizedPath);
}

function renameSavedWorktree(worktrees, path, name) {
  const normalizedPath = normalizePath(path);
  if (!normalizedPath || (name !== null && typeof name !== 'string')) return undefined;
  if (!worktrees.some((worktree) => worktree.path === normalizedPath)) return undefined;

  const normalizedName = normalizeName(name);
  return worktrees.map((worktree) => worktree.path === normalizedPath
    ? { ...worktree, name: normalizedName }
    : worktree);
}

module.exports = {
  writeJsonAtomically,
  addSavedWorktree,
  findSavedWorktreeGroup,
  groupSavedWorktrees,
  loadSavedWorktrees,
  normalizeSavedWorktrees,
  readSavedWorktreeGroup,
  removeSavedWorktree,
  renameSavedWorktree,
  savedWorktreeGroupName,
  saveWorktrees,
};
