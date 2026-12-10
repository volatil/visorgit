const form = document.querySelector('#open-worktree');
const pathInput = document.querySelector('#path');
const openButton = document.querySelector('#open');
const branch = document.querySelector('#branch');
const branchName = document.querySelector('#branch-name');
const count = document.querySelector('#count');
const message = document.querySelector('#message');
const errorMessage = document.querySelector('#error');
const files = document.querySelector('#files');
const savedRepositories = document.querySelector('#saved-repos');
const openSavedButton = document.querySelector('#open-saved');
const removeSavedButton = document.querySelector('#remove-saved');

let worktreeSession;
let refreshing = false;
let refreshAgain = false;
let savedRepositoriesRevision = 0;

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
  savedRepositories.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = repositories.length ? 'Selecciona un repositorio guardado' : 'Todavía no hay repositorios guardados';
  savedRepositories.append(placeholder);

  for (const path of repositories) {
    const option = document.createElement('option');
    option.value = path;
    const name = path.split('/').filter(Boolean).at(-1) || path;
    option.textContent = `${name} · ${path}`;
    savedRepositories.append(option);
  }

  savedRepositories.disabled = !repositories.length;
  savedRepositories.value = repositories.includes(selectedPath) ? selectedPath : '';
  openSavedButton.disabled = !savedRepositories.value;
  removeSavedButton.disabled = !savedRepositories.value;
}

savedRepositories.addEventListener('change', () => {
  openSavedButton.disabled = !savedRepositories.value;
  removeSavedButton.disabled = !savedRepositories.value;
});

openSavedButton.addEventListener('click', () => {
  if (!savedRepositories.value || openButton.disabled) return;
  pathInput.value = savedRepositories.value;
  form.requestSubmit();
});

removeSavedButton.addEventListener('click', async () => {
  const path = savedRepositories.value;
  if (!path) return;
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

function renderFile(file) {
  const row = document.createElement('li');
  const select = document.createElement('button');
  select.type = 'button';
  select.className = 'file-select';
  select.dataset.fileId = file.id;
  select.setAttribute('aria-pressed', 'false');
  select.addEventListener('click', () => selectDiffFile(file, select));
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

  if (file.conflict) {
    showState('conflict', `Conflicto · ${file.indexStatus}${file.worktreeStatus}`);
  } else {
    if (file.indexStatus) showState('staged', `Preparado · ${changes[file.indexStatus] ?? file.indexStatus}`);
    if (file.worktreeStatus) showState('unstaged', `Pendiente · ${changes[file.worktreeStatus] ?? file.worktreeStatus}`);
  }
  if (file.untracked) showState('untracked', 'Sin seguimiento');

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
  branchName.textContent = result.branch ?? `HEAD separado · ${result.head.slice(0, 7)}`;
  branch.hidden = false;
  count.textContent = result.files.length;
  count.hidden = false;
  message.hidden = result.files.length > 0;
  message.textContent = 'El árbol de trabajo está limpio.';

  const rows = document.createDocumentFragment();
  const focusedId = document.activeElement?.dataset.fileId;
  const scrollTop = files.scrollTop;
  let focusedButton;
  let retained;
  for (const file of result.files) {
    const row = renderFile(file);
    const button = row.firstElementChild;
    if (file.id === focusedId) focusedButton = button;
    if (file.id === diffSelection?.file.id) retained = { file, button };
    rows.append(row);
  }
  files.replaceChildren(rows);
  files.scrollTop = scrollTop;
  focusedButton?.focus({ preventScroll: true });
  if (retained) retainDiffFile(retained.file, retained.button);
  else if (diffSelection) resetDiff();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (openButton.disabled) return;

  const path = pathInput.value;
  worktreeSession = undefined;
  pathInput.readOnly = true;
  openButton.disabled = true;
  showWorktreeError();
  branch.hidden = true;
  count.hidden = true;
  files.replaceChildren();
  resetDiff();
  message.textContent = 'Leyendo cambios…';
  message.hidden = false;

  try {
    const result = await window.visorgit.openWorktree(path);
    pathInput.value = result.path ?? result.normalizedPath ?? path;
    if (result.error) showWorktreeError(result.error);
    else {
      worktreeSession = Symbol();
      renderWorktree(result);
      if (result.saveError) showWorktreeError(result.saveError);
      renderSavedWorktrees(await window.visorgit.getSavedWorktrees(), result.path);
    }
  } catch {
    showWorktreeError('No se pudo abrir el árbol de trabajo.');
  } finally {
    if (!worktreeSession) message.hidden = true;
    pathInput.readOnly = false;
    openButton.disabled = false;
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
      renderWorktree(result);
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
  void window.visorgit.showFileMenu(row.dataset.fileId).catch(() => {
    showWorktreeError('No se pudo abrir el menú del archivo.');
  });
});
