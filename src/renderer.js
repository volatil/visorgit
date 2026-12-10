const form = document.querySelector('#open-worktree');
const pathInput = document.querySelector('#path');
const openButton = document.querySelector('#open');
const branch = document.querySelector('#branch');
const branchName = document.querySelector('#branch-name');
const count = document.querySelector('#count');
const message = document.querySelector('#message');
const errorMessage = document.querySelector('#error');
const files = document.querySelector('#files');

let worktreeSession;
let refreshing = false;
let refreshAgain = false;

const changes = {
  A: 'Agregado',
  C: 'Copiado',
  D: 'Eliminado',
  M: 'Modificado',
  R: 'Renombrado',
  T: 'Cambio de tipo',
};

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
    if (result.error) showWorktreeError(result.error);
    else {
      worktreeSession = Symbol();
      renderWorktree(result);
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

files.addEventListener('contextmenu', (event) => {
  const row = event.target.closest('.file-select');
  if (!row) return;
  event.preventDefault();
  void window.visorgit.showFileMenu(row.dataset.fileId).catch(() => {
    showWorktreeError('No se pudo abrir el menú del archivo.');
  });
});
