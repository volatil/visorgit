const details = document.querySelector('#details');
const diffPath = document.querySelector('#diff-path');
const diffTabs = document.querySelector('#diff-tabs');
const diffNotice = document.querySelector('#diff-notice');
const diffNoticeText = document.querySelector('#diff-notice-text');
const diffPanel = document.querySelector('#diff-panel');
const diffMessage = document.querySelector('#diff-message');
const diffImage = document.querySelector('#diff-image');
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
let lineDrag;
let savedDiffLines = new Map();

function matchesSavedDiff(path, id) {
  return savedDiffLines.get(fileSelectionKey(path, id));
}

function clearSavedDiffLines(path, id) {
  const saved = matchesSavedDiff(path, id);
  if (!saved) return;
  if (diffSelection?.lines === saved.lines) {
    diffSelection.lines.clear();
    for (const button of diffLines.querySelectorAll('.diff-line-toggle[aria-pressed="true"]')) {
      button.setAttribute('aria-pressed', 'false');
      button.closest('td').classList.remove('diff-line-selected');
    }
  }
  savedDiffLines.delete(fileSelectionKey(path, id));
}

function setDiffLineChecked(button, checked) {
  const id = button.dataset.lineId;
  if (checked) diffSelection.lines.add(id);
  else diffSelection.lines.delete(id);
  button.setAttribute('aria-pressed', String(checked));
  button.closest('td').classList.toggle('diff-line-selected', checked);
}

function isWholeDiffFileChecked() {
  return diffSelection && checkedFiles.has(fileSelectionKey(diffSelection.worktreePath, diffSelection.file.id));
}

function startEditingDiffLines() {
  if (!isWholeDiffFileChecked()) return;
  const { worktreePath, file, lines } = diffSelection;
  for (const button of diffLines.querySelectorAll('.diff-line-toggle')) lines.add(button.dataset.lineId);
  for (const checkbox of files.querySelectorAll('.commit-file:checked')) {
    if (checkbox.dataset.path === worktreePath && checkbox.dataset.id === file.id) checkbox.checked = false;
  }
}

diffLines.addEventListener('pointerdown', (event) => {
  const numberCell = event.target.closest('.line-number');
  if (!numberCell) return;
  const gutter = diffContent.classList.contains('diff-split') ? numberCell : numberCell.parentElement;
  const button = gutter.querySelector('.diff-line-toggle:enabled');
  if (!button || event.button !== 0 || event.pointerType !== 'mouse' || !diffSelection?.lines) return;
  event.preventDefault();
  button.focus({ preventScroll: true });
  const cell = button.closest('td');
  startEditingDiffLines();
  const checked = !diffSelection.lines.has(button.dataset.lineId);
  lineDrag = { pointerId: event.pointerId, row: cell.parentElement, column: cell.cellIndex, checked, lines: diffSelection.lines };
  setDiffLineChecked(button, checked);
  updateGitButtons();
});

document.addEventListener('pointermove', (event) => {
  if (!lineDrag || lineDrag.pointerId !== event.pointerId) return;
  if (!(event.buttons & 1) || lineDrag.lines !== diffSelection?.lines || !diffLines.contains(lineDrag.row)) {
    lineDrag = undefined;
    return;
  }
  const numberCell = event.target.closest('.line-number');
  if (!numberCell || (diffContent.classList.contains('diff-split') && numberCell.cellIndex !== lineDrag.column)) return;
  const row = numberCell.parentElement;
  if (!row || row.parentElement !== diffLines || row === lineDrag.row) return;

  const first = Math.min(row.sectionRowIndex, lineDrag.row.sectionRowIndex);
  const last = Math.max(row.sectionRowIndex, lineDrag.row.sectionRowIndex);
  const split = diffContent.classList.contains('diff-split');
  for (let index = first; index <= last; index += 1) {
    const current = diffLines.rows[index];
    const group = split ? current.cells[lineDrag.column] : current;
    const button = group?.querySelector('.diff-line-toggle:enabled');
    if (button) setDiffLineChecked(button, lineDrag.checked);
  }
  lineDrag.row = row;
  updateGitButtons();
});

for (const type of ['pointerup', 'pointercancel']) {
  document.addEventListener(type, (event) => {
    if (lineDrag?.pointerId === event.pointerId) lineDrag = undefined;
  });
}
window.addEventListener('blur', () => { lineDrag = undefined; });

function showDiffNotice(text = '') {
  diffNotice.hidden = !text;
  diffNoticeText.textContent = text;
}

function clearDiffImage() {
  const image = diffImage.firstElementChild;
  if (image) URL.revokeObjectURL(image.src);
  diffImage.replaceChildren();
  diffImage.hidden = true;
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
  clearDiffImage();
  diffPanel.removeAttribute('aria-busy');
}

function rememberDiffLines() {
  const selected = diffSelection;
  if (!selected?.lines) return;
  const key = fileSelectionKey(selected.worktreePath, selected.file.id);
  if (!selected.lines.size) {
    savedDiffLines.delete(key);
    return;
  }
  if (savedDiffLines.get(key)?.lines === selected.lines) return;
  savedDiffLines.set(key, {
    path: selected.worktreePath,
    id: selected.file.id,
    fingerprint: selected.fingerprint,
    lines: selected.lines,
    total: diffLines.querySelectorAll('.diff-line-toggle').length,
  });
}

function partialCommitSelections() {
  return [...savedDiffLines.values()].map(({ path, id, fingerprint, lines }) => ({
    path, id, fingerprint, lines: [...lines],
  }));
}

function updateDiffLineSelection() {
  const wholeFile = isWholeDiffFileChecked();
  for (const cell of diffLines.querySelectorAll('[data-diff-line-changed]')) {
    const button = cell.querySelector('.diff-line-toggle');
    const marked = Boolean(wholeFile || (button && diffSelection?.lines?.has(button.dataset.lineId)));
    cell.classList.toggle('diff-line-selected', marked);
    button?.setAttribute('aria-pressed', String(marked));
  }
  diffLineSelection.hidden = !diffSelection?.lines;
  const count = diffSelection?.lines?.size ?? 0;
  if (wholeFile) diffLineSelection.textContent = 'Archivo completo incluido en el commit.';
  else if (count) diffLineSelection.textContent = `Líneas para el commit: ${count}. Este commit incluye solo estas líneas.`;
  else diffLineSelection.textContent = 'Marca las líneas que quieres incluir en el commit.';
}

function renderLineNumber(row, line, number, selectable, showTick) {
  const cell = row.insertCell();
  cell.className = 'line-number';
  cell.textContent = number ?? '';
  if (!showTick && !selectable) return;

  cell.dataset.diffLineChanged = '';
  const tick = document.createElement('span');
  tick.className = 'diff-line-tick';
  tick.textContent = '✓';
  tick.setAttribute('aria-hidden', 'true');
  if (!selectable) {
    cell.prepend(tick);
    return;
  }

  cell.classList.add('line-number-selectable');
  const id = line.kind === 'added' ? '+' + line.after : '-' + line.before;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'diff-line-toggle';
  button.dataset.lineId = id;
  button.textContent = number;
  button.setAttribute('aria-label', `Incluir línea ${number} ${line.kind === 'added' ? 'agregada' : 'eliminada'}`);
  button.addEventListener('click', (event) => {
    if (event.detail > 0 && event.pointerType === 'mouse') return;
    startEditingDiffLines();
    setDiffLineChecked(button, !diffSelection.lines.has(id));
    updateGitButtons();
  });
  cell.replaceChildren(tick, button);
  setDiffLineChecked(button, diffSelection.lines.has(id));
}

function markChangedParts(code, parts) {
  const ranges = [];
  let offset = 0;
  for (const [text, changed] of parts) {
    if (changed && text.length) ranges.push({ start: offset, end: offset + text.length });
    offset += text.length;
  }
  if (!ranges.length) return;

  const nodes = [];
  const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
  let node;
  let position = 0;
  while ((node = walker.nextNode())) {
    const end = position + node.nodeValue.length;
    nodes.push({ node, start: position, end });
    position = end;
  }

  for (const entry of nodes) {
    const overlaps = ranges
      .map(({ start, end }) => [Math.max(start, entry.start), Math.min(end, entry.end)])
      .filter(([start, end]) => start < end)
      .sort((left, right) => right[0] - left[0]);
    let prefix = entry.node;
    for (const [start, end] of overlaps) {
      const selected = prefix.splitText(start - entry.start);
      selected.splitText(end - start);
      const mark = document.createElement('mark');
      selected.parentNode.insertBefore(mark, selected);
      mark.append(selected);
    }
  }
}

function renderLineSource(row, line) {
  const cell = row.insertCell();
  cell.className = 'line-source';
  if (!line) return;
  const sign = document.createElement('span');
  sign.className = 'line-sign';
  sign.setAttribute('aria-hidden', 'true');
  sign.textContent = { added: '+', removed: '−', context: '' }[line.kind];
  const code = document.createElement('code');
  if (line.highlighted !== undefined) code.innerHTML = line.highlighted.replaceAll('\r', '␍');
  else code.textContent = line.text.replaceAll('\r', '␍');
  if (line.parts) markChangedParts(code, line.parts);
  if (line.noNewline) {
    const note = document.createElement('span');
    note.className = 'line-note';
    note.textContent = 'Sin salto de línea final';
    code.append(note);
  }
  cell.append(sign, code);
}

function renderDiff(result) {
  if (diffSelection) {
    const { worktreePath, file, view } = diffSelection;
    const sameFile = matchesSavedDiff(worktreePath, file.id);
    if (sameFile && view === 'unstaged' && result.fingerprint &&
        (!result.selectable || result.fingerprint !== sameFile.fingerprint)) {
      clearSavedDiffLines(worktreePath, file.id);
      showDiffNotice('El diff cambió. Vuelve a seleccionar las líneas.');
    }
    diffSelection.lines = result.selectable
      ? (matchesSavedDiff(worktreePath, file.id)?.lines ?? new Set())
      : null;
  }
  diffMessage.textContent = result.error ?? result.message ?? '';
  diffMessage.classList.toggle('error', Boolean(result.error));
  diffMessage.hidden = !diffMessage.textContent;
  diffContent.hidden = !result.hunks;
  clearDiffImage();
  if (result.image) {
    const image = document.createElement('img');
    image.alt = diffSelection.file.path;
    image.addEventListener('error', () => {
      if (image.parentElement !== diffImage) return;
      clearDiffImage();
      diffMessage.textContent = 'No se pudo mostrar la vista previa de la imagen.';
      diffMessage.hidden = false;
    }, { once: true });
    image.src = URL.createObjectURL(new Blob([result.image.bytes], { type: result.image.type }));
    diffImage.append(image);
    diffImage.hidden = false;
  }
  if (!result.hunks) {
    diffLines.replaceChildren();
    updateGitButtons();
    return;
  }

  showDiffRows(diffLines, result.hunks, Boolean(diffSelection?.lines));
}

const diffTables = new Map();
const expandedDiffGaps = new WeakMap();
let diffLayout = localStorage.getItem('visorgit-diff-layout') === 'split' ? 'split' : 'inline';

for (const table of document.querySelectorAll('.diff-content')) {
  const controls = document.createElement('div');
  controls.className = 'diff-layout-controls';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Vista del diff');
  for (const [layout, label] of [['split', 'Lado a lado'], ['inline', 'En línea']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.layout = layout;
    button.addEventListener('click', () => {
      if (diffLayout === layout) return;
      diffLayout = layout;
      localStorage.setItem('visorgit-diff-layout', layout);
      for (const [body, state] of diffTables) {
        if (!body.closest('table').hidden && body.childElementCount) {
          showDiffRows(body, state.hunks, state.selectable);
        }
      }
    });
    controls.append(button);
  }
  const panel = table.parentElement;
  panel.before(controls);
  diffTables.set(table.tBodies[0], { controls });
}

function showDiffRows(body, hunks, selectable = false) {
  const state = diffTables.get(body);
  Object.assign(state, { hunks, selectable });
  const table = body.closest('table');
  const split = diffLayout === 'split';
  table.classList.toggle('diff-split', split);
  table.querySelector('colgroup')?.remove();
  if (split) {
    const columns = document.createElement('colgroup');
    for (let index = 0; index < 4; index += 1) {
      const column = document.createElement('col');
      if (index % 2 === 0) column.className = 'diff-number-column';
      columns.append(column);
    }
    table.tHead.before(columns);
  }
  for (const button of state.controls.children) {
    button.setAttribute('aria-pressed', String(button.dataset.layout === diffLayout));
  }
  const heading = table.tHead.rows[0];
  heading.replaceChildren();
  table.tHead.hidden = !split;
  for (const label of split ? ['Antes', 'Después'] : ['Antes', 'Después', 'Código']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.colSpan = split ? 2 : 1;
    th.textContent = label;
    heading.append(th);
  }

  const rows = document.createDocumentFragment();
  function appendPair(before, after) {
    const row = document.createElement('tr');
    for (const [line, number] of [[before, before?.before], [after, after?.after]]) {
      const changed = Boolean(line) && line.kind !== 'context';
      renderLineNumber(row, line, number, selectable && changed, body === diffLines && changed);
      renderLineSource(row, line);
      if (line) {
        row.cells[row.cells.length - 2].classList.add('diff-' + line.kind);
        row.cells[row.cells.length - 1].classList.add('diff-' + line.kind);
      }
    }
    rows.append(row);
  }
  for (const [index, hunk] of hunks.entries()) {
    const selection = body === diffLines ? diffSelection : undefined;
    if (index && selection?.fingerprint) {
      appendDiffGap(rows, hunks[index - 1], hunk, split, selection, () => {
        if (state.hunks === hunks) showDiffRows(body, hunks, selectable);
      }, appendPair);
    }
    const header = document.createElement('tr');
    header.className = 'diff-hunk';
    const cell = header.insertCell();
    cell.colSpan = split ? 4 : 2;
    cell.textContent = hunk.header;
    if (!expandedDiffGaps.has(hunk)) rows.append(header);
    if (split) {
      let before = [];
      let after = [];
      function flush() {
        for (let i = 0; i < Math.max(before.length, after.length); i += 1) appendPair(before[i], after[i]);
        before = [];
        after = [];
      }
      for (const line of hunk.lines) {
        if (line.kind === 'context') {
          flush();
          appendPair(line, line);
        } else if (line.kind === 'removed') before.push(line);
        else after.push(line);
      }
      flush();
    } else {
      for (const line of hunk.lines) {
        const row = document.createElement('tr');
        row.className = 'diff-' + line.kind;
        const number = line.kind === 'removed' ? line.before : (line.after ?? line.before);
        renderLineNumber(row, line, number, selectable && line.kind !== 'context', body === diffLines && line.kind !== 'context');
        renderLineSource(row, line);
        rows.append(row);
      }
    }
  }
  body.replaceChildren(rows);
  if (body === diffLines) updateGitButtons();
}

function appendDiffGap(rows, previous, next, split, selection, redraw, appendPair) {
  const range = / \+(\d+)(?:,(\d+))? @@/;
  const from = range.exec(previous.header);
  const to = range.exec(next.header);
  if (!from || !to) return;
  const start = Number(from[1]) + (Number(from[2] ?? 1) || 1);
  const end = Number(to[1]) + (to[2] === '0' ? 1 : 0);
  if (end <= start) return;

  const expanded = expandedDiffGaps.get(next);
  if (expanded) {
    for (const line of expanded) {
      if (split) appendPair(line, line);
      else {
        const row = document.createElement('tr');
        renderLineNumber(row, line, line.after, false, false);
        renderLineSource(row, line);
        rows.append(row);
      }
    }
    return;
  }

  const row = document.createElement('tr');
  row.className = 'diff-hunk';
  const cell = row.insertCell();
  cell.colSpan = split ? 4 : 2;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary-button diff-gap-toggle';
  const label = `Mostrar líneas sin cambios (${end - start})`;
  button.setAttribute('aria-label', label);
  button.title = label;
  const svgNamespace = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(svgNamespace, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('width', '16');
  icon.setAttribute('height', '16');
  icon.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svgNamespace, 'path');
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('d', 'M4 22v-2h16v2zm8-3l-4-4l1.4-1.4l1.6 1.55v-6.3L9.4 10.4L8 9l4-4l4 4l-1.4 1.4L13 8.85v6.3l1.6-1.55L16 15zM4 4V2h16v2z');
  icon.append(path);
  button.append(icon);
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  cell.append(button, status);
  rows.append(row);
  const { fingerprint } = selection;
  button.addEventListener('click', async () => {
    button.disabled = true;
    status.textContent = ' Cargando…';
    const result = await requestDiff(selection.worktreePath, selection.file, selection.view, false, fingerprint);
    if (selection !== diffSelection || fingerprint !== selection.fingerprint) return;
    const context = result.hunks?.flatMap(({ lines }) => lines).filter((line) =>
      line.kind === 'context' && line.after >= start && line.after < end);
    if (context?.length !== end - start) {
      status.textContent = ' ' + (result.error ?? 'No se pudieron mostrar las líneas omitidas.');
      button.disabled = false;
      return;
    }
    expandedDiffGaps.set(next, context);
    redraw();
  });
}

async function requestDiff(worktreePath, file, view, fingerprintOnly = false, contextFor) {
  try {
    return await window.visorgit.readDiff(worktreePath, file.id, view, fingerprintOnly, contextFor);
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
  diffPanel.setAttribute('aria-busy', 'true');

  reading.done = requestDiff(selected.worktreePath, selected.file, view).then((result) => {
    if (diffSelection !== selected || selected.reading !== reading) return;
    diffPanel.setAttribute('aria-busy', 'false');
    if (result.error && keepVisible) {
      showDiffNotice('No se pudo actualizar el diff.');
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
    loadDiff(file.views[0], true);
    return;
  }

  const result = await requestDiff(selected.worktreePath, file, view, true);
  if (diffSelection !== selected || selected.file !== file || selected.reading !== reading) return;

  if (result.error) showDiffNotice('No se pudo comprobar si el diff cambió.');
  else if (result.fingerprint !== fingerprint) loadDiff(view, true);
}

async function checkSavedDiffLines() {
  const invalidated = await Promise.all([...savedDiffLines.values()].map(checkSavedDiffSelection));
  if (!invalidated.some(Boolean)) return;
  updateGitButtons();
  showWorktreeError('El diff cambió. Vuelve a seleccionar las líneas.');
}

async function checkSavedDiffSelection(saved) {
  const member = activeView?.members.find(({ path }) => path === saved.path);
  if (!member || member.error) return;
  const file = member.files?.find(({ id }) => id === saved.id);
  const result = file?.views.includes('unstaged')
    ? await requestDiff(saved.path, file, 'unstaged', true)
    : {};
  if (saved !== matchesSavedDiff(saved.path, saved.id) || result.error || result.fingerprint === saved.fingerprint) return;
  clearSavedDiffLines(saved.path, saved.id);
  return true;
}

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

window.VisorGitDiffView = Object.freeze({ showRows: showDiffRows });
