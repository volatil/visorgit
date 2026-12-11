const branch = document.querySelector('#branch');
const branchPicker = document.querySelector('#branch-picker');
const branchLabel = document.querySelector('#branch-label');
const branchName = document.querySelector('#branch-name');
const branchPopup = document.querySelector('#branch-popup');
const branchSearch = document.querySelector('#branch-search');
const branchOptions = document.querySelector('#branch-options');
const branchEmpty = document.querySelector('#branch-empty');
const branchRelativeTime = new Intl.RelativeTimeFormat('es', { numeric: 'always' });
const changesGroup = document.querySelector('#changes-group');
const selectAllFiles = document.querySelector('#select-all-files');
const fileSelectionLabel = document.querySelector('#file-selection-label');
const message = document.querySelector('#message');
const errorMessage = document.querySelector('#error');
const files = document.querySelector('#files');
const commitForm = document.querySelector('#commit-form');
const commitMessage = document.querySelector('#commit-message');
const commitButton = document.querySelector('#commit');
const fetchButton = document.querySelector('#fetch');
const fetchCount = document.querySelector('#fetch-count');
const pushButton = document.querySelector('#push');
const pendingCommits = document.querySelector('#pending-commits');
const fileSelection = window.VisorGitFileSelection;
const keyboardShortcuts = window.VisorGitKeyboardShortcuts;
const operationStatus = document.querySelector('#operation-status');
const feedbackTimers = new WeakMap();
const pushDialog = document.querySelector('#push-dialog');
const pushBranchesForm = document.querySelector('#push-branches-form');
const pushBranches = document.querySelector('#push-branches');
const confirmPushButton = document.querySelector('#confirm-push');
const savedRepositories = document.querySelector('#saved-repos');
const savedRepoPicker = document.querySelector('#saved-repo-picker');
const savedRepoTrigger = document.querySelector('#saved-repo-trigger');
const savedRepoLabel = document.querySelector('#saved-repo-label');
const savedRepoPopup = document.querySelector('#saved-repo-popup');
const savedRepoSearch = document.querySelector('#saved-repo-search');
const savedRepoOptions = document.querySelector('#saved-repo-options');
const savedRepoEmpty = document.querySelector('#saved-repo-empty');
const workspace = document.querySelector('.workspace');
const changesPanel = document.querySelector('.changes');
const workspaceSplitter = document.querySelector('#workspace-splitter');
const repositoryActions = document.querySelector('#repository-actions');
const repositoryMenu = document.querySelector('#repository-menu');
const repositoryMenuTrigger = repositoryActions.querySelector('summary');
const shortcutsDialog = document.querySelector('#shortcuts-dialog');
const showShortcutsButton = document.querySelector('#show-shortcuts');
const closeShortcutsButton = document.querySelector('#close-shortcuts');
const fileActionButtons = repositoryMenu.querySelectorAll('[data-file-action]');
const addSavedButton = document.querySelector('#add-saved');
const renameSavedButton = document.querySelector('#rename-saved');
const removeSavedButton = document.querySelector('#remove-saved');
const renameDialog = document.querySelector('#rename-dialog');
const renameForm = document.querySelector('#rename-form');
const renameName = document.querySelector('#rename-name');
const renamePath = document.querySelector('#rename-path');
const cancelRenameButton = document.querySelector('#cancel-rename');
const saveRenameButton = document.querySelector('#save-rename');
const appDialog = document.querySelector('#app-dialog');
const appDialogTitle = document.querySelector('#app-dialog-title');
const appDialogMessage = document.querySelector('#app-dialog-message');
const appDialogDetail = document.querySelector('#app-dialog-detail');
const appDialogCancel = document.querySelector('#app-dialog-cancel');
const appDialogAccept = document.querySelector('#app-dialog-accept');
let appDialogId;

appDialogCancel.addEventListener('click', () => appDialog.close());
appDialogAccept.addEventListener('click', () => appDialog.close('accept'));
appDialog.addEventListener('close', () => {
  window.visorgit.answerAppDialog(appDialogId, appDialog.returnValue === 'accept');
});

window.visorgit.onAppDialog(({ id, title, message, detail, action, cancelAction, confirm }) => {
  if (appDialog.open) {
    window.visorgit.answerAppDialog(id, false);
    return;
  }
  appDialogId = id;
  appDialog.returnValue = '';
  appDialogTitle.textContent = title;
  appDialogMessage.textContent = message;
  appDialogDetail.textContent = detail ?? '';
  appDialogDetail.hidden = !detail;
  appDialogAccept.textContent = action;
  appDialogCancel.textContent = cancelAction ?? 'Cancelar';
  appDialogCancel.hidden = !confirm;
  appDialog.showModal();
  (confirm ? appDialogCancel : appDialogAccept).focus();
});

let worktreeSession;
let refreshQueue = Promise.resolve();
let savedRepositoriesRevision = 0;
let savedWorktrees = [];
let savedRepoGroups = [];
let activeView;
let branchEntries = [];
let branchListRevision = 0;
let opening = false;
let writing = false;
let checkingRemote = false;
let manualFetch = false;
let checkedFiles = new Set();
let rangeSelection = new Set();
let rangeAnchor;
const lastRepositoryKey = 'last-repository';
const panelWidthKey = 'left-panel-width';
const minPanelWidth = 225;
const minDetailsWidth = 260;
let preferredPanelWidth;
let resizingPanel = false;

const changes = {
  A: 'Agregado',
  C: 'Copiado',
  D: 'Eliminado',
  M: 'Modificado',
  R: 'Renombrado',
  T: 'Cambio de tipo',
};

function panelWidthBounds() {
  const available = workspace.clientWidth - workspaceSplitter.getBoundingClientRect().width;
  const minimum = Math.min(minPanelWidth, Math.max(0, available));
  const detailsMinimum = Math.min(minDetailsWidth, Math.max(0, available - minimum));
  return { minimum, maximum: Math.max(minimum, available - detailsMinimum) };
}

function currentPanelWidth() {
  return Number.parseFloat(workspace.style.getPropertyValue('--left-panel-width')) || changesPanel.getBoundingClientRect().width;
}

function updateSplitterValue(width = currentPanelWidth()) {
  const { minimum, maximum } = panelWidthBounds();
  workspaceSplitter.setAttribute('aria-valuemin', String(Math.round(minimum)));
  workspaceSplitter.setAttribute('aria-valuemax', String(Math.round(maximum)));
  workspaceSplitter.setAttribute('aria-valuenow', String(Math.round(width)));
}

function setPanelWidth(width, updatePreference = true) {
  const { minimum, maximum } = panelWidthBounds();
  const value = Math.round(Math.max(minimum, Math.min(maximum, width)));
  workspace.style.setProperty('--left-panel-width', `${value}px`);
  if (updatePreference) preferredPanelWidth = value;
  updateSplitterValue(value);
  return value;
}

function persistPanelWidth() {
  if (preferredPanelWidth === undefined) return;
  localStorage.setItem(panelWidthKey, String(preferredPanelWidth));
}

const storedPanelWidth = localStorage.getItem(panelWidthKey);
if (storedPanelWidth !== null && storedPanelWidth.trim() && Number.isFinite(Number(storedPanelWidth))) {
  preferredPanelWidth = Number(storedPanelWidth);
  setPanelWidth(preferredPanelWidth, false);
} else {
  updateSplitterValue();
}

workspaceSplitter.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  resizingPanel = true;
  workspaceSplitter.setPointerCapture(event.pointerId);
  document.body.classList.add('resizing-panels');
});
workspaceSplitter.addEventListener('pointermove', (event) => {
  if (!resizingPanel) return;
  setPanelWidth(event.clientX - workspace.getBoundingClientRect().left);
});

function finishPanelResize() {
  if (!resizingPanel) return;
  resizingPanel = false;
  document.body.classList.remove('resizing-panels');
  persistPanelWidth();
}

workspaceSplitter.addEventListener('pointerup', finishPanelResize);
workspaceSplitter.addEventListener('pointercancel', finishPanelResize);
workspaceSplitter.addEventListener('lostpointercapture', finishPanelResize);
workspaceSplitter.addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const { minimum, maximum } = panelWidthBounds();
  const step = event.shiftKey ? 40 : 16;
  const width = event.key === 'Home' ? minimum : event.key === 'End' ? maximum :
    currentPanelWidth() + (event.key === 'ArrowRight' ? step : -step);
  setPanelWidth(width);
  persistPanelWidth();
});

window.addEventListener('resize', () => {
  if (preferredPanelWidth !== undefined) setPanelWidth(preferredPanelWidth, false);
  else updateSplitterValue();
});

function renderSavedWorktrees(repositories, selectedPath = savedRepositories.value) {
  savedRepositoriesRevision += 1;
  savedWorktrees = repositories;
  savedRepoGroups = window.VisorGitSavedRepoLabels.describeSavedRepositories(repositories);
  savedRepositories.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = repositories.length ? 'Selecciona un repositorio guardado' : 'Todavía no hay repositorios guardados';
  savedRepositories.append(placeholder);

  for (const { name, members, grouped } of savedRepoGroups) {
    if (grouped) {
      const groupOption = document.createElement('option');
      groupOption.value = `group:${name}`;
      groupOption.textContent = `${name} · ${members.length} worktrees`;
      savedRepositories.append(groupOption);
    }
    for (const { path, selectedLabel } of members) {
      const option = document.createElement('option');
      option.value = path;
      option.textContent = selectedLabel;
      savedRepositories.append(option);
    }
  }

  savedRepositories.value = [...savedRepositories.options].some(({ value }) => value === selectedPath) ? selectedPath : '';
  syncSavedRepoPicker();
  renderSavedRepoOptions();
  updateSavedWorktreeButtons();
}

function normalizeSearchText(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
}

function syncSavedRepoPicker() {
  const selected = savedRepositories.selectedOptions[0];
  savedRepoLabel.textContent = selected?.textContent ||
    (savedWorktrees.length ? 'Selecciona un repositorio guardado' : 'Todavía no hay repositorios guardados');
  savedRepoTrigger.title = selected?.value && !selected.value.startsWith('group:') ? selected.value : '';
  savedRepoTrigger.setAttribute('aria-label', `Repositorios guardados: ${savedRepoLabel.textContent}`);
}

function renderSavedRepoOptions() {
  const query = normalizeSearchText(savedRepoSearch.value.trim());
  savedRepoOptions.replaceChildren();
  for (const { name, members, grouped } of savedRepoGroups) {
    const groupMatches = !query || normalizeSearchText(name).includes(query);
    const showGroup = grouped && groupMatches;
    if (showGroup) {
      appendSavedRepoOption(`group:${name}`, name, { count: `${members.length} worktrees` });
    }
    for (const member of members) {
      if (!groupMatches && ![member.selectedLabel, member.path].some((value) => normalizeSearchText(value).includes(query))) continue;
      appendSavedRepoOption(member.path, showGroup ? member.label : member.selectedLabel, {
        title: member.path,
        child: showGroup,
        accessibleLabel: member.selectedLabel,
      });
    }
  }
  savedRepoEmpty.hidden = savedRepoOptions.childElementCount > 0;
}

function appendSavedRepoOption(value, label, { title, count, child = false, accessibleLabel }) {
  const item = document.createElement('li');
  item.className = 'saved-repo-option';
  item.classList.toggle('saved-repo-member', child);
  item.setAttribute('role', 'option');
  item.setAttribute('aria-selected', String(savedRepositories.value === value));
  item.tabIndex = 0;
  item.dataset.savedRepoValue = value;
  if (title) item.title = title;
  if (accessibleLabel) item.setAttribute('aria-label', accessibleLabel);
  const name = document.createElement('span');
  name.className = 'saved-repo-name';
  name.textContent = label;
  item.append(name);
  if (count) {
    const total = document.createElement('span');
    total.className = 'saved-repo-count';
    total.textContent = count;
    item.append(total);
  }
  savedRepoOptions.append(item);
}

function openSavedRepoPicker() {
  if (savedRepoTrigger.disabled) return;
  savedRepoPopup.hidden = false;
  savedRepoTrigger.setAttribute('aria-expanded', 'true');
  savedRepoSearch.value = '';
  renderSavedRepoOptions();
  savedRepoSearch.focus();
}

function closeSavedRepoPicker(returnFocus = false) {
  if (savedRepoPopup.hidden) return;
  savedRepoPopup.hidden = true;
  savedRepoTrigger.setAttribute('aria-expanded', 'false');
  if (returnFocus) savedRepoTrigger.focus();
}

function updateSavedWorktreeButtons() {
  const busy = opening || writing;
  const canEdit = !busy && selectedSavedWorktree()?.type === 'worktree';
  savedRepositories.disabled = busy || !savedWorktrees.length;
  savedRepoTrigger.disabled = savedRepositories.disabled;
  addSavedButton.disabled = busy;
  renameSavedButton.disabled = !canEdit;
  removeSavedButton.disabled = !canEdit;
  updateFileActionButtons();
}

function repositoryActionPath() {
  return activeView?.type === 'worktree' ? activeView.members[0]?.path : undefined;
}

function updateFileActionButtons() {
  const file = diffSelection?.file;
  const available = !opening && !writing && (file ? !file.unsupportedPath : Boolean(repositoryActionPath()));
  const exists = !file || (file.worktreeStatus !== 'D' && (file.indexStatus !== 'D' || file.untracked));
  const subject = file ? 'archivo' : 'repositorio';
  for (const button of fileActionButtons) {
    const action = button.dataset.fileAction;
    button.disabled = !available || (action === 'open-code' && !exists);
    if (action === 'copy-absolute') button.textContent = 'Copiar ruta del ' + subject;
    if (action === 'copy-relative') button.textContent = 'Copiar ruta relativa del ' + subject;
    if (action === 'show-explorer') button.textContent = 'Abrir carpeta del ' + subject;
  }
}

repositoryActions.addEventListener('toggle', () => {
  if (repositoryActions.open) updateFileActionButtons();
});

savedRepoTrigger.addEventListener('click', () => {
  if (savedRepoPopup.hidden) openSavedRepoPicker();
  else closeSavedRepoPicker();
});
savedRepoTrigger.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowDown' || savedRepoTrigger.disabled) return;
  event.preventDefault();
  openSavedRepoPicker();
});
branch.addEventListener('click', () => {
  if (branchPopup.hidden) void openBranchPicker();
  else closeBranchPicker();
});
branch.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowDown' || branchPicker.hidden) return;
  event.preventDefault();
  void openBranchPicker();
});
branchSearch.addEventListener('input', renderBranchOptions);
branchPicker.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || branchPopup.hidden) return;
  event.preventDefault();
  closeBranchPicker(true);
});
savedRepoSearch.addEventListener('input', renderSavedRepoOptions);
savedRepoSearch.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeSavedRepoPicker(true);
  } else if (event.key === 'ArrowDown') {
    const first = savedRepoOptions.querySelector('[role="option"]');
    if (first) {
      event.preventDefault();
      first.focus();
    }
  }
});
savedRepoOptions.addEventListener('click', (event) => {
  const option = event.target.closest('[role="option"]');
  if (!option) return;
  const value = option.dataset.savedRepoValue;
  const changed = savedRepositories.value !== value;
  savedRepositories.value = value;
  syncSavedRepoPicker();
  closeSavedRepoPicker(true);
  if (changed) savedRepositories.dispatchEvent(new Event('change'));
});
savedRepoOptions.addEventListener('keydown', (event) => {
  const current = event.target.closest('[role="option"]');
  if (!current) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeSavedRepoPicker(true);
    return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const options = [...savedRepoOptions.querySelectorAll('[role="option"]')];
  const index = options.indexOf(current);
  const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 :
    Math.max(0, Math.min(options.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
  event.preventDefault();
  if (event.key === 'ArrowUp' && index === 0) savedRepoSearch.focus();
  else options[nextIndex]?.focus();
});

repositoryMenu.addEventListener('click', (event) => {
  if (!event.target.closest('button:enabled')) return;
  repositoryActions.open = false;
  repositoryMenuTrigger.focus();
}, { capture: true });

showShortcutsButton.addEventListener('click', () => {
  shortcutsDialog.showModal();
  closeShortcutsButton.focus();
});
closeShortcutsButton.addEventListener('click', () => shortcutsDialog.close());
shortcutsDialog.addEventListener('close', () => repositoryMenuTrigger.focus());

document.addEventListener('pointerdown', (event) => {
  if (!savedRepoPicker.contains(event.target)) closeSavedRepoPicker();
  if (!branchPicker.contains(event.target)) closeBranchPicker();
  if (!repositoryActions.contains(event.target)) repositoryActions.open = false;
});
document.addEventListener('focusin', (event) => {
  if (!savedRepoPicker.contains(event.target)) closeSavedRepoPicker();
  if (!branchPicker.contains(event.target)) closeBranchPicker();
});

repositoryActions.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !repositoryActions.open) return;
  event.preventDefault();
  repositoryActions.open = false;
  repositoryMenuTrigger.focus();
});

for (const button of fileActionButtons) {
  button.addEventListener('click', async () => {
    const path = diffSelection?.worktreePath ?? repositoryActionPath();
    if (!path || opening || writing) return;
    try {
      await window.visorgit.runFileAction(path, diffSelection?.file.id ?? null, button.dataset.fileAction);
    } catch {
      showWorktreeError('No se pudo ejecutar la acción del archivo.');
    }
  });
}

function selectedSavedWorktree() {
  const value = savedRepositories.value;
  if (value.startsWith('group:')) return { type: 'group', name: value.slice('group:'.length) };
  return value ? { type: 'worktree', path: value } : undefined;
}

function resetWorktreeView() {
  worktreeSession = undefined;
  activeView = undefined;
  syncHistoryView();
  rangeSelection = new Set();
  rangeAnchor = undefined;
  showWorktreeError();
  closeBranchPicker();
  branchPicker.hidden = true;
  branch.title = '';
  files.replaceChildren();
  pendingCommits.replaceChildren();
  pendingCommits.hidden = true;
  checkedFiles.clear();
  for (const button of [fetchButton, commitButton, pushButton]) resetButtonFeedback(button);
  operationStatus.textContent = '';
  resetDiff();
  updateSavedWorktreeButtons();
  updateGitButtons();
}

function prepareWorktreeOpen(messageText) {
  opening = true;
  resetWorktreeView();
  message.textContent = messageText;
  message.hidden = false;
}

function finishWorktreeOpen() {
  opening = false;
  updateSavedWorktreeButtons();
  updateGitButtons();
}

savedRepositories.addEventListener('change', () => {
  syncSavedRepoPicker();
  renderSavedRepoOptions();
  updateSavedWorktreeButtons();
  const selection = selectedSavedWorktree();
  if (!selection || opening || writing) return;
  if (selection.type === 'group') {
    void openSavedGroup(selection.name);
    return;
  }
  void openSelectedWorktree(selection.path);
});

addSavedButton.addEventListener('click', async () => {
  if (opening || writing) return;
  opening = true;
  updateSavedWorktreeButtons();
  updateGitButtons();
  let path;
  try {
    const result = await window.visorgit.chooseWorktreeFolder();
    if (result.error) showWorktreeError(result.error);
    path = result.path;
  } catch {
    showWorktreeError('No se pudo abrir el selector de carpetas.');
  } finally {
    finishWorktreeOpen();
  }
  if (path) {
    savedRepositories.value = '';
    syncSavedRepoPicker();
    await openSelectedWorktree(path);
  }
});

removeSavedButton.addEventListener('click', async () => {
  const selection = selectedSavedWorktree();
  if (selection?.type !== 'worktree') return;
  const { path } = selection;
  const session = worktreeSession;
  removeSavedButton.disabled = true;
  try {
    const result = await window.visorgit.removeSavedWorktree(path);
    if (result.canceled) return;
    showWorktreeError(result.error);
    if (!result.error && worktreeSession === session && savedRepositories.value === path) {
      resetWorktreeView();
      commitMessage.value = '';
      message.hidden = true;
      if (localStorage.getItem(lastRepositoryKey) === path) localStorage.removeItem(lastRepositoryKey);
    }
    if (result.repositories) renderSavedWorktrees(result.repositories);
  } catch {
    showWorktreeError('No se pudo eliminar el repositorio de la lista.');
  } finally {
    updateSavedWorktreeButtons();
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
  row.className = 'file-row';
  const select = document.createElement('button');
  select.type = 'button';
  select.className = 'file-select';
  select.dataset.fileId = file.id;
  select.dataset.worktreePath = worktreePath;
  select.classList.toggle('range-selected', rangeSelection.has(fileSelectionKey(worktreePath, file.id)));
  select.setAttribute('aria-pressed', 'false');
  select.addEventListener('click', (event) => {
    handleFileClick(event, file, select, worktreePath, worktreeLabel, showWorktreeContext);
  });
  const path = document.createElement('bdi');
  path.className = 'file-path';
  path.textContent = file.path;
  const statuses = [];
  if (file.conflict) {
    statuses.push(`Conflicto · ${file.indexStatus}${file.worktreeStatus}`);
  } else {
    if (file.indexStatus) statuses.push(`Preparado · ${changes[file.indexStatus] ?? file.indexStatus}`);
    if (file.worktreeStatus) statuses.push(`Pendiente · ${changes[file.worktreeStatus] ?? file.worktreeStatus}`);
  }
  if (file.untracked) statuses.push('Sin seguimiento');

  const statusKind = file.indexStatus === 'D' || file.worktreeStatus === 'D'
    ? 'deleted'
    : file.untracked || file.indexStatus === 'A' || file.worktreeStatus === 'A'
      ? 'added'
      : 'modified';
  const statusIcon = document.createElement('span');
  statusIcon.className = `file-status-icon ${statusKind}`;
  statusIcon.setAttribute('role', 'img');
  statusIcon.setAttribute('aria-label', statuses.join('; ') || 'Cambio');
  statusIcon.title = statuses.join('; ') || 'Cambio';

  select.append(path, statusIcon);
  row.append(select);
  if (!file.submodule && !file.unsupportedPath && !file.path.endsWith('/')) {
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'commit-file';
    checkbox.dataset.path = worktreePath;
    checkbox.dataset.id = file.id;
    checkbox.checked = checkedFiles.has(fileSelectionKey(worktreePath, file.id));
    checkbox.setAttribute('aria-label', file.conflict
      ? `Marcar ${file.path} como resuelto e incluirlo en el commit`
      : `Incluir ${file.path} en el commit`);
    if (file.conflict) checkbox.title = 'El commit usará el contenido actual para resolver este archivo.';
    row.prepend(checkbox);
  }
  return row;
}

function handleFileClick(event, file, button, worktreePath, worktreeLabel, showWorktreeContext) {
  const clicked = { worktreePath, fileId: file.id };
  if (event.shiftKey) {
    const visibleFiles = [...files.querySelectorAll('.file-select')].map((fileButton) => ({
      button: fileButton,
      worktreePath: fileButton.dataset.worktreePath,
      fileId: fileButton.dataset.fileId,
    }));
    const selection = fileSelection.getFileSelectionRange(visibleFiles, rangeAnchor, clicked);
    rangeAnchor = selection.anchor;
    rangeSelection = new Set(selection.files.map(({ worktreePath: path, fileId }) => fileSelectionKey(path, fileId)));
  } else if (event.ctrlKey) {
    rangeAnchor = clicked;
    rangeSelection = fileSelection.toggleVisualSelection(rangeSelection, fileSelectionKey(worktreePath, file.id));
  } else {
    rangeAnchor = clicked;
    rangeSelection = new Set([fileSelectionKey(worktreePath, file.id)]);
  }

  updateRangeSelectionStyles();
  selectDiffFile(file, button, worktreePath, worktreeLabel, showWorktreeContext);
}

function fileSelectionKey(worktreePath, fileId) {
  return JSON.stringify([worktreePath, fileId]);
}

function updateRangeSelectionStyles() {
  for (const button of files.querySelectorAll('.file-select')) {
    button.classList.toggle('range-selected', rangeSelection.has(fileSelectionKey(button.dataset.worktreePath, button.dataset.fileId)));
  }
}

function reconcileRangeSelection() {
  const buttons = [...files.querySelectorAll('.file-select')];
  const visibleKeys = new Set(buttons.map(({ dataset }) => fileSelectionKey(dataset.worktreePath, dataset.fileId)));
  rangeSelection = new Set([...rangeSelection].filter((key) => visibleKeys.has(key)));
  if (rangeAnchor && !visibleKeys.has(fileSelectionKey(rangeAnchor.worktreePath, rangeAnchor.fileId))) {
    rangeAnchor = undefined;
  }
  updateRangeSelectionStyles();
}

function pendingBranches() {
  return (activeView?.members ?? []).filter(({ push }) => push && (push.publish || push.ahead > 0));
}

function incomingDescription(behind) {
  return behind === 1 ? '1 commit remoto pendiente' : `${behind} commits remotos pendientes`;
}

function updateGitButtons() {
  const checkboxes = [...files.querySelectorAll('.commit-file')];
  const busy = writing || opening || manualFetch;
  const partial = partialCommitSelection();
  const lineButtons = diffLines.querySelectorAll('.diff-line-toggle');
  for (const button of lineButtons) button.disabled = busy;
  for (const checkbox of checkboxes) {
    checkbox.disabled = writing;
    const matches = partial && partial.path === checkbox.dataset.path && partial.id === checkbox.dataset.id;
    if (matches) {
      checkbox.dataset.lineSelection = '';
      checkbox.checked = partial.lines.length === lineButtons.length;
      checkbox.indeterminate = !checkbox.checked;
    } else if ('lineSelection' in checkbox.dataset) {
      delete checkbox.dataset.lineSelection;
      checkbox.checked = false;
      checkbox.indeterminate = false;
    }
  }
  checkedFiles = new Set(checkboxes.filter((checkbox) => checkbox.checked && !('lineSelection' in checkbox.dataset))
    .map(({ dataset }) => fileSelectionKey(dataset.path, dataset.id)));
  updateDiffLineSelection();
  const selected = partial ? 1 : checkedFiles.size;
  const members = activeView?.members ?? [];
  const total = members.reduce((sum, member) => sum + (member.files?.length ?? 0), 0);
  const incoming = members.reduce((sum, member) => sum + (member.push?.behind ?? 0), 0);
  const isGroup = activeView?.type === 'group';
  changesGroup.hidden = !isGroup;
  changesGroup.textContent = isGroup ? `Cambios del grupo: ${activeView.groupName}` : '';
  selectAllFiles.hidden = !activeView;
  selectAllFiles.disabled = busy || !checkboxes.length;
  selectAllFiles.checked = !partial && checkboxes.length > 0 && selected === checkboxes.length;
  selectAllFiles.indeterminate = selected > 0 && !selectAllFiles.checked;
  fileSelectionLabel.textContent = activeView
    ? `${total} ${total === 1 ? 'archivo modificado' : 'archivos modificados'}${selected ? ` (${selected}/${total} seleccionados)` : ''}`
    : 'Archivos con cambios';
  commitButton.disabled = busy || (!partial && !checkedFiles.size) || !commitMessage.value.trim();
  pushButton.disabled = busy || !pendingBranches().length;
  fetchButton.disabled = busy || checkingRemote || !members.length;
  fetchCount.hidden = !incoming;
  fetchCount.textContent = incoming;
  for (const button of pendingCommits.querySelectorAll('.revert-pending')) button.disabled = busy;
  if (!fetchButton.dataset.feedback && !fetchButton.dataset.operationError) {
    fetchButton.title = incoming ? incomingDescription(incoming) : 'Descargar e integrar cambios desde origin';
  }
}

function resetButtonFeedback(button) {
  clearTimeout(feedbackTimers.get(button));
  feedbackTimers.delete(button);
  delete button.dataset.feedback;
  delete button.dataset.operationError;
  button.removeAttribute('title');
  button.removeAttribute('aria-busy');
}

function showButtonFeedback(button, state, message) {
  resetButtonFeedback(button);
  button.dataset.feedback = state;
  operationStatus.textContent = message;
  if (state === 'loading') {
    button.setAttribute('aria-busy', 'true');
    return;
  }

  if (state === 'error') {
    button.dataset.operationError = 'true';
    button.title = message;
  }
  feedbackTimers.set(button, setTimeout(() => {
    if (state === 'error') {
      delete button.dataset.feedback;
      feedbackTimers.delete(button);
    } else {
      resetButtonFeedback(button);
      updateGitButtons();
    }
  }, state === 'success' ? 1500 : 3000));
}

function operationResult(result, success) {
  if (result.error) return { state: 'error', message: result.error };
  if (result.cancelled) return { state: 'success', message: result.message ?? 'Operación cancelada.', cancelled: true };
  if (result.skipped) return { state: 'error', message: 'Espera a que termine la operación en curso.' };
  const failed = result.results.some(({ error }) => error);
  const lines = result.results.map((entry) => {
    const status = entry.error || (entry.cancelled
      ? entry.cancelledMessage ?? 'Fetch completado. Pull cancelado y cambios locales conservados.'
      : entry.warning || success(entry));
    return result.results.length > 1 ? `${entry.path}\n${status}` : status;
  });
  return { state: failed ? 'error' : 'success', message: lines.join('\n\n') };
}

function clearLineSelectionFor(checkboxes) {
  for (const checkbox of checkboxes) {
    if (!('lineSelection' in checkbox.dataset)) continue;
    delete checkbox.dataset.lineSelection;
    checkbox.indeterminate = false;
    diffSelection?.lines?.clear();
    for (const button of diffLines.querySelectorAll('.diff-line-toggle[aria-pressed="true"]')) {
      button.setAttribute('aria-pressed', 'false');
      button.closest('tr').classList.remove('diff-line-selected');
    }
  }
}

files.addEventListener('change', (event) => {
  if (event.target.matches('.commit-file')) clearLineSelectionFor([event.target]);
  updateGitButtons();
});
files.addEventListener('keydown', (event) => {
  if (event.key !== ' ' || event.altKey || event.ctrlKey || event.metaKey) return;
  const button = event.target.closest('.file-select');
  if (!button) return;

  event.preventDefault();
  if (event.repeat) return;
  const key = fileSelectionKey(button.dataset.worktreePath, button.dataset.fileId);
  if (!rangeSelection.has(key)) {
    rangeSelection = new Set([key]);
    rangeAnchor = { worktreePath: button.dataset.worktreePath, fileId: button.dataset.fileId };
    updateRangeSelectionStyles();
  }
  const selectedButtons = [...files.querySelectorAll('.file-select.range-selected')];
  const checkboxes = selectedButtons
    .map((selectedButton) => selectedButton.closest('.file-row')?.querySelector('.commit-file'))
    .filter(Boolean);
  fileSelection.toggleCommitCheckboxes(checkboxes);
  clearLineSelectionFor(checkboxes.filter((checkbox) => !checkbox.disabled));
  updateGitButtons();
});
document.addEventListener('keydown', (event) => {
  keyboardShortcuts.handleKeyboardShortcut(event, {
    dialogOpen: Boolean(document.querySelector('dialog[open]')),
    commitEnabled: !changesView.hidden && !commitButton.disabled,
    pushEnabled: !changesView.hidden && !pushButton.disabled,
    onCommit: () => commitButton.click(),
    onPush: () => pushButton.click(),
    onOpenProject: async () => {
      const path = repositoryActionPath();
      if (!path || opening || writing) return;
      try {
        await window.visorgit.runFileAction(path, null, 'open-code');
      } catch {
        showWorktreeError('No se pudo abrir el proyecto en Visual Studio Code.');
      }
    },
  });
});
selectAllFiles.addEventListener('change', () => {
  const checkboxes = files.querySelectorAll('.commit-file:enabled');
  clearLineSelectionFor(checkboxes);
  for (const checkbox of checkboxes) checkbox.checked = selectAllFiles.checked;
  updateGitButtons();
});
commitMessage.addEventListener('input', updateGitButtons);

async function checkRemote(manual = false) {
  if (fetchButton.disabled || !worktreeSession) return;
  if (!manual && !activeView?.members.some(({ push }) => push)) return;
  const session = worktreeSession;
  checkingRemote = true;
  manualFetch = manual;
  updateGitButtons();
  if (manual) showButtonFeedback(fetchButton, 'loading', 'Descargando e integrando cambios…');

  let feedback;
  try {
    const result = await window.visorgit.fetchWorktrees(manual);
    if (session !== worktreeSession) return;
    if (manual) {
      feedback = operationResult(result, () => 'Fetch y pull completados.');
    }
    if (!result.skipped) await refreshWorktree();
  } catch {
    feedback = { state: 'error', message: 'No se pudo completar Fetch / Pull.' };
  } finally {
    checkingRemote = false;
    manualFetch = false;
    if (manual && session === worktreeSession && feedback) {
      showButtonFeedback(fetchButton, feedback.state, feedback.message);
    }
    updateGitButtons();
  }
}

fetchButton.addEventListener('click', () => void checkRemote(true));
setInterval(() => void checkRemote(), 120_000);

async function runGitOperation(button, { working, failure, success, run, clearMessage = false, afterSuccess }) {
  writing = true;
  commitMessage.readOnly = true;
  updateSavedWorktreeButtons();
  updateGitButtons();
  showButtonFeedback(button, 'loading', working);
  let feedback;
  try {
    feedback = operationResult(await run(), success);
    if (feedback.state === 'success' && clearMessage && !feedback.cancelled) commitMessage.value = '';
  } catch {
    feedback = { state: 'error', message: failure };
  } finally {
    await refreshWorktree();
    writing = false;
    commitMessage.readOnly = false;
    showButtonFeedback(button, feedback.state, feedback.message);
    finishWorktreeOpen();
    if (feedback.state === 'success' && !feedback.cancelled) afterSuccess?.();
  }
}

commitForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (commitButton.disabled) return;
  const message = commitMessage.value.trim();
  const partial = partialCommitSelection();
  const selections = partial ? [partial] : [...files.querySelectorAll('.commit-file:checked')].map(({ dataset }) => ({
    path: dataset.path,
    id: dataset.id,
  }));
  void runGitOperation(commitButton, {
    working: 'Creando commit local…',
    failure: 'No se pudo confirmar el resultado del commit. Revisa el estado de Git.',
    success: ({ branch }) => `Commit creado en ${branch}.`,
    run: () => window.visorgit.commitFiles(selections, message),
    clearMessage: true,
    afterSuccess: () => {
      if (partial && diffSelection?.worktreePath === partial.path && diffSelection.file.id === partial.id) {
        loadDiff(diffSelection.file.views[0]);
      }
    },
  });
});

function pushSelectedBranches(selections) {
  void runGitOperation(pushButton, {
    working: 'Verificando el remoto antes del push…',
    failure: 'No se pudo confirmar el resultado del push. Revisa el estado de Git.',
    success: ({ branch }) => `Push completado en ${branch}.`,
    run: () => window.visorgit.pushBranches(selections),
  });
}

function pushSelection({ path, branch, head, push }) {
  return { path, branch, head, key: push.key };
}

pushButton.addEventListener('click', () => {
  if (pushButton.disabled) return;
  const branches = pendingBranches();
  if (activeView.type === 'worktree') {
    pushSelectedBranches(branches.map(pushSelection));
    return;
  }

  pushBranches.replaceChildren();
  for (const worktree of branches) {
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'commit-file';
    checkbox.value = JSON.stringify(pushSelection(worktree));
    const text = document.createElement('span');
    const { branch, path, push } = worktree;
    text.textContent = `${branch} → ${push.remote}/${push.ref.slice('refs/heads/'.length)}\n${path}\n${pushDescription(push)}`;
    label.append(checkbox, text);
    pushBranches.append(label);
  }
  confirmPushButton.disabled = true;
  pushDialog.showModal();
});

pushBranches.addEventListener('change', () => {
  confirmPushButton.disabled = !pushBranches.querySelector('input:checked');
});
document.querySelector('#cancel-push').addEventListener('click', () => pushDialog.close());
pushBranchesForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (confirmPushButton.disabled || writing || opening) return;
  const selections = [...pushBranches.querySelectorAll('input:checked')].map(({ value }) => JSON.parse(value));
  pushDialog.close();
  pushSelectedBranches(selections);
});

function showWorktreeError(error = '') {
  errorMessage.textContent = error;
  errorMessage.hidden = !error;
}

function renderWorktree(result) {
  showWorktreeError();
  activeView = { type: 'worktree', members: [result] };
  syncHistoryView();
  renderPendingCommits();
  renderBranchIndicator([result]);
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
    const button = row.querySelector('.file-select');
    if (file.id === focusedId && result.path === focusedPath) focusedButton = button;
    if (file.id === diffSelection?.file.id && result.path === diffSelection.worktreePath) {
      retained = { path: result.path, file, button };
    }
    rows.append(row);
  }
  files.replaceChildren(rows);
  reconcileRangeSelection();
  updateGitButtons();
  files.scrollTop = scrollTop;
  focusedButton?.focus({ preventScroll: true });
  if (retained) retainDiffFile(retained.path, retained.path, retained.file, retained.button, false);
  else if (diffSelection) resetDiff();
  updateFileActionButtons();
}

function worktreeBranch(result) {
  const name = result.branch ?? (result.head ? `HEAD separado · ${result.head.slice(0, 7)}` : 'Sin commits');
  const pending = pushDescription(result.push);
  const incoming = result.push?.behind ? incomingDescription(result.push.behind) : '';
  return [name, pending, incoming].filter(Boolean).join(' · ');
}

function renderBranchIndicator(members, grouped = false) {
  closeBranchPicker();
  const available = members.filter(({ error }) => !error).map((member) => ({
    member,
    name: member.branch ?? (member.head ? `HEAD separado · ${member.head.slice(0, 7)}` : 'Sin commits'),
  }));
  if (!available.length) {
    branchPicker.hidden = true;
    branch.title = '';
    return;
  }

  const names = [...new Set(available.map(({ name }) => name))];
  branchLabel.textContent = names.length > 1 ? 'Ramas' : 'Rama';
  branchName.textContent = grouped ? names.join(' · ') : worktreeBranch(available[0].member);
  branch.title = grouped
    ? available.map(({ member, name }) => `${member.name || member.path}\n${worktreeBranch(member)}`).join('\n\n')
    : `Rama ${worktreeBranch(available[0].member)}`;
  branch.setAttribute('aria-label', `${names.length > 1 ? 'Ramas' : 'Rama actual'}: ${names.join(', ')}`);
  branchPicker.hidden = false;
}

function closeBranchPicker(returnFocus = false) {
  if (branchPopup.hidden) return;
  branchListRevision += 1;
  branchPopup.hidden = true;
  branch.setAttribute('aria-expanded', 'false');
  if (returnFocus) branch.focus();
}

async function openBranchPicker() {
  if (branchPicker.hidden || !activeView?.members.length) return;
  branchSearch.value = '';
  branchEntries = null;
  branchOptions.replaceChildren();
  branchEmpty.textContent = 'Cargando ramas…';
  branchEmpty.hidden = false;
  branchPopup.hidden = false;
  branch.setAttribute('aria-expanded', 'true');
  branchSearch.focus();

  const revision = ++branchListRevision;
  const members = activeView.members.filter(({ error }) => !error);
  try {
    const result = await window.visorgit.readBranches(members.map(({ path }) => path));
    if (revision !== branchListRevision || branchPopup.hidden) return;
    if (result.error) {
      branchEntries = [];
      branchEmpty.textContent = result.error;
      return;
    }
    branchEntries = result.results.map((item) => ({
      member: members.find(({ path }) => path === item.path),
      branches: item.branches ?? [],
      error: item.error,
    })).filter(({ member }) => member);
    renderBranchOptions();
  } catch {
    if (revision !== branchListRevision || branchPopup.hidden) return;
    branchEntries = [];
    branchEmpty.textContent = 'No se pudieron leer las ramas del proyecto.';
    branchEmpty.hidden = false;
  }
}

function renderBranchOptions() {
  if (!Array.isArray(branchEntries)) return;
  const query = normalizeSearchText(branchSearch.value.trim());
  const showWorktreeNames = branchEntries.length > 1;
  branchOptions.replaceChildren();
  let count = 0;

  for (const { member, branches, error } of branchEntries) {
    const worktreeName = member.name || member.path;
    const matches = (branch) => !query || normalizeSearchText(`${branch.name} ${worktreeName}`).includes(query);
    const sections = branchSections(branches).map((section) => ({
      ...section,
      branches: section.branches.filter(matches),
    })).filter(({ branches: sectionBranches }) => sectionBranches.length > 0);
    const showError = error && (!query || normalizeSearchText(worktreeName).includes(query));
    if (!sections.length && !showError) continue;

    if (showWorktreeNames) {
      const heading = document.createElement('li');
      heading.className = 'branch-option-heading';
      heading.textContent = worktreeName;
      branchOptions.append(heading);
    }

    if (error) {
      const item = document.createElement('li');
      item.className = 'branch-option branch-option-error';
      item.textContent = error;
      branchOptions.append(item);
      count += 1;
      continue;
    }

    for (const section of sections) {
      const heading = document.createElement('li');
      heading.className = 'branch-category-heading';
      heading.textContent = section.title;
      branchOptions.append(heading);

      for (const item of section.branches) {
        const row = document.createElement('li');
        row.className = 'branch-option';
        if (item.current) {
          row.classList.add('branch-option-current');
          row.setAttribute('aria-current', 'true');
        }
        const marker = document.createElement('span');
        marker.className = 'branch-option-marker';
        marker.textContent = item.current ? '✓' : '';
        marker.setAttribute('aria-hidden', 'true');
        const name = document.createElement('span');
        name.className = 'branch-option-name';
        name.textContent = item.name;
        const age = document.createElement('span');
        age.className = 'branch-option-age';
        age.textContent = formatBranchAge(item.updatedAt);
        row.append(marker, name, age);
        branchOptions.append(row);
        count += 1;
      }
    }
  }

  branchEmpty.textContent = query ? 'No hay ramas que coincidan.' : 'Este proyecto todavía no tiene ramas.';
  branchEmpty.hidden = count > 0;
}

function branchSections(branches) {
  const localNames = new Set(branches.filter(({ kind }) => kind === 'local').map(({ name }) => name));
  const visible = branches.filter((item) => item.kind !== 'remote' ||
    !localNames.has(item.name.slice(item.name.indexOf('/') + 1)));
  const defaultBranch = visible.find(({ default: isDefault }) => isDefault);
  const remaining = visible.filter(({ default: isDefault }) => !isDefault);
  const cutoff = Date.now() / 1000 - 3 * 24 * 60 * 60;
  const recent = remaining.filter(({ updatedAt }) => Number.isFinite(updatedAt) && updatedAt >= cutoff);
  const recentRefs = new Set(recent);
  const other = remaining.filter((item) => !recentRefs.has(item));
  return [
    { title: 'Rama predeterminada', branches: defaultBranch ? [defaultBranch] : [] },
    { title: 'Ramas recientes', branches: recent },
    { title: 'Otras ramas', branches: other },
  ].filter(({ branches: sectionBranches }) => sectionBranches.length > 0);
}

function formatBranchAge(updatedAt) {
  if (!Number.isFinite(updatedAt)) return 'Sin commits';
  const seconds = Math.max(0, Math.floor(Date.now() / 1000 - updatedAt));
  if (seconds < 60) return 'hace menos de un minuto';
  const units = [
    ['minute', 60],
    ['hour', 60 * 60],
    ['day', 24 * 60 * 60],
    ['month', 30 * 24 * 60 * 60],
    ['year', 365 * 24 * 60 * 60],
  ];
  let selected = units[0];
  for (const unit of units) {
    if (seconds < unit[1]) break;
    selected = unit;
  }
  return branchRelativeTime.format(-Math.floor(seconds / selected[1]), selected[0]);
}

function pushDescription(push) {
  if (push?.publish) return 'Publicar rama';
  if (push?.ahead === 1) return '1 commit pendiente';
  return push?.ahead > 1 ? `${push.ahead} commits pendientes` : '';
}

function renderWorktreeGroup(groupName, members) {
  showWorktreeError();
  activeView = { type: 'group', groupName, members };
  syncHistoryView();
  renderPendingCommits();
  renderBranchIndicator(members, true);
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
      const button = row.querySelector('.file-select');
      if (file.id === focusedId && member.path === focusedPath) focusedButton = button;
      if (file.id === diffSelection?.file.id && member.path === diffSelection.worktreePath) {
        retained = { path: member.path, label, file, button };
      }
      rows.append(row);
    }
  }

  files.replaceChildren(rows);
  reconcileRangeSelection();
  updateGitButtons();
  files.scrollTop = scrollTop;
  focusedButton?.focus({ preventScroll: true });
  if (retained) retainDiffFile(retained.path, retained.label, retained.file, retained.button, true);
  else if (diffSelection) resetDiff();
  updateFileActionButtons();
}

function renderPendingCommits() {
  pendingCommits.replaceChildren();
  const members = (activeView?.members ?? []).filter(({ push }) =>
    push?.pendingCommit && (push.publish || push.ahead > 0));
  pendingCommits.hidden = members.length === 0;

  for (const member of members) {
    const card = document.createElement('article');
    card.className = 'pending-commit';
    const copy = document.createElement('div');
    copy.className = 'pending-commit-copy';

    if (activeView?.type === 'group') {
      const context = document.createElement('span');
      context.className = 'pending-worktree';
      context.textContent = member.name || member.path;
      copy.append(context);
      if (member.name) {
        const path = document.createElement('span');
        path.className = 'pending-worktree-path';
        path.textContent = member.path;
        copy.append(path);
      }
    }

    const title = document.createElement('strong');
    title.className = 'pending-commit-title';
    title.textContent = 'Commit pendiente:';
    const commitMessage = document.createElement('p');
    commitMessage.className = 'pending-commit-message';
    commitMessage.textContent = member.push.pendingCommit.message || '(sin mensaje)';
    copy.append(title, commitMessage);

    const revert = document.createElement('button');
    revert.type = 'button';
    revert.className = 'revert-pending';
    revert.textContent = 'Revertir';
    revert.disabled = writing || opening;
    revert.title = 'Deshacer este commit y dejar sus cambios preparados';
    revert.setAttribute('aria-label', `Revertir el commit pendiente de ${member.name || member.path}`);
    revert.addEventListener('click', () => void revertPendingCommit(member));
    card.append(copy, revert);
    pendingCommits.append(card);
  }
}

async function revertPendingCommit(member) {
  if (writing || opening || !member.push?.pendingCommit) return;
  const session = worktreeSession;
  const { pendingCommit } = member.push;
  writing = true;
  updateSavedWorktreeButtons();
  updateGitButtons();

  let error;
  try {
    const result = await window.visorgit.revertPendingCommit({
      path: member.path,
      branch: member.branch,
      head: member.head,
      key: member.push.key,
      commitHash: pendingCommit.hash,
    });
    const feedback = operationResult(result, ({ branch }) => `Commit revertido en ${branch}; sus cambios quedaron preparados.`);
    if (feedback.state === 'error') error = feedback.message;
  } catch {
    error = 'No se pudo revertir el commit pendiente.';
  } finally {
    if (session === worktreeSession) await refreshWorktree();
    writing = false;
    updateSavedWorktreeButtons();
    updateGitButtons();
    if (error) showWorktreeError(error);
    else operationStatus.textContent = `Commit revertido en ${member.branch}; sus cambios quedaron preparados.`;
  }
}

async function openSavedGroup(groupName) {
  if (opening || writing) return;
  prepareWorktreeOpen('Leyendo worktrees del grupo…');
  try {
    const result = await window.visorgit.openWorktreeGroup(groupName);
    if (result.error) showWorktreeError(result.error);
    else {
      worktreeSession = Symbol();
      renderWorktreeGroup(result.groupName, result.members);
      if (result.members.some(({ error }) => !error)) {
        localStorage.setItem(lastRepositoryKey, `group:${result.groupName}`);
      }
    }
  } catch {
    showWorktreeError('No se pudo abrir el grupo de worktrees.');
  } finally {
    if (!worktreeSession) message.hidden = true;
    finishWorktreeOpen();
  }
  if (worktreeSession) void checkRemote();
}

async function openSelectedWorktree(path) {
  if (opening || writing) return;
  prepareWorktreeOpen('Leyendo cambios…');

  try {
    const result = await window.visorgit.openWorktree(path);
    if (result.error) showWorktreeError(result.error);
    else {
      worktreeSession = Symbol();
      renderWorktree(result);
      localStorage.setItem(lastRepositoryKey, result.path);
      if (result.saveError) showWorktreeError(result.saveError);
      renderSavedWorktrees(await window.visorgit.getSavedWorktrees(), result.path);
    }
  } catch {
    showWorktreeError('No se pudo abrir el árbol de trabajo.');
  } finally {
    if (!worktreeSession) message.hidden = true;
    finishWorktreeOpen();
  }
  if (worktreeSession) void checkRemote();
}

function refreshWorktree() {
  if (!worktreeSession) return;
  const session = worktreeSession;
  refreshQueue = refreshQueue.then(async () => {
    if (worktreeSession !== session) return;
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
    }
  });
  return refreshQueue;
}

window.addEventListener('focus', refreshWorktree);
window.visorgit.onWorktreeChanged(refreshWorktree);
window.visorgit.onHistoryReverted(() => {
  setRepositoryTab(changesTab);
  changesTab.focus();
  void refreshWorktree();
});
window.visorgit.onWorktreeSaved(({ repositories, path }) => renderSavedWorktrees(repositories, path));
const initialSavedRepositoriesRevision = savedRepositoriesRevision;
window.visorgit.getSavedWorktrees().then((repositories) => {
  if (savedRepositoriesRevision !== initialSavedRepositoriesRevision || opening) return;
  renderSavedWorktrees(repositories, localStorage.getItem(lastRepositoryKey));
  if (!savedRepositories.value && repositories.length) savedRepositories.value = repositories[0].path;
  if (savedRepositories.value) savedRepositories.dispatchEvent(new Event('change'));
});

files.addEventListener('contextmenu', (event) => {
  const row = event.target.closest('.file-select');
  if (!row) return;
  event.preventDefault();
  void window.visorgit.showFileMenu(row.dataset.worktreePath, row.dataset.fileId).catch(() => {
    showWorktreeError('No se pudo abrir el menú del archivo.');
  });
});
