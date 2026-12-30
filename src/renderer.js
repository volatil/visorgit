const branchName = document.querySelector('#branch-name');
const branchLabel = document.querySelector('#branch-label');
const branch = document.querySelector('#branch');
const branchPicker = document.querySelector('#branch-picker');
const { normalizeBranchName, normalizeBranchNameInput } = window.VisorGitBranchNames;
const branchPopup = document.querySelector('#branch-popup');
const branchSearch = document.querySelector('#branch-search');
const createBranchButton = document.querySelector('#create-branch-button');
const branchOptions = document.querySelector('#branch-options');
const branchEmpty = document.querySelector('#branch-empty');
const createBranchDialog = document.querySelector('#create-branch-dialog');
const createBranchForm = document.querySelector('#create-branch-form');
const createBranchName = document.querySelector('#create-branch-name');
const createBranchBase = document.querySelector('#create-branch-base');
const createBranchError = document.querySelector('#create-branch-error');
const createBranchWorktreeWrap = document.querySelector('#create-branch-worktree-wrap');
const createBranchWorktree = document.querySelector('#create-branch-worktree');
const createBranchCancel = document.querySelector('#cancel-create-branch');
const createBranchClose = document.querySelector('#close-create-branch');
const createBranchSubmit = document.querySelector('#submit-create-branch');
const renameBranchDialog = document.querySelector('#rename-branch-dialog');
const renameBranchForm = document.querySelector('#rename-branch-form');
const renameBranchName = document.querySelector('#rename-branch-name');
const renameBranchDescription = document.querySelector('#rename-branch-description');
const renameBranchError = document.querySelector('#rename-branch-error');
const renameBranchCancel = document.querySelector('#cancel-rename-branch');
const renameBranchClose = document.querySelector('#close-rename-branch');
const renameBranchSubmit = document.querySelector('#submit-rename-branch');
const branchRelativeTime = new Intl.RelativeTimeFormat('es', { numeric: 'always' });
const stashDateTime = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });
const changesGroup = document.querySelector('#changes-group');
const changesTabCount = document.querySelector('#changes-tab-count');
const selectAllFiles = document.querySelector('#select-all-files');
const fileSelectionLabel = document.querySelector('#file-selection-label');
const message = document.querySelector('#message');
const cleanWorktree = document.querySelector('#clean-worktree');
const errorMessage = document.querySelector('#error');
const files = document.querySelector('#files');
const fileSearchRow = document.querySelector('#file-search-row');
const fileSearch = document.querySelector('#file-search');
const fileSearchEmpty = document.querySelector('#file-search-empty');
const fileFilters = document.querySelector('#file-filters');
const fileFilterToggle = document.querySelector('#file-filter-toggle');
const statusOptions = [...fileFilters.querySelectorAll('input')];
const fileExtensions = document.querySelector('#file-extensions');
const clearFileFilters = document.querySelector('#clear-file-filters');
const visibleFileRows = '.file-row:not([hidden])';
const commitForm = document.querySelector('#commit-form');
const commitMessage = document.querySelector('#commit-message');
const aiCommitButton = document.querySelector('#ai-commit-message');
let generatingCommitMessage = false;
let commitMessageRevision = 0;
const commitButton = document.querySelector('#commit');
const fetchButton = document.querySelector('#fetch');
const fetchCount = document.querySelector('#fetch-count');
const pushButton = document.querySelector('#push');
const pendingCommits = document.querySelector('#pending-commits');
const stashTrigger = document.querySelector('#stash-trigger');
const stashTriggerLabel = document.querySelector('#stash-trigger-label');
const stashView = document.querySelector('#stash-view');
const stashViewStatus = document.querySelector('#stash-view-status');
const stashSnapshotPicker = document.querySelector('#stash-snapshot-picker');
const stashRestoreButton = document.querySelector('#stash-restore');
const stashDiscardButton = document.querySelector('#stash-discard');
const stashCloseButton = document.querySelector('#stash-close');
const stashFileCount = document.querySelector('#stash-file-count');
const stashFiles = document.querySelector('#stash-files');
const stashFileName = document.querySelector('#stash-file-name');
const stashDiffStatus = document.querySelector('#stash-diff-status');
const stashDiffContent = document.querySelector('#stash-diff-content');
const stashDiffLines = document.querySelector('#stash-diff-lines');
const fileSelection = window.VisorGitFileSelection;
const keyboardShortcuts = window.VisorGitKeyboardShortcuts;
const diffView = window.VisorGitDiffView;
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
const settingsDialog = document.querySelector('#settings-dialog');
const zoom = document.querySelector('#zoom');
const zoomValue = document.querySelector('#zoom-value');
let confirmedZoom = 100;
function displayZoom(percent) {
  zoom.valueAsNumber = percent;
  zoomValue.value = `${percent} %`;
  zoom.setAttribute('aria-valuetext', zoomValue.value);
}
window.visorgit.getZoom().then((percent) => {
  confirmedZoom = percent;
  displayZoom(percent);
});
function applyZoom() {
  const percent = zoom.valueAsNumber;
  displayZoom(percent);
  if (!settingsDialog.open) confirmedZoom = percent;
  window.visorgit.setZoom(percent, settingsDialog.open);
}
zoom.addEventListener('input', applyZoom);
// Keep the original track in screen coordinates while the dialog scales.
let zoomDrag;
function dragZoom(event) {
  if (!zoom.hasPointerCapture(event.pointerId) || !zoomDrag) return;
  const fraction = (event.screenX - zoomDrag.left) / zoomDrag.width;
  const previous = zoom.valueAsNumber;
  zoom.valueAsNumber = Number(zoom.min) + fraction * (zoom.max - zoom.min);
  if (zoom.valueAsNumber !== previous) applyZoom();
}
zoom.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !event.isPrimary) return;
  event.preventDefault();
  zoom.focus();
  const rect = zoom.getBoundingClientRect();
  const scale = zoom.valueAsNumber / 100;
  zoomDrag = {
    left: event.screenX - (event.clientX - rect.left) * scale,
    width: rect.width * scale,
  };
  zoom.setPointerCapture(event.pointerId);
  dragZoom(event);
});
zoom.addEventListener('pointermove', dragZoom);
zoom.addEventListener('lostpointercapture', () => { zoomDrag = null; });
function adjustZoom(action) {
  if (action === 'in') zoom.stepUp();
  if (action === 'out') zoom.stepDown();
  if (action === 'reset') zoom.valueAsNumber = 100;
  applyZoom();
}
settingsDialog.addEventListener('close', () => {
  displayZoom(confirmedZoom);
  window.visorgit.setZoom(confirmedZoom, false);
});
const wrapDiffLines = document.querySelector('#wrap-diff-lines');
const wrapDiffPreference = 'visorgit-wrap-diff-lines';
wrapDiffLines.checked = localStorage.getItem(wrapDiffPreference) !== 'false';
function applyDiffWrapping() {
  workspace.classList.toggle('wrap-diff-lines', wrapDiffLines.checked);
}
applyDiffWrapping();
const settingsSections = [...settingsDialog.querySelectorAll('[data-settings-section]')];
function selectSettingsSection(section) {
  for (const button of settingsSections) {
    const selected = button.dataset.settingsSection === section;
    if (selected) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
    document.getElementById(button.getAttribute('aria-controls')).hidden = !selected;
  }
}
function openSettings(section) {
  wrapDiffLines.checked = workspace.classList.contains('wrap-diff-lines');
  selectSettingsSection(section);
  settingsDialog.showModal();
  settingsSections.find((button) => button.dataset.settingsSection === section).focus();
}
for (const button of settingsSections) {
  button.addEventListener('click', () => selectSettingsSection(button.dataset.settingsSection));
}
document.querySelector('#open-settings').addEventListener('click', () => openSettings('appearance'));
settingsDialog.querySelector('form').addEventListener('submit', (event) => {
  if (event.submitter?.value !== 'save') return;
  confirmedZoom = zoom.valueAsNumber;
  applyDiffWrapping();
  localStorage.setItem(wrapDiffPreference, String(wrapDiffLines.checked));
});
const changesPanel = document.querySelector('.changes');
const toolbar = changesPanel.querySelector('.toolbar');
new ResizeObserver(() => {
  toolbar.style.setProperty('--toolbar-height', toolbar.getBoundingClientRect().height + 'px');
}).observe(toolbar);
const workspaceSplitter = document.querySelector('#workspace-splitter');
const repositoryActions = document.querySelector('#repository-actions');
const repositoryMenu = document.querySelector('#repository-menu');
const showShortcutsButton = document.querySelector('#show-shortcuts');
let repositoryContext;
let renameTargetPath;
const fileActionButtons = repositoryMenu.querySelectorAll('[data-file-action]');
const addSavedButton = document.querySelector('#clone-add-existing');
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
const branchSwitchDialog = document.querySelector('#branch-switch-dialog');
const branchSwitchForm = document.querySelector('#branch-switch-form');
const branchSwitchLeaveTitle = document.querySelector('#branch-switch-leave-title');
const branchSwitchBringTitle = document.querySelector('#branch-switch-bring-title');
const branchSwitchCancel = document.querySelector('#cancel-branch-switch');
const branchSwitchConfirm = document.querySelector('#confirm-branch-switch');
let appDialogId;
let pendingBranchSwitchChoice;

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

branchSwitchCancel.addEventListener('click', () => branchSwitchDialog.close('cancel'));
branchSwitchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!pendingBranchSwitchChoice) return;
  const choice = branchSwitchForm.querySelector('input[name="branch-action"]:checked')?.value;
  const resolve = pendingBranchSwitchChoice;
  pendingBranchSwitchChoice = undefined;
  branchSwitchDialog.close('switch');
  resolve(choice === 'leave' || choice === 'bring' ? choice : null);
});
branchSwitchDialog.addEventListener('close', () => {
  const resolve = pendingBranchSwitchChoice;
  pendingBranchSwitchChoice = undefined;
  resolve?.(null);
});

function requestBranchSwitchChoice(currentBranch, targetBranch) {
  if (pendingBranchSwitchChoice) return Promise.resolve(null);
  branchSwitchForm.reset();
  branchSwitchLeaveTitle.textContent = currentBranch
    ? `Dejar mis cambios en ${currentBranch}`
    : 'Dejar mis cambios en la rama actual';
  branchSwitchBringTitle.textContent = `Llevar mis cambios a ${targetBranch}`;
  return new Promise((resolve) => {
    pendingBranchSwitchChoice = resolve;
    branchSwitchDialog.returnValue = '';
    branchSwitchDialog.showModal();
    branchSwitchConfirm.focus();
  });
}

stashTrigger.addEventListener('click', openBranchStashes);
stashCloseButton.addEventListener('click', closeBranchStashes);
stashSnapshotPicker.addEventListener('change', () => {
  const option = stashSnapshotPicker.selectedOptions[0];
  if (option) void selectBranchStash(option.dataset.stashPath, option.dataset.stashHash);
});
stashFiles.addEventListener('click', (event) => {
  const button = event.target.closest('.stash-file[data-stash-file]');
  if (button && !button.disabled) void selectStashFile(button.dataset.stashFile);
});
stashRestoreButton.addEventListener('click', () => void restoreSelectedBranchStash());
stashDiscardButton.addEventListener('click', () => void discardSelectedBranchStash());

let worktreeSession;
let refreshQueue = Promise.resolve();
let savedRepositoriesRevision = 0;
let savedWorktrees = [];
let savedRepoGroups = [];
let activeView;
let branchChangeStashes = [];
let selectedBranchStash;
let selectedStashFiles = [];
let selectedStashFilesHead;
let selectedStashFile;
let stashFilesRevision = 0;
let stashDiffRevision = 0;
let branchEntries = [];
let branchListRevision = 0;
let createBranchBusy = false;
let renameBranchBusy = false;
let pendingBranchRename;
let opening = false;
let writing = false;
const pushing = new Set();
let committing = false;
let refreshAfterOpen = false;
let checkingRemote = false;
let manualFetch = false;
let checkedFiles = new Set();
let checkedFileVersions = new Map();
const projectChecks = new Map();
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
  if (query) savedRepoOptions.firstElementChild?.classList.add('saved-repo-first-match');
}

function repositoryVisibilityIcon(restricted) {
  if (typeof restricted !== 'boolean') return null;
  const namespace = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(namespace, 'svg');
  icon.classList.add('repo-visibility-icon');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('stroke', 'currentColor');
  icon.setAttribute('stroke-width', '1.8');
  icon.setAttribute('stroke-linecap', 'round');
  icon.setAttribute('stroke-linejoin', 'round');
  icon.setAttribute('role', 'img');
  icon.setAttribute('aria-label', restricted ? 'Repositorio privado' : 'Repositorio público');
  const path = document.createElementNS(namespace, 'path');
  path.setAttribute('d', restricted
    ? 'M7 10V7a5 5 0 0 1 10 0v3 M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z'
    : 'M5 18V5a2 2 0 0 1 2-2h12v14H7a2 2 0 0 0 0 4h12 M10 18v4l2-1 2 1v-4');
  icon.append(path);
  return icon;
}

const savedRepoVisibility = new Map();
let savedRepoVisibilityRevision = 0;

function renderSavedRepoVisibility(item, restricted) {
  const name = item.querySelector('.saved-repo-name');
  name.querySelector('.repo-visibility-icon')?.remove();
  const icon = repositoryVisibilityIcon(restricted);
  if (icon) name.prepend(icon);
}

function setSavedRepoVisibility(path, restricted) {
  savedRepoVisibility.set(path, restricted);
  for (const item of savedRepoOptions.children) {
    if (item.dataset.savedRepoValue === path) renderSavedRepoVisibility(item, restricted);
  }
}

async function refreshSavedRepoVisibility() {
  const revision = ++savedRepoVisibilityRevision;
  const paths = savedWorktrees.map(({ path }) => path);
  let next = 0;
  async function scan() {
    while (next < paths.length && revision === savedRepoVisibilityRevision) {
      const path = paths[next++];
      const restricted = await window.visorgit.readWorktreeVisibility(path).catch(() => null);
      if (revision === savedRepoVisibilityRevision && savedWorktrees.some(saved => saved.path === path)) {
        setSavedRepoVisibility(path, restricted);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, paths.length) }, scan));
}

void window.visorgit.readCachedWorktreeVisibility().then(entries => {
  for (const [path, restricted] of entries) {
    if (!savedRepoVisibility.has(path)) setSavedRepoVisibility(path, restricted);
  }
}).catch(() => {});
let savedRepoStatuses = new Map();
let savedRepoStatusRequest = 0;

function renderSavedRepoStatus(item) {
  item.querySelector('.saved-repo-status')?.remove();
  const status = savedRepoStatuses.get(item.dataset.savedRepoValue);
  if (!status) return;
  const indicators = document.createElement('span');
  indicators.className = 'saved-repo-status';
  const labels = [];
  for (const [key, symbol, label] of [
    ['outgoing', '↑', 'Commits pendientes de subir'],
    ['incoming', '↓', 'Commits remotos pendientes de traer'],
    ['dirty', '', 'Cambios sin commit'],
  ]) {
    if (!status[key]) continue;
    const icon = document.createElement('span');
    icon.className = 'saved-repo-status-' + key;
    icon.textContent = symbol;
    icon.title = label;
    icon.setAttribute('aria-hidden', 'true');
    labels.push(label);
    indicators.append(icon);
  }
  const name = item.querySelector('.saved-repo-name').textContent;
  item.setAttribute('aria-label', [item.dataset.savedRepoLabel || name, ...labels].join('. '));
  if (labels.length) item.append(indicators);
}

async function refreshSavedRepoStatuses() {
  const request = ++savedRepoStatusRequest;
  const statuses = await window.visorgit.readSavedWorktreeStatuses().catch(() => null);
  if (!statuses || request !== savedRepoStatusRequest) return;
  savedRepoStatuses = new Map(statuses.map(status => [status.path, status]));
  for (const item of savedRepoOptions.children) renderSavedRepoStatus(item);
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
  if (accessibleLabel) {
    item.dataset.savedRepoLabel = accessibleLabel;
    item.setAttribute('aria-label', accessibleLabel);
  }
  const name = document.createElement('span');
  name.className = 'saved-repo-name';
  name.textContent = label;
  item.append(name);
  if (title) renderSavedRepoVisibility(item, savedRepoVisibility.get(value));
  if (count) {
    const total = document.createElement('span');
    total.className = 'saved-repo-count';
    total.textContent = count;
    item.append(total);
  }
  savedRepoOptions.append(item);
  if (title) renderSavedRepoStatus(item);
}

function openSavedRepoPicker() {
  if (savedRepoTrigger.disabled) return;
  savedRepoPopup.hidden = false;
  savedRepoTrigger.setAttribute('aria-expanded', 'true');
  savedRepoSearch.value = '';
  renderSavedRepoOptions();
  savedRepoSearch.focus();
  void refreshSavedRepoVisibility();
  void refreshSavedRepoStatuses();
}

function closeSavedRepoPicker(returnFocus = false) {
  if (savedRepoPopup.hidden) return;
  savedRepoVisibilityRevision += 1;
  savedRepoPopup.hidden = true;
  savedRepoTrigger.setAttribute('aria-expanded', 'false');
  if (returnFocus) savedRepoTrigger.focus();
}

function updateSavedWorktreeButtons() {
  const busy = opening || writing || manualFetch;
  const canEdit = !busy && menuWorktree()?.type === 'worktree';
  savedRepoTrigger.disabled = opening || (writing && !committing);
  savedRepositories.disabled = savedRepoTrigger.disabled || !savedWorktrees.length;
  addSavedButton.disabled = busy;
  renameSavedButton.disabled = !canEdit;
  removeSavedButton.disabled = !canEdit;
  updateFileActionButtons();
}

function menuWorktree() {
  return repositoryContext ? savedWorktreeSelection(repositoryContext) : selectedSavedWorktree();
}

function repositoryActionPath() {
  return activeView?.type === 'worktree' ? activeView.members[0]?.path : undefined;
}

function menuFileTarget() {
  const selection = repositoryContext ? undefined : diffSelection;
  return {
    file: selection?.file,
    path: repositoryContext ? menuWorktree()?.path : selection?.worktreePath ?? repositoryActionPath(),
  };
}

function updateFileActionButtons() {
  const { file, path } = menuFileTarget();
  const available = !savedRepoTrigger.disabled && (file ? !file.unsupportedPath : Boolean(path));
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
  if (!repositoryActions.open) {
    repositoryContext = undefined;
    repositoryMenu.classList.remove('repository-context-menu');
  }
  updateSavedWorktreeButtons();
});

savedRepoTrigger.addEventListener('click', () => {
  if (savedRepoPopup.hidden) openSavedRepoPicker();
  else closeSavedRepoPicker();
});
savedRepoTrigger.addEventListener('contextmenu', (event) => {
  const path = repositoryActionPath();
  if (!path) return;
  event.preventDefault();
  closeSavedRepoPicker();
  void window.visorgit.showFileMenu(path, null).catch(() => {
    showWorktreeError('No se pudo abrir el menú del repositorio.');
  });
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
branchOptions.addEventListener('click', (event) => {
  const button = event.target.closest('.branch-option[data-branch-name]');
  if (button && button.dataset.current !== 'true' && !button.disabled) void switchBranchFromList(button);
});
branchOptions.addEventListener('contextmenu', (event) => {
  const button = event.target.closest('.branch-option[data-branch-name]');
  if (!button) return;
  event.preventDefault();
  event.stopPropagation();
  void window.visorgit.showBranchMenu(branchSelectionFromButton(button));
});
branchSearch.addEventListener('input', renderBranchOptions);
createBranchButton.addEventListener('click', openCreateBranchDialog);
createBranchWorktree.addEventListener('change', renderCreateBranchBase);
createBranchName.addEventListener('input', (event) => {
  if (!event.isComposing) normalizeCreateBranchInput();
});
createBranchName.addEventListener('compositionend', normalizeCreateBranchInput);
createBranchCancel.addEventListener('click', () => createBranchDialog.close('cancel'));
createBranchClose.addEventListener('click', () => createBranchDialog.close('cancel'));
createBranchDialog.addEventListener('cancel', (event) => {
  if (createBranchBusy) event.preventDefault();
});
createBranchDialog.addEventListener('close', () => {
  if (branchPopup.hidden) branch.focus();
  else branchSearch.focus();
});
createBranchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void submitCreateBranch();
});
renameBranchCancel.addEventListener('click', () => renameBranchDialog.close('cancel'));
renameBranchClose.addEventListener('click', () => renameBranchDialog.close('cancel'));
renameBranchDialog.addEventListener('cancel', (event) => {
  if (renameBranchBusy) event.preventDefault();
});
renameBranchDialog.addEventListener('close', () => {
  pendingBranchRename = undefined;
  renameBranchName.value = '';
  renameBranchName.disabled = false;
  renameBranchCancel.disabled = false;
  renameBranchClose.disabled = false;
  renameBranchSubmit.disabled = true;
  renameBranchSubmit.textContent = 'Renombrar';
  if (!branchPicker.hidden) branchSearch.focus();
  else branch.focus();
});
renameBranchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void submitRenameBranch();
});
renameBranchName.addEventListener('input', (event) => {
  if (!event.isComposing) normalizeRenameBranchInput();
});
renameBranchName.addEventListener('compositionend', normalizeRenameBranchInput);
window.visorgit.onBranchRenameRequested(openRenameBranchDialog);
branchPicker.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || branchPopup.hidden) return;
  event.preventDefault();
  closeBranchPicker(true);
});
savedRepoSearch.addEventListener('input', renderSavedRepoOptions);
savedRepoSearch.addEventListener('keydown', (event) => {
  if (event.isComposing) return;
  if (event.key === 'Enter') {
    const match = savedRepoOptions.querySelector('.saved-repo-first-match');
    if (!match) return;
    event.preventDefault();
    match.click();
  } else if (event.key === 'Escape') {
    event.preventDefault();
    closeSavedRepoPicker(true);
  } else if (event.key === 'ArrowDown') {
    event.preventDefault();
    const first = savedRepoOptions.querySelector('[role="option"]');
    first?.focus();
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
savedRepoOptions.addEventListener('contextmenu', (event) => {
  const option = event.target.closest('[role="option"]');
  if (!option) return;
  event.preventDefault();
  repositoryContext = option.dataset.savedRepoValue;
  repositoryMenu.classList.add('repository-context-menu');
  repositoryActions.open = true;
  updateSavedWorktreeButtons();
  const { width, height } = repositoryMenu.getBoundingClientRect();
  repositoryMenu.style.setProperty('--repo-menu-x', Math.max(0, Math.min(event.clientX, innerWidth - width)) + 'px');
  repositoryMenu.style.setProperty('--repo-menu-y', Math.max(0, Math.min(event.clientY, innerHeight - height)) + 'px');
  repositoryMenu.querySelector('button:enabled')?.focus();
});
savedRepoOptions.addEventListener('keydown', (event) => {
  const current = event.target.closest('[role="option"]');
  if (!current) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeSavedRepoPicker(true);
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    current.click();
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
  if (!event.target.closest('button')) return;
  repositoryActions.open = false;
  if (!document.querySelector('dialog[open]')) savedRepoTrigger.focus();
});

showShortcutsButton.addEventListener('click', () => {
  openSettings('shortcuts');
  settingsDialog.addEventListener('close', () => savedRepoTrigger.focus(), { once: true });
});

function isSavedRepoInteraction(target) {
  return savedRepoPicker.contains(target) || Boolean(repositoryContext && repositoryMenu.contains(target));
}

document.addEventListener('pointerdown', (event) => {
  if (!isSavedRepoInteraction(event.target)) {
    closeSavedRepoPicker();
  }
  if (!branchPicker.contains(event.target)) closeBranchPicker();
  if (!repositoryActions.contains(event.target)) repositoryActions.open = false;
});
document.addEventListener('focusin', (event) => {
  if (!isSavedRepoInteraction(event.target)) {
    closeSavedRepoPicker();
  }
  if (!branchPicker.contains(event.target)) closeBranchPicker();
});

repositoryActions.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !repositoryActions.open) return;
  event.preventDefault();
  repositoryActions.open = false;
  savedRepoTrigger.focus();
});

for (const button of fileActionButtons) {
  button.addEventListener('click', async () => {
    const { file, path } = menuFileTarget();
    if (!path || savedRepoTrigger.disabled) return;
    try {
      await window.visorgit.runFileAction(path, file?.id ?? null, button.dataset.fileAction);
    } catch {
      showWorktreeError('No se pudo ejecutar la acción del archivo.');
    }
  });
}

function selectedSavedWorktree() {
  return savedWorktreeSelection(savedRepositories.value);
}

function savedWorktreeSelection(value) {
  if (value.startsWith('group:')) return { type: 'group', name: value.slice('group:'.length) };
  return value ? { type: 'worktree', path: value } : undefined;
}

function resetWorktreeView() {
  worktreeSession = undefined;
  activeView = undefined;
  branchChangeStashes = [];
  selectedBranchStash = undefined;
  selectedStashFiles = [];
  selectedStashFilesHead = undefined;
  selectedStashFile = undefined;
  stashFilesRevision += 1;
  stashDiffRevision += 1;
  closeBranchStashes(false);
  stashTrigger.hidden = true;
  stashSnapshotPicker.replaceChildren();
  stashFiles.replaceChildren();
  stashDiffLines.replaceChildren();
  syncHistoryView();
  rangeSelection = new Set();
  rangeAnchor = undefined;
  showWorktreeError();
  closeBranchPicker();
  branchPicker.hidden = true;
  branch.title = '';
  files.replaceChildren();
  resetFileFilters();
  filterModifiedFiles();
  pendingCommits.replaceChildren();
  pendingCommits.hidden = true;
  document.querySelector('#active-merges').hidden = true;
  checkedFiles = new Set();
  checkedFileVersions = new Map();
  resetDiff();
  savedDiffLines = new Map();
  if (!manualFetch) resetButtonFeedback(fetchButton);
  if (!committing) resetButtonFeedback(commitButton);
  resetButtonFeedback(pushButton);
  operationStatus.textContent = '';
  updateSavedWorktreeButtons();
  updateGitButtons();
}

function prepareWorktreeOpen(messageText) {
  if (activeView && (checkedFiles.size || savedDiffLines.size)) {
    const key = activeView.type === 'group'
      ? `group:${activeView.groupName}`
      : `worktree:${activeView.members[0].path}`;
    projectChecks.set(key, { checkedFiles, checkedFileVersions, savedDiffLines });
  }
  opening = true;
  resetWorktreeView();
  message.textContent = messageText;
  message.hidden = false;
}

function restoreProjectChecks(key) {
  const saved = projectChecks.get(key);
  if (!saved) return;
  ({ checkedFiles, checkedFileVersions, savedDiffLines } = saved);
  projectChecks.delete(key);
}

function finishWorktreeOpen() {
  opening = false;
  updateSavedWorktreeButtons();
  updateGitButtons();
  if (refreshAfterOpen) {
    refreshAfterOpen = false;
    void refreshWorktree();
  }
}

savedRepositories.addEventListener('change', () => {
  syncSavedRepoPicker();
  renderSavedRepoOptions();
  updateSavedWorktreeButtons();
  const selection = selectedSavedWorktree();
  if (!selection || savedRepositories.disabled) return;
  if (selection.type === 'group') {
    void openSavedGroup(selection.name);
    return;
  }
  void openSelectedWorktree(selection.path);
});

const addRepositoryDialog = document.querySelector('#add-repository-dialog');
const addRepositoryPath = document.querySelector('#add-repository-path');
const addRepositoryError = document.querySelector('#add-repository-error');
const browseRepository = document.querySelector('#browse-repository');

addSavedButton.addEventListener('click', () => {
  if (opening || writing) return;
  closeSavedRepoPicker(true);
  addRepositoryPath.value = '';
  addRepositoryError.hidden = true;
  addRepositoryDialog.showModal();
});

browseRepository.addEventListener('click', async () => {
  browseRepository.disabled = true;
  addRepositoryError.hidden = true;
  try {
    const result = await window.visorgit.chooseWorktreeFolder();
    if (result.error) throw new Error(result.error);
    if (result.path && addRepositoryDialog.open) {
      addRepositoryPath.value = result.path;
      addRepositoryPath.focus();
    }
  } catch {
    addRepositoryError.textContent = 'No se pudo abrir el selector de carpetas. Puedes pegar la ruta directamente.';
    addRepositoryError.hidden = false;
  } finally {
    browseRepository.disabled = false;
  }
});

addRepositoryDialog.querySelector('form').addEventListener('submit', (event) => {
  if (event.submitter?.value === 'cancel') return;
  event.preventDefault();
  const path = addRepositoryPath.value.trim();
  if (!path || opening || writing) return;
  addRepositoryDialog.close();
  savedRepositories.value = '';
  syncSavedRepoPicker();
  void openSelectedWorktree(path);
});

removeSavedButton.addEventListener('click', async () => {
  const selection = menuWorktree();
  if (selection?.type !== 'worktree' || opening || writing) return;
  const { path } = selection;
  const session = worktreeSession;
  repositoryActions.open = false;
  closeSavedRepoPicker(true);
  opening = true;
  updateSavedWorktreeButtons();
  updateGitButtons();
  try {
    const result = await window.visorgit.removeSavedWorktree(path);
    if (result.canceled) return;
    const clearView = result.viewCleared && worktreeSession === session;
    if (clearView) {
      if (localStorage.getItem(lastRepositoryKey) === savedRepositories.value) localStorage.removeItem(lastRepositoryKey);
      savedRepositories.value = '';
      resetWorktreeView();
      commitMessage.value = '';
      message.hidden = true;
    }
    if (!result.error && localStorage.getItem(lastRepositoryKey) === path) localStorage.removeItem(lastRepositoryKey);
    if (result.repositories) {
      savedRepoStatuses.delete(path);
      savedRepoVisibility.delete(path);
      renderSavedWorktrees(result.repositories);
    }
    showWorktreeError(result.error);
  } catch {
    showWorktreeError('No se pudo eliminar el repositorio de la lista.');
  } finally {
    finishWorktreeOpen();
  }
});

renameSavedButton.addEventListener('click', () => {
  const selection = menuWorktree();
  if (selection?.type !== 'worktree') return;
  const worktree = savedWorktrees.find(({ path }) => path === selection.path);
  if (!worktree) return;
  renameTargetPath = worktree.path;
  renameName.value = worktree.name ?? '';
  renameName.placeholder = worktree.path.split('/').filter(Boolean).at(-1) || worktree.path;
  renamePath.textContent = worktree.path;
  renameDialog.showModal();
  renameName.focus();
});

cancelRenameButton.addEventListener('click', () => renameDialog.close());

renameForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const path = renameTargetPath;
  if (!path) return;

  saveRenameButton.disabled = true;
  cancelRenameButton.disabled = true;
  try {
    const result = await window.visorgit.renameSavedWorktree(path, renameName.value);
    if (result.error) {
      showWorktreeError(result.error);
    } else {
      showWorktreeError();
      renderSavedWorktrees(result.repositories);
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
  row.dataset.status = statusKind;
  const name = file.path.split('/').pop();
  const dot = name.lastIndexOf('.');
  row.dataset.extension = dot > 0 && dot < name.length - 1 ? name.slice(dot).toLowerCase() : '';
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
    const visibleFiles = [...files.querySelectorAll(`${visibleFileRows} .file-select`)].map((fileButton) => ({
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
  const buttons = [...files.querySelectorAll(`${visibleFileRows} .file-select`)];
  const visibleKeys = new Set(buttons.map(({ dataset }) => fileSelectionKey(dataset.worktreePath, dataset.fileId)));
  rangeSelection = new Set([...rangeSelection].filter((key) => visibleKeys.has(key)));
  if (rangeAnchor && !visibleKeys.has(fileSelectionKey(rangeAnchor.worktreePath, rangeAnchor.fileId))) {
    rangeAnchor = undefined;
  }
  updateRangeSelectionStyles();
}

function resetFileFilters() {
  fileFilters.hidePopover();
  fileSearch.value = '';
  for (const option of fileFilters.querySelectorAll('input')) option.checked = false;
}

function updateExtensionOptions(counts) {
  const options = [...fileExtensions.querySelectorAll('input')];
  const extensions = [...counts.keys()].sort();
  if (options.length !== extensions.length || options.some((option, i) => option.value !== extensions[i])) {
    const existing = new Map(options.map(option => [option.value, option.parentElement]));
    fileExtensions.replaceChildren(...extensions.map(extension => {
      if (existing.has(extension)) return existing.get(extension);
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = extension;
      const name = document.createElement('bdi');
      name.textContent = extension || 'Sin extensión';
      name.title = name.textContent;
      label.append(input, name, document.createElement('span'));
      return label;
    }));
  }
  for (const label of fileExtensions.children) {
    label.lastElementChild.textContent = `(${counts.get(label.firstElementChild.value)})`;
  }
}

function filterModifiedFiles() {
  const query = fileSearch.value.trim().toLowerCase();
  const selected = new Set(statusOptions.filter(option => option.checked).map(option => option.value));
  const extensions = new Set([...fileExtensions.querySelectorAll(':checked')].map(option => option.value));
  const extensionCounts = new Map([...extensions].map(extension => [extension, 0]));
  const counts = { added: 0, modified: 0, deleted: 0 };
  const rows = files.querySelectorAll('.file-row');
  let matches = 0;
  for (const row of rows) {
    const { status, extension } = row.dataset;
    const matchesText = row.querySelector('.file-path').textContent.toLowerCase().includes(query);
    const matchesStatus = !selected.size || selected.has(status);
    const matchesExtension = !extensions.size || extensions.has(extension);
    if (matchesText && matchesExtension) counts[status] += 1;
    const count = extensionCounts.get(extension) ?? 0;
    extensionCounts.set(extension, count + Number(matchesText && matchesStatus));
    row.hidden = !matchesText || !matchesStatus || !matchesExtension;
    if (!row.hidden) matches += 1;
  }
  updateExtensionOptions(extensionCounts);
  for (const option of statusOptions) {
    option.nextElementSibling.textContent = `(${counts[option.value]})`;
  }
  const active = selected.size > 0 || extensions.size > 0;
  clearFileFilters.hidden = !active;
  fileFilterToggle.classList.toggle('active', active);
  const filtering = Boolean(query || active);
  fileSearchRow.hidden = !rows.length && !filtering;
  if (fileSearchRow.hidden) fileFilters.hidePopover();
  fileSearchEmpty.hidden = !filtering || matches > 0;
  reconcileRangeSelection();
}

function pushKey({ path, branch }) {
  return JSON.stringify([path, branch]);
}

function pendingBranches() {
  return (activeView?.members ?? []).filter(({ push }) => push && (push.publish || push.ahead > 0));
}

function incomingDescription(behind) {
  return behind === 1 ? '1 commit remoto pendiente' : `${behind} commits remotos pendientes`;
}

async function checkedFileVersion(path, file) {
  const results = await Promise.all(file.views.map((view) => requestDiff(path, file, view, true)));
  if (results.some(({ fingerprint }) => !fingerprint)) return undefined;
  return JSON.stringify([file.views, results.map(({ fingerprint }) => fingerprint)]);
}

async function uncheckChangedFiles() {
  const versions = checkedFileVersions;
  let changed = false;
  const checks = [];
  for (const member of activeView?.members ?? []) {
    for (const file of member.files ?? []) {
      const key = fileSelectionKey(member.path, file.id);
      const baseline = versions.get(key);
      if (!baseline) continue;
      checks.push((async () => {
        const [before, after] = await Promise.all([baseline, checkedFileVersion(member.path, file)]);
        if (!before || !after || before === after ||
            versions !== checkedFileVersions || versions.get(key) !== baseline) return;
        const checkbox = [...files.querySelectorAll('.commit-file:checked')].find(({ dataset }) =>
          dataset.path === member.path && dataset.id === file.id && !('lineSelection' in dataset));
        if (checkbox) {
          checkbox.checked = false;
          changed = true;
        }
      })());
    }
  }
  await Promise.all(checks);
  if (changed) updateGitButtons();
  return changed;
}

function updateGitButtons() {
  const checkboxes = [...files.querySelectorAll('.commit-file')];
  const busy = writing || opening || manualFetch;
  branch.disabled = busy || checkingRemote;
  updateCreateBranchButton();
  rememberDiffLines();
  for (const button of diffLines.querySelectorAll('.diff-line-toggle')) button.disabled = busy;
  for (const checkbox of checkboxes) {
    checkbox.disabled = busy;
    const partial = matchesSavedDiff(checkbox.dataset.path, checkbox.dataset.id);
    if (partial) {
      checkbox.dataset.lineSelection = '';
      checkbox.checked = partial.lines.size === partial.total;
      checkbox.indeterminate = !checkbox.checked;
    } else if ('lineSelection' in checkbox.dataset) {
      delete checkbox.dataset.lineSelection;
      checkbox.checked = false;
      checkbox.indeterminate = false;
    }
  }
  checkedFiles = new Set(checkboxes.filter((checkbox) => checkbox.checked && !('lineSelection' in checkbox.dataset))
    .map(({ dataset }) => fileSelectionKey(dataset.path, dataset.id)));
  for (const key of checkedFileVersions.keys()) {
    if (!checkedFiles.has(key)) checkedFileVersions.delete(key);
  }
  if (checkedFiles.size > checkedFileVersions.size) {
    for (const member of activeView?.members ?? []) {
      for (const file of member.files ?? []) {
        const key = fileSelectionKey(member.path, file.id);
        if (checkedFiles.has(key) && !checkedFileVersions.has(key)) {
          checkedFileVersions.set(key, checkedFileVersion(member.path, file));
        }
      }
    }
  }
  updateDiffLineSelection();
  const selected = savedDiffLines.size + checkedFiles.size;
  const members = activeView?.members ?? [];
  const total = members.reduce((sum, member) => sum + (member.files?.length ?? 0), 0);
  changesTabCount.hidden = total === 0;
  changesTabCount.textContent = total || '';
  const incoming = members.reduce((sum, member) => sum + (member.push?.behind ?? 0), 0);
  const isGroup = activeView?.type === 'group';
  changesGroup.hidden = !isGroup;
  changesGroup.textContent = isGroup ? `Cambios del grupo: ${activeView.groupName}` : '';
  selectAllFiles.hidden = !activeView;
  const visibleCheckboxes = checkboxes.filter((checkbox) => checkbox.closest(visibleFileRows));
  selectAllFiles.disabled = busy || !visibleCheckboxes.length;
  selectAllFiles.checked = visibleCheckboxes.length > 0 &&
    visibleCheckboxes.every((checkbox) => checkbox.checked && !('lineSelection' in checkbox.dataset));
  selectAllFiles.indeterminate = !selectAllFiles.checked &&
    visibleCheckboxes.some((checkbox) => checkbox.checked || checkbox.indeterminate);
  fileSelectionLabel.textContent = activeView
    ? `${total} ${total === 1 ? 'archivo modificado' : 'archivos modificados'}${selected ? ` (${selected}/${total} seleccionados)` : ''}`
    : 'Archivos con cambios';
  const merging = members.some(({ mergeHead }) => mergeHead);
  commitButton.disabled = busy || merging || !selected || !commitMessage.value.trim();
  aiCommitButton.disabled = busy || generatingCommitMessage || !activeView ||
    !checkboxes.some((checkbox) => checkbox.checked && !checkbox.indeterminate);
  const pending = pendingBranches();
  const hasPendingPush = pending.length > 0;
  const available = pending.some((member) => !pushing.has(pushKey(member)));
  const pushBusy = !available && members.some((member) => pushing.has(pushKey(member)));
  pushButton.disabled = busy || merging || !available;
  if (pushBusy && pushButton.dataset.feedback !== 'loading') {
    showButtonFeedback(pushButton, 'loading', 'Push en curso…');
  } else if (!pushBusy && pushButton.dataset.feedback === 'loading') {
    resetButtonFeedback(pushButton);
  }
  cleanWorktree.hidden = busy || merging || total > 0 || hasPendingPush ||
    !members.length || members.some(({ error }) => error);
  fetchButton.disabled = busy || checkingRemote || !members.length;
  fetchCount.hidden = !incoming;
  fetchCount.textContent = incoming;
  for (const button of pendingCommits.querySelectorAll('.revert-pending')) button.disabled = busy;
  if (!fetchButton.dataset.feedback && !fetchButton.dataset.operationError) {
    fetchButton.title = incoming ? incomingDescription(incoming) : 'Descargar e integrar cambios desde origin';
  }
  updateStashActions();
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
    clearSavedDiffLines(checkbox.dataset.path, checkbox.dataset.id);
  }
}

files.addEventListener('change', (event) => {
  if (event.target.matches('.commit-file')) clearLineSelectionFor([event.target]);
  updateGitButtons();
});
files.addEventListener('dblclick', async (event) => {
  const row = event.target.closest('.file-select');
  if (!row || savedRepoTrigger.disabled || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
  try {
    await window.visorgit.runFileAction(row.dataset.worktreePath, row.dataset.fileId, 'open-code');
  } catch {
    showWorktreeError('No se pudo abrir el archivo en Visual Studio Code.');
  }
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
    onAdjustZoom: adjustZoom,
    dialogOpen: Boolean(document.querySelector('dialog[open]')),
    commitEnabled: !changesView.hidden && !commitButton.disabled,
    pushEnabled: !changesView.hidden && !pushButton.disabled,
    fetchEnabled: !changesView.hidden && !fetchButton.disabled,
    onCommit: () => commitButton.click(),
    onPush: () => pushButton.click(),
    onFetch: () => fetchButton.click(),
    onOpenBranches: () => {
      if (branch.disabled || branchPicker.hidden) return;
      if (branchPopup.hidden) void openBranchPicker();
      else branchSearch.focus();
    },
    onOpenProjects: () => {
      if (savedRepoTrigger.disabled) return;
      if (savedRepoPopup.hidden) openSavedRepoPicker();
      else savedRepoSearch.focus();
    },
    onOpenProject: async () => {
      const path = repositoryActionPath();
      if (!path || savedRepoTrigger.disabled) return;
      try {
        await window.visorgit.runFileAction(path, null, 'open-code');
      } catch {
        showWorktreeError('No se pudo abrir el proyecto en Visual Studio Code.');
      }
    },
  });
});
function applyFileFilters() {
  filterModifiedFiles();
  files.scrollTop = 0;
  updateGitButtons();
}
fileSearch.addEventListener('input', applyFileFilters);
fileFilters.addEventListener('change', applyFileFilters);
clearFileFilters.addEventListener('click', () => {
  resetFileFilters();
  applyFileFilters();
  fileSearch.focus();
});
selectAllFiles.addEventListener('change', () => {
  const checkboxes = files.querySelectorAll(`${visibleFileRows} .commit-file:enabled`);
  clearLineSelectionFor(checkboxes);
  for (const checkbox of checkboxes) checkbox.checked = selectAllFiles.checked;
  updateGitButtons();
});
commitMessage.addEventListener('input', () => {
  commitMessageRevision += 1;
  updateGitButtons();
});

aiCommitButton.addEventListener('click', async () => {
  if (aiCommitButton.disabled) return;
  if (activeView.type === 'group') {
    showWorktreeError('Abre un repositorio individual del grupo para generar el mensaje.');
    return;
  }
  const member = activeView.members[0];
  if (!member) return;
  const checkedIds = () => [...files.querySelectorAll('.commit-file:checked:not(:indeterminate)')]
    .filter(({ dataset }) => dataset.path === member.path).map(({ dataset }) => dataset.id).sort();
  const fileIds = checkedIds();
  if (!fileIds.length) return;
  const session = worktreeSession;
  const revision = commitMessageRevision;
  const original = commitMessage.value;
  const stillCurrent = () => session === worktreeSession && !opening &&
    activeView?.members[0]?.branch === member.branch && activeView?.members[0]?.head === member.head &&
    revision === commitMessageRevision && original === commitMessage.value &&
    JSON.stringify(fileIds) === JSON.stringify(checkedIds());
  generatingCommitMessage = true;
  updateGitButtons();
  showButtonFeedback(aiCommitButton, 'loading', 'Generando mensaje de commit…');
  let applied = false;
  try {
    const result = await window.visorgit.suggestCommit(member.path, fileIds);
    if (!stillCurrent()) return;
    if (result.error) throw new Error(result.error);
    commitMessage.value = result.message;
    applied = true;
    window.visorgit.notify('Sugerencia de commit lista.');
  } catch (error) {
    if (stillCurrent()) {
      window.visorgit.notify('Error al generar la sugerencia de commit.');
      showWorktreeError(error.message || 'No se pudo generar el mensaje de commit.');
    }
  } finally {
    generatingCommitMessage = false;
    resetButtonFeedback(aiCommitButton);
    if (applied) showButtonFeedback(aiCommitButton, 'success', 'Mensaje de commit generado.');
    updateGitButtons();
  }
});

async function checkRemote(manual = false) {
  if (fetchButton.disabled || !worktreeSession) return;
  if (!manual && !activeView?.members.some(({ push }) => push)) return;
  const session = worktreeSession;
  checkingRemote = true;
  manualFetch = manual;
  if (manual) updateSavedWorktreeButtons();
  updateGitButtons();
  if (manual) showButtonFeedback(fetchButton, 'loading', 'Descargando e integrando cambios…');

  let feedback;
  try {
    const result = await window.visorgit.fetchWorktrees(manual);
    if (manual) {
      feedback = operationResult(result, () => 'Fetch y pull completados.');
      if (!result.skipped) {
        if (opening) refreshAfterOpen = true;
        else await refreshWorktree();
      }
    } else if (session === worktreeSession && !result.skipped) {
      await refreshWorktree();
    }
  } catch {
    feedback = { state: 'error', message: 'No se pudo completar Fetch / Pull.' };
  } finally {
    checkingRemote = false;
    manualFetch = false;
    if (manual && feedback) {
      showButtonFeedback(fetchButton, feedback.state, feedback.message);
    }
    if (manual) updateSavedWorktreeButtons();
    updateGitButtons();
  }
}

fetchButton.addEventListener('click', () => void checkRemote(true));
setInterval(() => void checkRemote(), 120_000);

async function runGitOperation(button, { working, failure, success, run, clearMessage = false, afterSuccess }) {
  const session = worktreeSession;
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
    if (opening) refreshAfterOpen = true;
    else await refreshWorktree();
    committing = false;
    writing = false;
    commitMessage.readOnly = false;
    showButtonFeedback(button, feedback.state, feedback.message);
    updateSavedWorktreeButtons();
    updateGitButtons();
    if (session === worktreeSession && feedback.state === 'success' && !feedback.cancelled) afterSuccess?.();
  }
}

commitForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (commitButton.disabled) return;
  const message = commitMessage.value.trim();
  const partials = partialCommitSelections();
  const committedDiffLines = savedDiffLines;
  const selections = [...files.querySelectorAll('.commit-file:checked:not([data-line-selection])')].map(({ dataset }) => ({
    path: dataset.path,
    id: dataset.id,
  }));
  selections.push(...partials);
  void runGitOperation(commitButton, {
    working: 'Creando commit local…',
    failure: 'No se pudo confirmar el resultado del commit. Revisa el estado de Git.',
    success: ({ branch }) => `Commit creado en ${branch}.`,
    run: async () => {
      if (await uncheckChangedFiles()) {
        return { error: 'Se desmarcaron archivos que cambiaron. Revisa la selección antes de hacer commit.' };
      }
      const pendingCommit = window.visorgit.commitFiles(selections, message);
      committing = true;
      updateSavedWorktreeButtons();
      const result = await pendingCommit;
      for (const partial of partials) {
        if (result.results?.some((entry) => entry.path === partial.path && !entry.error)) {
          if (savedDiffLines === committedDiffLines) clearSavedDiffLines(partial.path, partial.id);
          else committedDiffLines.delete(fileSelectionKey(partial.path, partial.id));
        }
      }
      return result;
    },
    clearMessage: true,
    afterSuccess: () => {
      if (partials.some(({ path, id }) => diffSelection?.worktreePath === path && diffSelection.file.id === id)) {
        loadDiff(diffSelection.file.views[0]);
      }
    },
  });
});

async function pushSelectedBranches(selections) {
  const keys = selections.map(pushKey);
  if (keys.some((key) => pushing.has(key))) return;
  const visible = () => activeView?.members.some((member) => keys.includes(pushKey(member)));
  for (const key of keys) pushing.add(key);
  updateGitButtons();
  let feedback;
  let notification = 'Error al realizar el push.';
  try {
    const result = await window.visorgit.pushBranches(selections);
    feedback = operationResult(result, ({ branch }) => `Push completado en ${branch}.`);
    const sent = result.results?.filter(({ error }) => !error).length;
    if (sent === selections.length) notification = 'Push completado correctamente.';
    else if (sent) notification = `Push parcial. Ramas enviadas: ${sent} de ${selections.length}.`;
  } catch {
    feedback = { state: 'error', message: 'No se pudo confirmar el resultado del push. Revisa el estado de Git.' };
  } finally {
    window.visorgit.notify(notification);
    if (opening) refreshAfterOpen = true;
    else if (visible()) await refreshWorktree();
    for (const key of keys) pushing.delete(key);
    if (visible()) showButtonFeedback(pushButton, feedback.state, feedback.message);
    updateGitButtons();
  }
}

function pushSelection({ path, branch, head, push }) {
  return { path, branch, head, key: push.key };
}

pushButton.addEventListener('click', () => {
  if (pushButton.disabled) return;
  const branches = pendingBranches().filter((member) => !pushing.has(pushKey(member)));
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

function stashKey(stash) {
  return `${stash.path}\0${stash.hash}`;
}

function branchStashSelection(stash) {
  return { path: stash.path, branch: stash.branch, head: stash.head, hash: stash.hash };
}

function updateStashActions() {
  const busy = writing || opening || manualFetch;
  stashTrigger.disabled = busy || branchChangeStashes.length === 0;
  stashSnapshotPicker.disabled = busy || branchChangeStashes.length < 2;
  stashRestoreButton.disabled = busy || !selectedBranchStash;
  stashDiscardButton.disabled = busy || !selectedBranchStash;
}

function renderBranchStashAccess(members) {
  branchChangeStashes = members.filter(({ error }) => !error).flatMap((member) =>
    (member.stashes ?? []).map((stash) => ({
      ...stash,
      path: member.path,
      worktreeName: member.name ?? null,
      group: activeView?.type === 'group',
    })));
  stashTrigger.hidden = branchChangeStashes.length === 0;
  stashTriggerLabel.textContent = `Cambios guardados (${branchChangeStashes.length})`;
  if (!branchChangeStashes.length) {
    closeBranchStashes(false);
    selectedBranchStash = undefined;
    selectedStashFiles = [];
    selectedStashFilesHead = undefined;
    selectedStashFile = undefined;
    updateStashActions();
    return;
  }

  if (!workspace.classList.contains('show-stashes')) return;
  stashView.hidden = false;
  const previousKey = selectedBranchStash && stashKey(selectedBranchStash);
  const previousHead = selectedBranchStash?.head;
  selectedBranchStash = branchChangeStashes.find((stash) => stashKey(stash) === previousKey) ?? branchChangeStashes[0];
  renderBranchStashSnapshots();
  if (!previousKey || previousKey !== stashKey(selectedBranchStash) || previousHead !== selectedBranchStash.head) {
    void loadSelectedBranchStash();
  } else {
    renderBranchStashFiles();
  }
  stashTrigger.setAttribute('aria-expanded', 'true');
  updateStashActions();
}

function openBranchStashes() {
  if (!branchChangeStashes.length || opening || writing) return;
  setRepositoryTab(changesTab);
  workspace.classList.add('show-stashes');
  stashView.hidden = false;
  stashTrigger.setAttribute('aria-expanded', 'true');
  const currentKey = selectedBranchStash && stashKey(selectedBranchStash);
  selectedBranchStash = branchChangeStashes.find((stash) => stashKey(stash) === currentKey) ?? branchChangeStashes[0];
  renderBranchStashSnapshots();
  stashSnapshotPicker.focus();
  updateStashActions();
  if (!selectedStashFiles.length || selectedBranchStash.head !== selectedStashFilesHead) {
    void loadSelectedBranchStash();
  }
}

function closeBranchStashes(returnFocus = true) {
  const wasOpen = workspace.classList.contains('show-stashes');
  workspace.classList.remove('show-stashes');
  stashView.hidden = true;
  stashTrigger.setAttribute('aria-expanded', 'false');
  if (returnFocus && wasOpen && !stashTrigger.hidden) stashTrigger.focus();
}

function renderBranchStashSnapshots() {
  stashSnapshotPicker.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const stash of branchChangeStashes) {
    const date = stash.createdAt ? stashDateTime.format(stash.createdAt * 1000) : '';
    const option = document.createElement('option');
    option.value = JSON.stringify([stash.path, stash.hash]);
    option.dataset.stashPath = stash.path;
    option.dataset.stashHash = stash.hash;
    option.textContent = [stash.branch, ...(stash.group ? [stash.worktreeName, stash.path] : []), date]
      .filter(Boolean).join(' · ');
    option.title = option.textContent;
    option.selected = stashKey(stash) === (selectedBranchStash && stashKey(selectedBranchStash));
    fragment.append(option);
  }
  stashSnapshotPicker.replaceChildren(fragment);
}

async function selectBranchStash(path, hash) {
  const stash = branchChangeStashes.find((entry) => entry.path === path && entry.hash === hash);
  if (!stash) return;
  const previous = selectedBranchStash && stashKey(selectedBranchStash);
  selectedBranchStash = stash;
  renderBranchStashSnapshots();
  updateStashActions();
  if (previous === stashKey(stash) && selectedStashFiles.length && selectedStashFilesHead === stash.head) return;
  selectedStashFiles = [];
  selectedStashFilesHead = undefined;
  selectedStashFile = undefined;
  stashFiles.replaceChildren();
  stashDiffLines.replaceChildren();
  stashDiffContent.hidden = true;
  stashDiffStatus.hidden = true;
  stashFileName.textContent = '';
  void loadSelectedBranchStash();
}

async function loadSelectedBranchStash() {
  if (!selectedBranchStash) return;
  const stash = selectedBranchStash;
  const key = stashKey(stash);
  const session = worktreeSession;
  const revision = ++stashFilesRevision;
  selectedStashFiles = [];
  selectedStashFilesHead = undefined;
  selectedStashFile = undefined;
  stashFiles.replaceChildren();
  stashDiffLines.replaceChildren();
  stashDiffContent.hidden = true;
  stashDiffStatus.hidden = true;
  stashFileName.textContent = '';
  stashFileCount.textContent = 'Leyendo archivos guardados…';
  stashViewStatus.textContent = `Cambios guardados en ${stash.branch}${stash.group ? ` · ${stash.worktreeName || stash.path}` : ''}`;
  stashViewStatus.classList.remove('error');
  try {
    const result = await window.visorgit.readStashFiles(branchStashSelection(stash));
    if (revision !== stashFilesRevision || session !== worktreeSession ||
        !selectedBranchStash || stashKey(selectedBranchStash) !== key) return;
    if (result.error) {
      stashFileCount.textContent = result.error;
      stashViewStatus.textContent = result.error;
      stashViewStatus.classList.add('error');
      return;
    }
    stashViewStatus.classList.remove('error');
    selectedStashFiles = result.files ?? [];
    selectedStashFilesHead = stash.head;
    stashFileCount.textContent = selectedStashFiles.length === 1
      ? '1 archivo guardado'
      : `${selectedStashFiles.length} archivos guardados`;
    renderBranchStashFiles();
    const firstReadableFile = selectedStashFiles.find((file) => !file.unsupportedPath);
    if (firstReadableFile) await selectStashFile(firstReadableFile.path);
    else if (selectedStashFiles.length) {
      stashDiffStatus.textContent = 'Git devolvió rutas que no se pueden mostrar en UTF-8.';
      stashDiffStatus.classList.add('error');
      stashDiffStatus.hidden = false;
    }
    else {
      stashFileName.textContent = '';
      stashDiffStatus.textContent = 'Este conjunto no contiene archivos.';
      stashDiffStatus.hidden = false;
    }
  } catch {
    if (revision === stashFilesRevision && session === worktreeSession) {
      stashFileCount.textContent = 'No se pudieron leer los archivos guardados.';
      stashViewStatus.textContent = 'No se pudieron leer los archivos guardados.';
      stashViewStatus.classList.add('error');
    }
  }
}

function renderBranchStashFiles() {
  stashFiles.replaceChildren();
  for (const file of selectedStashFiles) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'stash-file';
    button.dataset.stashFile = file.path;
    button.disabled = Boolean(file.unsupportedPath);
    button.setAttribute('aria-pressed', String(selectedStashFile?.path === file.path));
    const name = document.createElement('span');
    name.className = 'stash-file-name';
    name.textContent = file.path;
    const icon = document.createElement('span');
    const status = file.untracked || file.status.startsWith('A') ? 'added' : file.status.startsWith('D') ? 'deleted' : 'modified';
    icon.className = `file-status-icon ${status}`;
    icon.setAttribute('aria-hidden', 'true');
    icon.title = { added: 'Agregado', deleted: 'Eliminado', modified: 'Modificado' }[status];
    if (file.unsupportedPath) button.title = 'Git devolvió una ruta que no se puede representar en UTF-8.';
    button.append(name, icon);
    item.append(button);
    stashFiles.append(item);
  }
}

async function selectStashFile(path) {
  const file = selectedStashFiles.find((entry) => entry.path === path);
  if (!file || file.unsupportedPath || !selectedBranchStash) return;
  selectedStashFile = file;
  renderBranchStashFiles();
  stashFileName.textContent = file.path;
  stashDiffLines.replaceChildren();
  stashDiffContent.hidden = true;
  stashDiffStatus.textContent = 'Leyendo diff…';
  stashDiffStatus.classList.remove('error');
  stashDiffStatus.hidden = false;
  const stash = selectedBranchStash;
  const key = stashKey(stash);
  const session = worktreeSession;
  const revision = ++stashDiffRevision;
  try {
    const result = await window.visorgit.readStashDiff(branchStashSelection(stash), file.path);
    if (revision !== stashDiffRevision || session !== worktreeSession || !selectedBranchStash ||
        stashKey(selectedBranchStash) !== key || selectedStashFile?.path !== file.path) return;
    if (result.error || result.message) {
      stashDiffStatus.textContent = result.error ?? result.message;
      stashDiffStatus.classList.toggle('error', Boolean(result.error));
      return;
    }
    stashDiffContent.hidden = false;
    stashDiffStatus.hidden = true;
    if (result.hunks) diffView.showRows(stashDiffLines, result.hunks);
  } catch {
    if (revision === stashDiffRevision && session === worktreeSession) {
      stashDiffStatus.textContent = 'No se pudo leer el diff guardado.';
      stashDiffStatus.classList.add('error');
    }
  }
}

async function restoreSelectedBranchStash() {
  if (!selectedBranchStash || writing || opening) return;
  const stash = selectedBranchStash;
  const session = worktreeSession;
  writing = true;
  updateStashActions();
  updateSavedWorktreeButtons();
  updateGitButtons();
  stashViewStatus.textContent = 'Restaurando cambios…';
  try {
    const result = await window.visorgit.restoreStash(branchStashSelection(stash));
    if (session !== worktreeSession) return;
    if (result.error) {
      await refreshWorktree();
      if (workspace.classList.contains('show-stashes')) {
        stashViewStatus.textContent = result.error;
        stashViewStatus.classList.add('error');
      } else showWorktreeError(result.error);
      return;
    }
    closeBranchStashes(false);
    setRepositoryTab(changesTab);
    await refreshWorktree();
    if (session !== worktreeSession) return;
    if (result.conflicts?.length) {
      showWorktreeError(`La restauración encontró conflictos en ${result.conflicts.length} archivo(s). El stash se conservó.`);
    } else if (result.warning) showWorktreeError(result.warning);
    else operationStatus.textContent = `Se restauraron los cambios guardados de ${stash.branch}.`;
  } catch {
    if (session === worktreeSession) {
      stashViewStatus.textContent = 'No se pudieron restaurar los cambios guardados.';
      stashViewStatus.classList.add('error');
    }
  } finally {
    writing = false;
    updateStashActions();
    updateSavedWorktreeButtons();
    updateGitButtons();
  }
}

async function discardSelectedBranchStash() {
  if (!selectedBranchStash || writing || opening) return;
  const stash = selectedBranchStash;
  const session = worktreeSession;
  writing = true;
  updateStashActions();
  updateSavedWorktreeButtons();
  updateGitButtons();
  try {
    const result = await window.visorgit.discardStash(branchStashSelection(stash));
    if (session !== worktreeSession) return;
    if (result.canceled) return;
    if (result.error) {
      await refreshWorktree();
      if (workspace.classList.contains('show-stashes')) {
        stashViewStatus.textContent = result.error;
        stashViewStatus.classList.add('error');
      } else showWorktreeError(result.error);
      return;
    }
    await refreshWorktree();
    if (session === worktreeSession) operationStatus.textContent = `Se descartaron los cambios guardados de ${stash.branch}.`;
  } catch {
    if (session === worktreeSession) {
      stashViewStatus.textContent = 'No se pudieron descartar los cambios guardados.';
      stashViewStatus.classList.add('error');
    }
  } finally {
    writing = false;
    updateStashActions();
    updateSavedWorktreeButtons();
    updateGitButtons();
  }
}

function renderWorktree(result) {
  showWorktreeError();
  activeView = { type: 'worktree', members: [result] };
  syncHistoryView();
  renderPendingCommits();
  renderBranchIndicator([result]);
  renderBranchStashAccess([result]);
  message.hidden = true;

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
  filterModifiedFiles();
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
  branchLabel.textContent = grouped ? 'Ramas del grupo' : 'Rama actual';
  branchName.textContent = grouped ? names.join(' · ') : names[0];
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

function availableBranchEntries() {
  return Array.isArray(branchEntries)
    ? branchEntries.filter(({ member, error }) => member && !error)
    : [];
}

function updateCreateBranchButton() {
  createBranchButton.disabled = writing || opening || checkingRemote || !Array.isArray(branchEntries) ||
    !branchEntries.some(({ member, error }) => member && !error);
}

function selectedCreateBranchEntry() {
  const entries = availableBranchEntries();
  return entries.find(({ member }) => member.path === createBranchWorktree.value) ?? entries[0];
}

function normalizeCreateBranchInput() {
  const original = createBranchName.value;
  const result = normalizeBranchNameInput(
    original,
    createBranchName.selectionStart,
    createBranchName.selectionEnd,
    createBranchName.selectionDirection,
  );
  if (result.value !== original) {
    createBranchName.value = result.value;
    createBranchName.setSelectionRange(result.selectionStart, result.selectionEnd, result.selectionDirection);
  }
  renderCreateBranchBase();
}

function renderCreateBranchBase() {
  const entry = selectedCreateBranchEntry();
  const member = entry?.member;
  if (!member) {
    createBranchBase.textContent = 'No hay un worktree disponible para crear la rama.';
    createBranchSubmit.disabled = true;
    return;
  }

  if (!member.head) {
    createBranchBase.textContent = 'Este repositorio todavía no tiene commits. Crea al menos un commit antes de crear una rama.';
  } else if (member.branch) {
    const isDefault = entry.branches?.some(({ name, kind, default: isDefaultBranch }) =>
      name === member.branch && kind === 'local' && isDefaultBranch);
    createBranchBase.textContent = `La nueva rama se basará en la rama actual (${member.branch}).${isDefault ? ` ${member.branch} es la rama predeterminada del repositorio.` : ''}`;
  } else {
    createBranchBase.textContent = `La nueva rama se basará en el commit actual (${member.head.slice(0, 7)}).`;
  }

  const normalizedName = normalizeBranchName(createBranchName.value);
  createBranchSubmit.disabled = createBranchBusy || writing || opening || checkingRemote ||
    !normalizedName || normalizedName !== createBranchName.value || !member.head;
}

function openCreateBranchDialog() {
  if (createBranchButton.disabled || createBranchBusy || !activeView) return;
  const entries = availableBranchEntries();
  createBranchWorktree.replaceChildren();
  for (const { member } of entries) {
    const option = document.createElement('option');
    option.value = member.path;
    option.textContent = activeView.type === 'group'
      ? `${member.name || member.path} · ${member.branch || 'HEAD separado'}`
      : member.name || member.path;
    createBranchWorktree.append(option);
  }
  createBranchWorktreeWrap.hidden = activeView.type !== 'group' || entries.length < 2;
  createBranchName.value = '';
  createBranchError.textContent = '';
  createBranchError.hidden = true;
  createBranchBusy = false;
  renderCreateBranchBase();
  createBranchDialog.returnValue = '';
  createBranchDialog.showModal();
  createBranchName.focus();
}

async function submitCreateBranch() {
  if (createBranchSubmit.disabled || createBranchBusy || writing || opening) return;
  const entry = selectedCreateBranchEntry();
  const member = entry?.member;
  if (!member?.head) return;
  const session = worktreeSession;
  const selection = {
    path: member.path,
    name: normalizeBranchName(createBranchName.value),
    currentBranch: member.branch ?? null,
    currentHead: member.head ?? null,
    gitExe: member.gitExe ?? '',
  };

  createBranchBusy = true;
  writing = true;
  createBranchError.textContent = '';
  createBranchError.hidden = true;
  createBranchSubmit.textContent = 'Creando…';
  createBranchName.disabled = true;
  createBranchWorktree.disabled = true;
  createBranchCancel.disabled = true;
  createBranchClose.disabled = true;
  updateSavedWorktreeButtons();
  updateGitButtons();

  try {
    const result = await window.visorgit.createWorktreeBranch(selection);
    if (session !== worktreeSession) return;
    if (result.error) {
      if (result.branchChanged) {
        createBranchDialog.close('stale');
        await refreshWorktree();
        showWorktreeError(result.error);
      } else {
        createBranchError.textContent = result.error;
        createBranchError.hidden = false;
      }
      return;
    }

    createBranchDialog.close('created');
    closeBranchPicker();
    await refreshWorktree();
    if (session === worktreeSession) operationStatus.textContent = `Rama ${result.branch} creada y seleccionada.`;
  } catch {
    createBranchError.textContent = 'No se pudo crear la rama. Comprueba el nombre y vuelve a intentarlo.';
    createBranchError.hidden = false;
  } finally {
    writing = false;
    createBranchBusy = false;
    createBranchSubmit.textContent = 'Crear rama';
    createBranchName.disabled = false;
    createBranchWorktree.disabled = false;
    createBranchCancel.disabled = false;
    createBranchClose.disabled = false;
    updateSavedWorktreeButtons();
    updateGitButtons();
    if (createBranchDialog.open) renderCreateBranchBase();
  }
}

function branchSelectionFromButton(button) {
  return {
    path: button.dataset.path,
    name: button.dataset.branchName,
    kind: button.dataset.branchKind,
    branchName: button.dataset.branchShortName,
    remote: button.dataset.remote,
    remoteDefault: button.dataset.remoteDefault === 'true',
    expectedHash: button.dataset.branchHash,
    currentBranch: button.dataset.currentBranch || null,
    currentHead: button.dataset.currentHead || null,
    gitExe: button.dataset.gitExe ?? '',
  };
}

function openRenameBranchDialog(selection) {
  if (!selection || !['local', 'remote'].includes(selection.kind) || writing || opening || renameBranchBusy || !activeView?.members.some(({ path }) => path === selection.path)) return;
  closeBranchPicker();
  pendingBranchRename = { ...selection };
  renameBranchName.value = selection.kind === 'remote' ? selection.branchName : selection.name;
  renameBranchName.disabled = false;
  renameBranchCancel.disabled = false;
  renameBranchClose.disabled = false;
  renameBranchSubmit.textContent = 'Renombrar';
  renameBranchError.textContent = '';
  renameBranchError.hidden = true;
  renameBranchDescription.textContent = selection.kind === 'remote'
    ? `Se cambiará ${selection.name} en el servidor. No se modificará una rama local relacionada.`
    : `Se cambiará el nombre local de ${selection.name}. El remoto no se modificará.`;
  normalizeRenameBranchInput();
  renameBranchDialog.returnValue = '';
  renameBranchDialog.showModal();
  renameBranchName.focus();
  renameBranchName.select();
}

function normalizeRenameBranchInput() {
  const original = renameBranchName.value;
  const result = normalizeBranchNameInput(
    original,
    renameBranchName.selectionStart,
    renameBranchName.selectionEnd,
    renameBranchName.selectionDirection,
  );
  if (result.value !== original) {
    renameBranchName.value = result.value;
    renameBranchName.setSelectionRange(result.selectionStart, result.selectionEnd, result.selectionDirection);
  }
  const valid = normalizeBranchName(renameBranchName.value);
  renameBranchSubmit.disabled = renameBranchBusy || !pendingBranchRename || !valid || valid !== renameBranchName.value;
}

async function submitRenameBranch() {
  if (renameBranchSubmit.disabled || renameBranchBusy || writing || !pendingBranchRename) return;
  const session = worktreeSession;
  const selection = { ...pendingBranchRename, newName: normalizeBranchName(renameBranchName.value) };
  renameBranchBusy = true;
  writing = true;
  renameBranchError.textContent = '';
  renameBranchError.hidden = true;
  renameBranchSubmit.textContent = 'Renombrando…';
  renameBranchName.disabled = true;
  renameBranchCancel.disabled = true;
  renameBranchClose.disabled = true;
  updateSavedWorktreeButtons();
  updateGitButtons();
  try {
    const result = await window.visorgit.renameWorktreeBranch(selection);
    if (session !== worktreeSession) return;
    if (result.error) {
      if (result.changed) {
        renameBranchDialog.close('changed');
        await refreshWorktree();
        showWorktreeError(result.error);
      } else {
        renameBranchError.textContent = result.error;
        renameBranchError.hidden = false;
      }
      return;
    }
    renameBranchDialog.close('renamed');
    await refreshWorktree();
    if (session === worktreeSession) {
      const target = selection.kind === 'remote' ? `${selection.remote}/${selection.newName}` : selection.newName;
      operationStatus.textContent = `Rama renombrada a ${target}.`;
    }
  } catch {
    renameBranchError.textContent = 'No se pudo renombrar la rama.';
    renameBranchError.hidden = false;
  } finally {
    const refreshBranches = !renameBranchDialog.open && ['renamed', 'changed'].includes(renameBranchDialog.returnValue);
    writing = false;
    renameBranchBusy = false;
    renameBranchName.disabled = false;
    renameBranchCancel.disabled = false;
    renameBranchClose.disabled = false;
    renameBranchSubmit.textContent = 'Renombrar';
    updateSavedWorktreeButtons();
    updateGitButtons();
    if (renameBranchDialog.open) normalizeRenameBranchInput();
    else if (refreshBranches && session === worktreeSession && !branchPicker.hidden) void openBranchPicker();
  }
}

async function openBranchPicker() {
  if (branchPicker.hidden || !activeView?.members.length || writing || opening || checkingRemote) return;
  branchSearch.value = '';
  branchEntries = null;
  updateCreateBranchButton();
  branchOptions.replaceChildren();
  branchEmpty.dataset.state = 'loading';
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
      branchEmpty.dataset.state = 'error';
      branchEmpty.textContent = result.error;
      updateCreateBranchButton();
      return;
    }
    branchEntries = result.results.map((item) => ({
      member: members.find(({ path }) => path === item.path),
      branches: item.branches ?? [],
      error: item.error,
    })).filter(({ member }) => member);
    renderBranchOptions();
    updateCreateBranchButton();
  } catch {
    if (revision !== branchListRevision || branchPopup.hidden) return;
    branchEntries = [];
    branchEmpty.dataset.state = 'error';
    branchEmpty.textContent = 'No se pudieron leer las ramas del proyecto.';
    branchEmpty.hidden = false;
    updateCreateBranchButton();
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
      item.className = 'branch-option-error';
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
        row.className = 'branch-option-container';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'branch-option';
        button.dataset.path = member.path;
        button.dataset.branchName = item.name;
        button.dataset.branchKind = item.kind;
        button.dataset.branchShortName = item.branchName ?? item.name;
        button.dataset.remote = item.remote ?? '';
        button.dataset.remoteDefault = String(item.remoteDefault === true);
        button.dataset.branchHash = item.hash ?? '';
        button.dataset.current = String(item.current);
        button.dataset.currentBranch = member.branch ?? '';
        button.dataset.currentHead = member.head ?? '';
        button.dataset.gitExe = member.gitExe ?? '';
        button.title = item.current ? 'Rama actual · clic derecho para acciones' : `Clic para cambiar a ${item.name} · clic derecho para acciones`;
        if (item.current) button.setAttribute('aria-current', 'true');
        const marker = document.createElement('span');
        marker.className = 'branch-option-marker';
        if (item.current) marker.textContent = '✓';
        else marker.append(branch.querySelector('.selector-icon').cloneNode(true));
        marker.setAttribute('aria-hidden', 'true');
        const name = document.createElement('span');
        name.className = 'branch-option-name';
        name.textContent = item.name;
        const age = document.createElement('span');
        age.className = 'branch-option-age';
        age.textContent = formatBranchAge(item.updatedAt);
        button.append(marker, name, age);
        row.append(button);
        branchOptions.append(row);
        count += 1;
      }
    }
  }

  branchEmpty.textContent = query ? 'No hay ramas que coincidan.' : 'Este proyecto todavía no tiene ramas.';
  branchEmpty.dataset.state = 'empty';
  branchEmpty.hidden = count > 0;
}

async function switchBranchFromList(button) {
  if (writing || opening || checkingRemote || button.disabled || button.dataset.current === 'true') return;
  const session = worktreeSession;
  const selection = {
    path: button.dataset.path,
    name: button.dataset.branchName,
    kind: button.dataset.branchKind,
    currentBranch: button.dataset.currentBranch || null,
    currentHead: button.dataset.currentHead || null,
    gitExe: button.dataset.gitExe,
  };
  writing = true;
  updateSavedWorktreeButtons();
  updateGitButtons();
  branchEmpty.dataset.state = 'loading';
  branchEmpty.textContent = `Cambiando a ${selection.name}…`;
  branchEmpty.hidden = false;
  try {
    let result = await window.visorgit.switchWorktreeBranch(selection);
    if (session !== worktreeSession) return;
    if (result.requiresChoice) {
      const choice = await requestBranchSwitchChoice(selection.currentBranch, selection.name);
      if (session !== worktreeSession) return;
      if (!choice) {
        closeBranchPicker();
        branch.focus();
        return;
      }
      selection.choice = choice;
      result = await window.visorgit.switchWorktreeBranch(selection);
      if (session !== worktreeSession) return;
    }
    if (result.error) {
      if (result.worktreeUpdated || result.branchChanged) await refreshWorktree();
      if (branchPopup.hidden) showWorktreeError(result.error);
      else {
        branchEmpty.dataset.state = 'error';
        branchEmpty.textContent = result.error;
        branchEmpty.hidden = false;
      }
      return;
    }
    if (selection.choice === 'bring' || result.warning) setRepositoryTab(changesTab);
    await refreshWorktree();
    if (session !== worktreeSession) return;
    if (result.warning) showWorktreeError(result.warning);
    operationStatus.textContent = selection.choice === 'leave'
      ? `Los cambios quedaron guardados en ${selection.currentBranch || 'la rama actual'}; rama cambiada a ${result.branch}.`
      : `Rama cambiada a ${result.branch}.`;
    closeBranchPicker();
  } catch {
    branchEmpty.dataset.state = 'error';
    branchEmpty.textContent = 'No se pudo cambiar de rama.';
  } finally {
    writing = false;
    updateSavedWorktreeButtons();
    updateGitButtons();
  }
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
  renderBranchStashAccess(members);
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
  filterModifiedFiles();
  updateGitButtons();
  files.scrollTop = scrollTop;
  focusedButton?.focus({ preventScroll: true });
  if (retained) retainDiffFile(retained.path, retained.label, retained.file, retained.button, true);
  else if (diffSelection) resetDiff();
  updateFileActionButtons();
}

function renderPendingCommits() {
  const activeMerges = document.querySelector('#active-merges');
  activeMerges.replaceChildren();
  const merging = (activeView?.members ?? []).filter(({ mergeHead }) => mergeHead);
  activeMerges.hidden = merging.length === 0;
  for (const { path, name, branch, head, mergeHead } of merging) {
    const card = document.createElement('article');
    card.className = 'pending-commit';
    const label = document.createElement('strong');
    label.textContent = `Merge en curso · ${name || branch}`;
    const actions = document.createElement('div');
    actions.className = 'merge-actions';
    for (const [action, title] of [['finish', 'Finalizar merge'], ['abort', 'Abortar merge']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary-button';
      button.textContent = title;
      button.addEventListener('click', () => {
        void window.visorgit.resolveMerge({ path, branch, head, mergeHead, action })
          .catch(() => showWorktreeError('No se pudo completar la operación de merge.'));
      });
      actions.append(button);
    }
    card.append(label, actions);
    activeMerges.append(card);
  }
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
  if (opening || (writing && !committing)) return;
  prepareWorktreeOpen('Leyendo worktrees del grupo…');
  try {
    const result = await window.visorgit.openWorktreeGroup(groupName);
    if (result.error) showWorktreeError(result.error);
    else {
      worktreeSession = Symbol();
      restoreProjectChecks(`group:${result.groupName}`);
      renderWorktreeGroup(result.groupName, result.members);
      await uncheckChangedFiles();
      await checkSavedDiffLines();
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
  if (opening || (writing && !committing)) return;
  prepareWorktreeOpen('Leyendo cambios…');

  try {
    const result = await window.visorgit.openWorktree(path);
    if (result.error) showWorktreeError(result.error);
    else {
      worktreeSession = Symbol();
      restoreProjectChecks(`worktree:${result.path}`);
      renderWorktree(result);
      await uncheckChangedFiles();
      await checkSavedDiffLines();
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
        await uncheckChangedFiles();
        await checkSavedDiffLines();
      }
    } catch {
      if (worktreeSession === session) showWorktreeError('No se pudo actualizar el árbol de trabajo.');
    }
  });
  return refreshQueue;
}

window.addEventListener('focus', refreshWorktree);
window.visorgit.onWorktreeChanged(refreshWorktree);
window.visorgit.onBranchesChanged(() => {
  if (!branchPopup.hidden) void openBranchPicker();
});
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
  const target = { path: row.dataset.worktreePath, fileId: row.dataset.fileId };
  const selectedByKey = new Map();
  for (const fileRow of files.querySelectorAll(visibleFileRows)) {
    const fileButton = fileRow.querySelector('.file-select');
    const checkbox = fileRow.querySelector('.commit-file');
    if (!fileButton || !(checkbox?.checked || checkbox?.indeterminate || fileButton.classList.contains('range-selected'))) continue;
    const selection = { path: fileButton.dataset.worktreePath, fileId: fileButton.dataset.fileId };
    selectedByKey.set(fileSelectionKey(selection.path, selection.fileId), selection);
  }
  const selectedFiles = [...selectedByKey.values()];
  const includesTarget = selectedFiles.some((selection) =>
    selection.path === target.path && selection.fileId === target.fileId);
  void window.visorgit.showFileMenu(target.path, target.fileId, undefined,
    includesTarget ? selectedFiles : [target]).catch(() => {
    showWorktreeError('No se pudo abrir el menú del archivo.');
  });
});
