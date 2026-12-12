const changesTab = document.querySelector('#changes-tab');
const historyTab = document.querySelector('#history-tab');
const changesView = document.querySelector('#changes-view');
const historyView = document.querySelector('#history-view');
const historyWorktree = document.querySelector('#history-worktree');
const historyStatus = document.querySelector('#history-status');
const historyCommits = document.querySelector('#history-commits');
const moreHistory = document.querySelector('#more-history');
const historyDetail = document.querySelector('#history-detail');
const historySubject = document.querySelector('#history-subject');
const historyAuthor = document.querySelector('#history-author');
const historyTime = document.querySelector('#history-time');
const historySha = document.querySelector('#history-sha');
const historyCopySha = document.querySelector('#history-copy-sha');
const historyCopyStatus = document.querySelector('#history-copy-status');
const historyAvatar = document.querySelector('#history-avatar');
const historyFiles = document.querySelector('#history-files');
const historyFileCount = document.querySelector('#history-file-count');
const historyFileName = document.querySelector('#history-file-name');
const historyDiffStatus = document.querySelector('#history-diff-status');
const historyDiffContent = document.querySelector('#history-diff-content');
const historyDiffLines = document.querySelector('#history-diff-lines');
const historyDate = new Intl.DateTimeFormat('es', { dateStyle: 'medium' });
const historyDateTime = new Intl.DateTimeFormat('es', {
  dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23',
});
let historySource;
let historyOffset = 0;
let historyRevision = 0;
let commitRevision = 0;
let historyFileRevision = 0;
let headerCommit;
let avatarUrl;
let copyTimer;
let historyRowAvatarRequests = new WeakMap();
let historyRowAvatarUrls = new WeakMap();
let historyRowAvatarLoading = new WeakSet();
const historyRowAvatars = new Set();
const historyRowAvatarObserver = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      historyRowAvatarObserver.unobserve(entry.target);
      void loadHistoryRowAvatar(entry.target);
    }
  }, { root: historyCommits, rootMargin: '100px' })
  : null;

function setRepositoryTab(tab) {
  const showingHistory = tab === historyTab;
  for (const button of [changesTab, historyTab]) {
    button.setAttribute('aria-selected', String(button === tab));
    button.tabIndex = button === tab ? 0 : -1;
  }
  changesView.hidden = showingHistory;
  historyView.hidden = !showingHistory;
  historyView.closest('.workspace').classList.toggle('show-history', showingHistory);
  if (showingHistory) syncHistoryView();
}

for (const tab of [changesTab, historyTab]) {
  tab.addEventListener('click', () => setRepositoryTab(tab));
  tab.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? changesTab : event.key === 'End' ? historyTab :
      tab === changesTab ? historyTab : changesTab;
    setRepositoryTab(next);
    next.focus();
  });
}
historyWorktree.addEventListener('change', syncHistoryView);
moreHistory.addEventListener('click', () => void loadHistoryPage());

function syncHistoryView() {
  if (historyView.hidden) return;
  const members = (activeView?.members ?? []).filter((member) => !member.error);
  const selected = members.find(({ path }) => path === historyWorktree.value) ?? members[0];
  historyWorktree.replaceChildren(...members.map(({ path, name }) => new Option(name || path, path)));
  historyWorktree.hidden = members.length < 2;
  if (selected) historyWorktree.value = selected.path;
  if (historySource && selected && historySource.path === selected.path && historySource.head === selected.head) return;

  historySource = selected;
  historyRevision += 1;
  commitRevision += 1;
  historyFileRevision += 1;
  historyOffset = 0;
  clearHistoryRowAvatars();
  historyCommits.replaceChildren();
  moreHistory.hidden = true;
  historyDetail.hidden = true;
  headerCommit = undefined;
  clearHistoryAvatar();
  if (!selected) {
    historyStatus.textContent = 'Abre un repositorio para ver su historial.';
    historyStatus.hidden = false;
    return;
  }
  void loadHistoryPage();
}

function historyRow(label, caption, onClick, avatar) {
  const row = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'history-row';
  button.setAttribute('aria-pressed', 'false');
  const content = document.createElement('span');
  content.className = 'history-row-content';
  const title = document.createElement('span');
  title.textContent = label;
  content.append(title);
  if (caption || avatar) {
    const metadata = document.createElement('span');
    metadata.className = 'history-row-meta';
    if (avatar) metadata.append(avatar);
    const meta = document.createElement('small');
    meta.textContent = caption;
    metadata.append(meta);
    content.append(metadata);
  }
  button.append(content);
  button.addEventListener('click', () => {
    button.closest('ul').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    void onClick();
  });
  row.append(button);
  return row;
}

function authorInitials(author) {
  return (author?.trim().split(/\s+/).slice(0, 2)
    .map((word) => Array.from(word)[0]).join('') || '?').toLocaleUpperCase('es');
}

function createHistoryRowAvatar(repo, commit, revision) {
  const avatar = document.createElement('span');
  avatar.className = 'history-avatar history-row-avatar';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = authorInitials(commit.author);
  historyRowAvatarRequests.set(avatar, { repo, hash: commit.hash, revision });
  historyRowAvatars.add(avatar);
  if (historyRowAvatarObserver) historyRowAvatarObserver.observe(avatar);
  else void loadHistoryRowAvatar(avatar);
  return avatar;
}

async function loadHistoryRowAvatar(element) {
  const selection = historyRowAvatarRequests.get(element);
  if (!selection || historyRowAvatarLoading.has(element) || !element.isConnected) return;
  historyRowAvatarLoading.add(element);
  const avatar = await window.visorgit.readCommitAvatar(selection.repo, selection.hash).catch(() => null);
  if (!avatar || !element.isConnected || selection.revision !== historyRevision ||
      historyRowAvatarRequests.get(element) !== selection) return;

  const url = URL.createObjectURL(new Blob([new Uint8Array(avatar.bytes)], { type: avatar.type }));
  historyRowAvatarUrls.set(element, url);
  const photo = document.createElement('img');
  photo.alt = '';
  photo.addEventListener('load', () => {
    if (element.isConnected && selection.revision === historyRevision &&
        historyRowAvatarRequests.get(element) === selection && historyRowAvatarUrls.get(element) === url) {
      element.replaceChildren(photo);
    } else URL.revokeObjectURL(url);
  }, { once: true });
  photo.addEventListener('error', () => {
    URL.revokeObjectURL(url);
    if (historyRowAvatarUrls.get(element) === url) historyRowAvatarUrls.delete(element);
  }, { once: true });
  photo.src = url;
}

function clearHistoryRowAvatars() {
  historyRowAvatarObserver?.disconnect();
  for (const element of historyRowAvatars) {
    const url = historyRowAvatarUrls.get(element);
    if (url) URL.revokeObjectURL(url);
  }
  historyRowAvatars.clear();
  historyRowAvatarRequests = new WeakMap();
  historyRowAvatarUrls = new WeakMap();
  historyRowAvatarLoading = new WeakSet();
}

async function loadHistoryPage() {
  if (!historySource) return;
  const revision = historyRevision;
  const { path } = historySource;
  moreHistory.disabled = true;
  historyStatus.hidden = false;
  historyStatus.textContent = 'Cargando commits…';
  const result = await window.visorgit.readHistory(path, historyOffset)
    .catch(() => ({ error: 'No se pudo cargar el historial.' }));
  if (revision !== historyRevision) return;
  moreHistory.disabled = false;
  historyStatus.textContent = result.error || 'Todavía no hay commits.';
  if (result.error) return;
  const fragment = document.createDocumentFragment();
  for (const commit of result.commits) {
    const metadata = commitMetadata(commit);
    const row = historyRow(commit.subject || '(Sin mensaje)', metadata,
      () => openHistoryCommit(path, commit), createHistoryRowAvatar(path, commit, revision));
    row.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      void window.visorgit.showCommitMenu(path, commit.hash).catch(() => {
        historyStatus.textContent = 'No se pudo abrir el menú del commit.';
        historyStatus.hidden = false;
      });
    });
    fragment.append(row);
  }
  historyCommits.append(fragment);
  historyOffset += result.commits.length;
  historyStatus.hidden = historyOffset > 0;
  moreHistory.hidden = !result.more;
}

function commitMetadata({ author, date }) {
  const formattedDate = Number.isFinite(Date.parse(date)) ? historyDate.format(new Date(date)) : '';
  return [author, formattedDate].filter(Boolean).join(' · ');
}

function clearHistoryAvatar() {
  historyAvatar.replaceChildren();
  if (avatarUrl) URL.revokeObjectURL(avatarUrl);
  avatarUrl = undefined;
}

function renderCommitHeader(repo, commit) {
  headerCommit = { repo, hash: commit.hash };
  historySubject.textContent = commit.subject || '(Sin mensaje)';
  historyAuthor.textContent = commit.author || 'Autor desconocido';
  const date = new Date(commit.date);
  const hasDate = Number.isFinite(date.getTime());
  historyTime.dateTime = hasDate ? commit.date : '';
  historyTime.textContent = hasDate ? historyDateTime.format(date) : '';
  historyTime.hidden = !hasDate;
  historySha.textContent = commit.hash;
  clearTimeout(copyTimer);
  historyCopyStatus.textContent = '';
  clearHistoryAvatar();
  historyAvatar.textContent = authorInitials(commit.author);
  void renderHistoryAvatar(headerCommit);
}

async function renderHistoryAvatar(selection) {
  const avatar = await window.visorgit.readCommitAvatar(selection.repo, selection.hash).catch(() => null);
  if (!avatar || headerCommit !== selection) return;
  const initials = historyAvatar.textContent;
  const url = URL.createObjectURL(new Blob([new Uint8Array(avatar.bytes)], { type: avatar.type }));
  avatarUrl = url;
  const photo = document.createElement('img');
  photo.alt = '';
  photo.addEventListener('load', () => {
    if (headerCommit === selection && avatarUrl === url) historyAvatar.replaceChildren(photo);
  }, { once: true });
  photo.addEventListener('error', () => {
    if (headerCommit !== selection || avatarUrl !== url) return;
    clearHistoryAvatar();
    historyAvatar.textContent = initials;
  }, { once: true });
  photo.src = url;
}

historyCopySha.addEventListener('click', async () => {
  const selection = headerCommit;
  if (!selection) return;
  const result = await window.visorgit.copyCommitSha(selection.repo, selection.hash)
    .catch(() => ({ error: 'No se pudo copiar el SHA.' }));
  if (headerCommit !== selection) return;
  clearTimeout(copyTimer);
  historyCopyStatus.textContent = result.error || 'SHA copiado';
  copyTimer = setTimeout(() => { historyCopyStatus.textContent = ''; }, 2500);
});

async function openHistoryCommit(repo, commit) {
  const revision = ++commitRevision;
  historyFileRevision += 1;
  historyDetail.hidden = false;
  renderCommitHeader(repo, commit);
  historyFiles.replaceChildren();
  historyFileCount.textContent = 'Cargando archivos…';
  historyFileName.textContent = '';
  showHistoryDiff();

  const result = await window.visorgit.readCommitHistory(repo, commit.hash)
    .catch(() => ({ error: 'No se pudieron cargar los archivos del commit.' }));
  if (revision !== commitRevision) return;
  if (result.error) {
    historyFileCount.textContent = result.error;
    return;
  }
  const count = result.files.length;
  historyFileCount.textContent = `${count} ${count === 1 ? 'archivo con cambios' : 'archivos con cambios'}`;
  const statuses = { A: ['+', 'Agregado', 'added'], D: ['−', 'Eliminado', 'deleted'], M: ['•', 'Modificado', 'modified'] };
  for (const file of result.files) {
    const row = historyRow(file.path, '', () => openHistoryDiff(repo, commit.hash, file));
    const [symbol, label, kind] = statuses[file.status] ?? statuses.M;
    const state = document.createElement('span');
    state.className = `history-file-state ${kind}`;
    state.textContent = symbol;
    state.setAttribute('aria-label', label);
    state.title = label;
    const button = row.firstChild;
    button.classList.add('history-file-row');
    button.append(state);
    button.disabled = file.unsupportedPath;
    if (!file.unsupportedPath) {
      row.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        void window.visorgit.showFileMenu(repo, file.path, commit.hash).catch(() => {
          historyFileCount.textContent = 'No se pudo abrir el menú del archivo.';
        });
      });
    }
    historyFiles.append(row);
  }
  historyFiles.querySelector('button:enabled')?.click();
}

async function openHistoryDiff(repo, hash, file) {
  const revision = ++historyFileRevision;
  historyFileName.textContent = file.path;
  showHistoryDiff({ message: 'Leyendo diff…' });
  const result = await window.visorgit.readCommitHistory(repo, hash, file.path)
    .catch(() => ({ error: 'No se pudo leer el diff del commit.' }));
  if (revision === historyFileRevision) showHistoryDiff(result);
}

function showHistoryDiff(result = {}) {
  historyDiffStatus.textContent = result.error || result.message || '';
  historyDiffStatus.hidden = !historyDiffStatus.textContent;
  historyDiffContent.hidden = !result.hunks;
  if (result.hunks) window.VisorGitDiffView.showRows(historyDiffLines, result.hunks);
  else historyDiffLines.replaceChildren();
}
