const details = document.querySelector('#details');
const diffPath = document.querySelector('#diff-path');
const diffTabs = document.querySelector('#diff-tabs');
const diffNotice = document.querySelector('#diff-notice');
const diffNoticeText = document.querySelector('#diff-notice-text');
const reloadDiffButton = document.querySelector('#reload-diff');
const diffPanel = document.querySelector('#diff-panel');
const diffMessage = document.querySelector('#diff-message');
const diffContent = document.querySelector('#diff-content');
const diffLines = document.querySelector('#diff-lines');
const diffLineSelection = document.querySelector('#diff-line-selection');

const viewLabels = {
  staged: 'Preparado',
  unstaged: 'Pendiente',
  untracked: 'Sin seguimiento',
  conflict: 'Conflicto',
};

let diffSelection;

function showDiffNotice(text = '') {
  diffNotice.hidden = !text;
  diffNoticeText.textContent = text;
}

function resetDiff() {
  details.hidden = true;
  diffSelection?.button.setAttribute('aria-pressed', 'false');
  diffSelection = undefined;
  diffLineSelection.hidden = true;
  showDiffNotice();
  diffPath.textContent = '';
  diffTabs.replaceChildren();
  diffLines.replaceChildren();
  diffPanel.removeAttribute('aria-busy');
}

function partialCommitSelection() {
  if (!diffSelection?.lines?.size) return null;
  return {
    path: diffSelection.worktreePath,
    id: diffSelection.file.id,
    fingerprint: diffSelection.fingerprint,
    lines: [...diffSelection.lines],
  };
}

function updateDiffLineSelection() {
  diffLineSelection.hidden = !diffSelection?.lines;
  const count = diffSelection?.lines?.size ?? 0;
  diffLineSelection.textContent = count
    ? `Líneas para el commit: ${count}. Este commit incluye solo estas líneas.`
    : 'Marca las líneas que quieres incluir en el commit.';
}

function renderDiffLine(line, selectable = Boolean(diffSelection?.lines)) {
  const row = document.createElement('tr');
  row.className = `diff-${line.kind}`;
  for (const number of [line.before, line.after]) {
    const cell = row.insertCell();
    cell.className = 'line-number';
    cell.textContent = number ?? '';
  }
  if (selectable && line.kind !== 'context') {
    const id = line.kind === 'added' ? '+' + line.after : '-' + line.before;
    const cell = row.cells[line.kind === 'added' ? 1 : 0];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'diff-line-toggle';
    button.textContent = line.after ?? line.before;
    button.setAttribute('aria-label', `Incluir línea ${button.textContent} ${line.kind === 'added' ? 'agregada' : 'eliminada'}`);
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      if (diffSelection.lines.has(id)) diffSelection.lines.delete(id);
      else diffSelection.lines.add(id);
      const selected = diffSelection.lines.has(id);
      button.setAttribute('aria-pressed', String(selected));
      row.classList.toggle('diff-line-selected', selected);
      updateGitButtons();
    });
    const tick = document.createElement('span');
    tick.className = 'diff-line-tick';
    tick.textContent = '✓';
    tick.setAttribute('aria-hidden', 'true');
    cell.replaceChildren(button);
    row.cells[0].prepend(tick);
  }

  const cell = row.insertCell();
  cell.className = 'line-source';
  const sign = document.createElement('span');
  sign.className = 'line-sign';
  sign.setAttribute('aria-hidden', 'true');
  sign.textContent = { added: '+', removed: '−', context: '' }[line.kind];
  const code = document.createElement('code');
  for (const [text, modified] of line.parts ?? [[line.text, false]]) {
    const displayed = text.replaceAll('\r', '␍');
    if (modified) {
      const mark = document.createElement('mark');
      mark.textContent = displayed;
      code.append(mark);
    } else {
      code.append(displayed);
    }
  }
  if (line.noNewline) {
    const note = document.createElement('span');
    note.className = 'line-note';
    note.textContent = 'Sin salto de línea final';
    code.append(note);
  }
  cell.append(sign, code);
  return row;
}

function renderDiff(result) {
  if (diffSelection) diffSelection.lines = result.selectable ? new Set() : null;
  diffMessage.textContent = result.error ?? result.message ?? '';
  diffMessage.classList.toggle('error', Boolean(result.error));
  diffMessage.hidden = !diffMessage.textContent;
  diffContent.hidden = !result.hunks;
  if (!result.hunks) {
    diffLines.replaceChildren();
    updateGitButtons();
    return;
  }

  diffLines.replaceChildren(renderDiffRows(result.hunks, Boolean(diffSelection?.lines)));
  updateGitButtons();
}

function renderDiffRows(hunks, selectable = false) {
  const rows = document.createDocumentFragment();
  for (const hunk of hunks) {
    const header = document.createElement('tr');
    header.className = 'diff-hunk';
    const cell = header.insertCell();
    cell.colSpan = 3;
    cell.textContent = hunk.header;
    rows.append(header);
    for (const line of hunk.lines) rows.append(renderDiffLine(line, selectable));
  }
  return rows;
}

async function requestDiff(worktreePath, file, view, fingerprintOnly = false) {
  try {
    return await window.visorgit.readDiff(worktreePath, file.id, view, fingerprintOnly);
  } catch {
    return { error: 'No se pudo leer el diff de este archivo.' };
  }
}

function renderDiffTabs() {
  const { file, view } = diffSelection;
  const views = Object.keys(viewLabels).filter((kind) => kind === view || file.views.includes(kind));
  const tabViews = views.length > 1 ? views : [];
  diffTabs.hidden = !tabViews.length;

  if (tabViews.join() !== [...diffTabs.children].map((tab) => tab.dataset.view).join()) {
    diffTabs.replaceChildren();
    for (const kind of tabViews) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.dataset.view = kind;
      tab.id = `diff-tab-${kind}`;
      tab.textContent = viewLabels[kind];
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'diff-panel');
      tab.addEventListener('click', () => {
        if (kind !== diffSelection.view) loadDiff(kind);
      });
      diffTabs.append(tab);
    }
  }

  if (tabViews.length) {
    diffPanel.setAttribute('role', 'tabpanel');
    diffPanel.setAttribute('aria-labelledby', `diff-tab-${view}`);
    for (const tab of diffTabs.children) {
      const selected = tab.dataset.view === view;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
  } else {
    diffPanel.removeAttribute('role');
    diffPanel.removeAttribute('aria-labelledby');
  }
}

function loadDiff(view, keepVisible = false) {
  const selected = diffSelection;
  const reading = {};
  selected.reading = reading;
  if (!keepVisible) {
    selected.view = view;
    selected.fingerprint = undefined;
    renderDiffTabs();
    showDiffNotice();
    diffPanel.scrollTo(0, 0);
    renderDiff({ message: 'Leyendo diff…' });
  }
  reloadDiffButton.disabled = true;
  diffPanel.setAttribute('aria-busy', 'true');

  reading.done = requestDiff(selected.worktreePath, selected.file, view).then((result) => {
    if (diffSelection !== selected || selected.reading !== reading) return;
    diffPanel.setAttribute('aria-busy', 'false');
    reloadDiffButton.disabled = false;
    if (result.error && keepVisible) {
      showDiffNotice('No se pudo recargar el diff. Puedes volver a intentarlo.');
      return;
    }
    selected.view = view;
    selected.fingerprint = result.fingerprint;
    renderDiffTabs();
    showDiffNotice();
    renderDiff(result);
  });
}

function selectDiffFile(file, button, worktreePath, worktreeLabel, showWorktreeContext) {
  if (diffSelection?.file.id === file.id && diffSelection.worktreePath === worktreePath) return;
  diffSelection?.button.setAttribute('aria-pressed', 'false');
  diffSelection = { file, button, worktreePath, worktreeLabel, showWorktreeContext };
  button.setAttribute('aria-pressed', 'true');
  diffPath.textContent = showWorktreeContext ? `${worktreeLabel} · ${file.path}` : file.path;
  details.hidden = false;
  loadDiff(file.views[0]);
}

function retainDiffFile(worktreePath, worktreeLabel, file, button, showWorktreeContext) {
  diffSelection.worktreePath = worktreePath;
  diffSelection.worktreeLabel = worktreeLabel;
  diffSelection.showWorktreeContext = showWorktreeContext;
  diffSelection.file = file;
  diffSelection.button = button;
  diffPath.textContent = showWorktreeContext ? `${worktreeLabel} · ${file.path}` : file.path;
  button.setAttribute('aria-pressed', 'true');
  renderDiffTabs();
}

async function checkVisibleDiff() {
  const selected = diffSelection;
  if (!selected) return;

  const { reading } = selected;
  await reading.done;
  if (diffSelection !== selected || selected.reading !== reading) return;

  const { file, view, fingerprint } = selected;
  if (!file.views.includes(view)) {
    showDiffNotice('Cambió el estado de este archivo. Recarga el diff para ver el estado actual.');
    return;
  }

  const result = await requestDiff(selected.worktreePath, file, view, true);
  if (diffSelection !== selected || selected.file !== file || selected.reading !== reading) return;

  if (result.error) showDiffNotice('No se pudo comprobar si el diff cambió.');
  else if (result.fingerprint !== fingerprint) showDiffNotice('El diff cambió desde que lo abriste.');
  else showDiffNotice();
}

reloadDiffButton.addEventListener('click', () => {
  const { file, view } = diffSelection;
  loadDiff(file.views.includes(view) ? view : file.views[0], true);
});

diffTabs.addEventListener('keydown', (event) => {
  const tabs = [...diffTabs.children];
  const index = tabs.indexOf(event.target);
  const offset = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (index < 0 || !offset) return;
  event.preventDefault();
  const tab = tabs[(index + offset + tabs.length) % tabs.length];
  tab.focus();
  tab.click();
});

window.VisorGitDiffView = Object.freeze({ renderRows: renderDiffRows });
