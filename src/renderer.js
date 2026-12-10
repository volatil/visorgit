const form = document.querySelector('#open-worktree');
const pathInput = document.querySelector('#path');
const openButton = document.querySelector('#open');
const branch = document.querySelector('#branch');
const branchName = document.querySelector('#branch-name');
const count = document.querySelector('#count');
const changesTitle = document.querySelector('#changes-title');
const message = document.querySelector('#message');
const errorMessage = document.querySelector('#error');
const files = document.querySelector('#files');
const savedRepositories = document.querySelector('#saved-repos');
const openSavedButton = document.querySelector('#open-saved');
const renameSavedButton = document.querySelector('#rename-saved');
const removeSavedButton = document.querySelector('#remove-saved');
const renameDialog = document.querySelector('#rename-dialog');
const renameForm = document.querySelector('#rename-form');
const renameName = document.querySelector('#rename-name');
const renamePath = document.querySelector('#rename-path');
const cancelRenameButton = document.querySelector('#cancel-rename');
const saveRenameButton = document.querySelector('#save-rename');

let worktreeSession;
let refreshing = false;
let refreshAgain = false;
let savedRepositoriesRevision = 0;
let savedWorktrees = [];
let activeView;

const changes = {
  A: 'Agregado',
  C: 'Copiado',
  D: 'Eliminado',
  M: 'Modificado',
  R: 'Renombrado',
  T: 'Cambio de tipo',
};

function renderSavedWorktrees(repositories, selectedPath = pathInput.value) {
  savedRepositoriesRevision += 1;
  savedWorktrees = repositories;
  savedRepositories.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = repositories.length ? 'Selecciona un repositorio guardado' : 'Todavía no hay repositorios guardados';
  savedRepositories.append(placeholder);

  const groups = new Map();
  for (const worktree of repositories) {
    const name = worktree.path.split('/').filter(Boolean).at(-1) || worktree.path;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(worktree);
  }
  for (const [name, worktrees] of groups) {
    const group = document.createElement('optgroup');
    group.label = name;
    if (worktrees.length > 1) {
      const groupOption = document.createElement('option');
      groupOption.value = `group:${name}`;
      groupOption.textContent = `${name} · ${worktrees.length} worktrees`;
      group.append(groupOption);
    }
    for (const worktree of worktrees) {
      const option = document.createElement('option');
      option.value = worktree.path;
      option.textContent = worktree.name || worktree.path;
      option.title = worktree.path;
      group.append(option);
    }
    savedRepositories.append(group);
  }

  savedRepositories.value = [...savedRepositories.options].some(({ value }) => value === selectedPath) ? selectedPath : '';
  updateSavedWorktreeButtons();
}

function updateSavedWorktreeButtons() {
  const selected = savedRepositories.value;
  const isGroup = selected.startsWith('group:');
  const loading = openButton.disabled;
  const canOpen = Boolean(selected) && !loading;
  savedRepositories.disabled = loading || !savedWorktrees.length;
  openSavedButton.textContent = isGroup ? 'Abrir grupo' : 'Abrir guardado';
  openSavedButton.disabled = !canOpen;
  renameSavedButton.disabled = !canOpen || isGroup;
  removeSavedButton.disabled = !canOpen || isGroup;
}

function selectedSavedWorktree() {
  const value = savedRepositories.value;
  if (value.startsWith('group:')) return { type: 'group', name: value.slice('group:'.length) };
  return value ? { type: 'worktree', path: value } : undefined;
}

function prepareWorktreeOpen(messageText) {
  worktreeSession = undefined;
  activeView = undefined;
  pathInput.readOnly = true;
  openButton.disabled = true;
  updateSavedWorktreeButtons();
  showWorktreeError();
  branch.hidden = true;
  count.hidden = true;
  files.replaceChildren();
  resetDiff();
  message.textContent = messageText;
  message.hidden = false;
}

function finishWorktreeOpen() {
  pathInput.readOnly = false;
  openButton.disabled = false;
  updateSavedWorktreeButtons();
}

savedRepositories.addEventListener('change', () => {
  updateSavedWorktreeButtons();
  const selection = selectedSavedWorktree();
  if (selection?.type === 'group') void openSavedGroup(selection.name);
});

openSavedButton.addEventListener('click', () => {
  const selection = selectedSavedWorktree();
  if (!selection || openButton.disabled) return;
  if (selection.type === 'group') {
    void openSavedGroup(selection.name);
    return;
  }
  pathInput.value = selection.path;
  form.requestSubmit();
});

removeSavedButton.addEventListener('click', async () => {
  const selection = selectedSavedWorktree();
  if (selection?.type !== 'worktree') return;
  const { path } = selection;
  removeSavedButton.disabled = true;
  try {
    const result = await window.visorgit.removeSavedWorktree(path);
    if (result.error) {
      showWorktreeError(result.error);
    } else {
      showWorktreeError();
    }
    renderSavedWorktrees(result.repositories, path);
  } catch {
    showWorktreeError('No se pudo quitar el repositorio guardado.');
  }
});

renameSavedButton.addEventListener('click', () => {
  const selection = selectedSavedWorktree();
  if (selection?.type !== 'worktree') return;
  const worktree = savedWorktrees.find(({ path }) => path === selection.path);
  if (!worktree) return;
  renameName.value = worktree.name ?? '';
  renameName.placeholder = worktree.path.split('/').filter(Boolean).at(-1) || worktree.path;
  renamePath.textContent = worktree.path;
  renameDialog.showModal();
  renameName.focus();
});

cancelRenameButton.addEventListener('click', () => renameDialog.close());

renameForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const selection = selectedSavedWorktree();
  if (selection?.type !== 'worktree') return;
  const { path } = selection;

  saveRenameButton.disabled = true;
  cancelRenameButton.disabled = true;
  try {
    const result = await window.visorgit.renameSavedWorktree(path, renameName.value);
    if (result.error) {
      showWorktreeError(result.error);
    } else {
      showWorktreeError();
      renderSavedWorktrees(result.repositories, path);
      renameDialog.close();
    }
  } catch {
    showWorktreeError('No se pudo guardar el nombre del worktree.');
  } finally {
    saveRenameButton.disabled = false;
    cancelRenameButton.disabled = false;
  }
});

function renderFile(file, worktreePath, worktreeLabel = '', showWorktreeContext = false) {
  const row = document.createElement('li');
  const select = document.createElement('button');
  select.type = 'button';
  select.className = 'file-select';
  select.dataset.fileId = file.id;
  select.dataset.worktreePath = worktreePath;
  select.setAttribute('aria-pressed', 'false');
  select.addEventListener('click', () => selectDiffFile(file, select, worktreePath, worktreeLabel, showWorktreeContext));
  const path = document.createElement('bdi');
  path.className = 'file-path';
  path.textContent = file.path;
  const states = document.createElement('span');
  states.className = 'file-states';

  function showState(kind, label) {
    const badge = document.createElement('span');
    badge.className = `state ${kind}`;
    badge.textContent = label;
    states.append(badge);
  }

  function showTrackedState(status, kind, label) {
    if (!status) return;
    const badgeKind = status === 'D' ? 'deleted' : status === 'A' ? 'added' : kind;
    showState(badgeKind, `${label} · ${changes[status] ?? status}`);
  }

  if (file.conflict) {
    showState('conflict', `Conflicto · ${file.indexStatus}${file.worktreeStatus}`);
  } else {
    showTrackedState(file.indexStatus, 'staged', 'Preparado');
    showTrackedState(file.worktreeStatus, 'unstaged', 'Pendiente');
  }
  if (file.untracked) showState('added', 'Sin seguimiento');

  select.append(path, states);
  row.append(select);
  return row;
}

function showWorktreeError(error = '') {
  errorMessage.textContent = error;
  errorMessage.hidden = !error;
}

function renderWorktree(result) {
  showWorktreeError();
  changesTitle.textContent = 'Archivos con cambios';
  branchName.textContent = result.branch ?? (result.head ? `HEAD separado · ${result.head.slice(0, 7)}` : 'Sin commits');
  branch.hidden = false;
  count.textContent = result.files.length;
  count.hidden = false;
  message.hidden = result.files.length > 0;
  message.textContent = 'El árbol de trabajo está limpio.';

  const rows = document.createDocumentFragment();
  const focusedId = document.activeElement?.dataset.fileId;
  const focusedPath = document.activeElement?.dataset.worktreePath;
  const scrollTop = files.scrollTop;
  let focusedButton;
  let retained;
  for (const file of result.files) {
    const row = renderFile(file, result.path);
    const button = row.firstElementChild;
    if (file.id === focusedId && result.path === focusedPath) focusedButton = button;
    if (file.id === diffSelection?.file.id && result.path === diffSelection.worktreePath) {
      retained = { path: result.path, file, button };
    }
    rows.append(row);
  }
  files.replaceChildren(rows);
  files.scrollTop = scrollTop;
  focusedButton?.focus({ preventScroll: true });
  if (retained) retainDiffFile(retained.path, retained.path, retained.file, retained.button, false);
  else if (diffSelection) resetDiff();
}

function worktreeBranch(result) {
  return result.branch ?? (result.head ? `HEAD separado · ${result.head.slice(0, 7)}` : 'Sin commits');
}

function renderWorktreeGroup(groupName, members) {
  showWorktreeError();
  activeView = { type: 'group', groupName, members };
  changesTitle.textContent = `Cambios del grupo: ${groupName}`;
  branch.hidden = true;
  count.textContent = members.reduce((total, member) => total + (member.error ? 0 : member.files.length), 0);
  count.hidden = false;
  message.hidden = true;

  const rows = document.createDocumentFragment();
  const focusedId = document.activeElement?.dataset.fileId;
  const focusedPath = document.activeElement?.dataset.worktreePath;
  const scrollTop = files.scrollTop;
  let focusedButton;
  let retained;

  for (const member of members) {
    const heading = document.createElement('li');
    heading.className = 'worktree-heading';
    const title = document.createElement('h3');
    title.textContent = member.name || member.path;
    heading.append(title);
    if (member.name) {
      const path = document.createElement('p');
      path.className = 'worktree-path';
      path.textContent = member.path;
      heading.append(path);
    }
    const metadata = document.createElement('p');
    metadata.className = 'worktree-metadata';
    metadata.textContent = member.error
      ? 'No se pudo leer'
      : `Rama ${worktreeBranch(member)} · ${member.files.length} archivos con cambios`;
    heading.append(metadata);
    rows.append(heading);

    if (member.error) {
      const error = document.createElement('li');
      error.className = 'worktree-result-message error';
      error.setAttribute('role', 'alert');
      error.textContent = member.error;
      rows.append(error);
      continue;
    }

    if (!member.files.length) {
      const clean = document.createElement('li');
      clean.className = 'worktree-result-message';
      clean.textContent = 'El worktree está limpio.';
      rows.append(clean);
      continue;
    }

    const label = member.name ? `${member.name} · ${member.path}` : member.path;
    for (const file of member.files) {
      const row = renderFile(file, member.path, label, true);
      const button = row.firstElementChild;
      if (file.id === focusedId && member.path === focusedPath) focusedButton = button;
      if (file.id === diffSelection?.file.id && member.path === diffSelection.worktreePath) {
        retained = { path: member.path, label, file, button };
      }
      rows.append(row);
    }
  }

  files.replaceChildren(rows);
  files.scrollTop = scrollTop;
  focusedButton?.focus({ preventScroll: true });
  if (retained) retainDiffFile(retained.path, retained.label, retained.file, retained.button, true);
  else if (diffSelection) resetDiff();
}

async function openSavedGroup(groupName) {
  if (openButton.disabled) return;
  prepareWorktreeOpen('Leyendo worktrees del grupo…');
  try {
    const result = await window.visorgit.openWorktreeGroup(groupName);
    if (result.error) showWorktreeError(result.error);
    else {
      worktreeSession = Symbol();
      renderWorktreeGroup(result.groupName, result.members);
    }
  } catch {
    showWorktreeError('No se pudo abrir el grupo de worktrees.');
  } finally {
    if (!worktreeSession) message.hidden = true;
    finishWorktreeOpen();
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (openButton.disabled) return;

  const path = pathInput.value;
  prepareWorktreeOpen('Leyendo cambios…');

  try {
    const result = await window.visorgit.openWorktree(path);
    pathInput.value = result.path ?? result.normalizedPath ?? path;
    if (result.error) showWorktreeError(result.error);
    else {
      worktreeSession = Symbol();
      activeView = { type: 'worktree', path: result.path };
      renderWorktree(result);
      if (result.saveError) showWorktreeError(result.saveError);
      renderSavedWorktrees(await window.visorgit.getSavedWorktrees(), result.path);
    }
  } catch {
    showWorktreeError('No se pudo abrir el árbol de trabajo.');
  } finally {
    if (!worktreeSession) message.hidden = true;
    finishWorktreeOpen();
  }
});

async function refreshWorktree() {
  if (!worktreeSession) return;
  if (refreshing) {
    refreshAgain = true;
    return;
  }

  const session = worktreeSession;
  refreshing = true;
  try {
    const result = await window.visorgit.refreshWorktree();
    if (worktreeSession !== session) return;
    if (result.error) showWorktreeError(result.error);
    else {
      if (activeView?.type === 'group') renderWorktreeGroup(result.groupName, result.members);
      else renderWorktree(result);
      void checkVisibleDiff();
    }
  } catch {
    if (worktreeSession === session) showWorktreeError('No se pudo actualizar el árbol de trabajo.');
  } finally {
    refreshing = false;
    if (refreshAgain) {
      refreshAgain = false;
      void refreshWorktree();
    }
  }
}

window.addEventListener('focus', refreshWorktree);
window.visorgit.onWorktreeChanged(refreshWorktree);
window.visorgit.onWorktreeSaved(({ repositories, path }) => renderSavedWorktrees(repositories, path));
const initialSavedRepositoriesRevision = savedRepositoriesRevision;
window.visorgit.getSavedWorktrees().then((repositories) => {
  if (savedRepositoriesRevision === initialSavedRepositoriesRevision) renderSavedWorktrees(repositories);
});

files.addEventListener('contextmenu', (event) => {
  const row = event.target.closest('.file-select');
  if (!row) return;
  event.preventDefault();
  void window.visorgit.showFileMenu(row.dataset.worktreePath, row.dataset.fileId).catch(() => {
    showWorktreeError('No se pudo abrir el menú del archivo.');
  });
});
