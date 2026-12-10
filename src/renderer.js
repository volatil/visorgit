const form = document.querySelector('#open-worktree');
const pathInput = document.querySelector('#path');
const openButton = document.querySelector('#open');
const branch = document.querySelector('#branch');
const branchName = document.querySelector('#branch-name');
const count = document.querySelector('#count');
const message = document.querySelector('#message');
const errorMessage = document.querySelector('#error');
const files = document.querySelector('#files');

const changes = {
  A: 'Agregado',
  C: 'Copiado',
  D: 'Eliminado',
  M: 'Modificado',
  R: 'Renombrado',
  T: 'Cambio de tipo',
};

function renderFile(file, index) {
  const row = document.createElement('li');
  const select = document.createElement('button');
  select.type = 'button';
  select.className = 'file-select';
  select.setAttribute('aria-pressed', 'false');
  select.addEventListener('click', () => selectDiffFile(file, index, select));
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

function renderWorktree(result) {
  if (result.error) {
    message.hidden = true;
    errorMessage.hidden = false;
    errorMessage.textContent = result.error;
    return;
  }

  branchName.textContent = result.branch ?? `HEAD separado · ${result.head.slice(0, 7)}`;
  branch.hidden = false;
  count.textContent = result.files.length;
  count.hidden = false;
  message.hidden = result.files.length > 0;
  message.textContent = 'El árbol de trabajo está limpio.';

  const rows = document.createDocumentFragment();
  result.files.forEach((file, index) => rows.append(renderFile(file, index)));
  files.replaceChildren(rows);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (openButton.disabled) return;

  const path = pathInput.value;
  pathInput.readOnly = true;
  openButton.disabled = true;
  errorMessage.hidden = true;
  errorMessage.textContent = '';
  branch.hidden = true;
  count.hidden = true;
  files.replaceChildren();
  resetDiff();
  message.textContent = 'Leyendo cambios…';
  message.hidden = false;

  try {
    renderWorktree(await window.visorgit.openWorktree(path));
  } catch {
    renderWorktree({ error: 'No se pudo abrir el árbol de trabajo.' });
  } finally {
    pathInput.readOnly = false;
    openButton.disabled = false;
  }
});
