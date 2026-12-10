const details = document.querySelector('#details');
const diffPath = document.querySelector('#diff-path');
const diffTabs = document.querySelector('#diff-tabs');
const diffPanel = document.querySelector('#diff-panel');
const diffMessage = document.querySelector('#diff-message');
const diffContent = document.querySelector('#diff-content');
const diffLines = document.querySelector('#diff-lines');

const viewLabels = {
  staged: 'Preparado',
  unstaged: 'Pendiente',
  untracked: 'Sin seguimiento',
  conflict: 'Conflicto',
};

let selectedFileButton;
let latestDiff = 0;

function resetDiff() {
  latestDiff += 1;
  details.hidden = true;
  selectedFileButton?.setAttribute('aria-pressed', 'false');
  selectedFileButton = undefined;
  diffTabs.replaceChildren();
  diffLines.replaceChildren();
}

function renderDiffLine(line) {
  const row = document.createElement('tr');
  row.className = `diff-${line.kind}`;
  for (const number of [line.before, line.after]) {
    const cell = row.insertCell();
    cell.className = 'line-number';
    cell.textContent = number ?? '';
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
  diffMessage.textContent = result.error ?? result.message ?? '';
  diffMessage.classList.toggle('error', Boolean(result.error));
  diffMessage.hidden = !diffMessage.textContent;
  diffContent.hidden = !result.hunks;
  if (!result.hunks) return;

  const rows = document.createDocumentFragment();
  for (const hunk of result.hunks) {
    const header = document.createElement('tr');
    header.className = 'diff-hunk';
    const cell = header.insertCell();
    cell.colSpan = 3;
    cell.textContent = hunk.header;
    rows.append(header);
    for (const line of hunk.lines) rows.append(renderDiffLine(line));
  }
  diffLines.replaceChildren(rows);
}

async function loadDiff(index, view, tab) {
  const request = ++latestDiff;
  for (const button of diffTabs.children) {
    button.setAttribute('aria-selected', String(button === tab));
    button.tabIndex = button === tab ? 0 : -1;
  }

  diffLines.replaceChildren();
  diffPanel.scrollTo(0, 0);
  diffPanel.setAttribute('aria-busy', 'true');
  renderDiff({ message: 'Leyendo diff…' });
  let result;
  try {
    result = await window.visorgit.readDiff(index, view);
  } catch {
    result = { error: 'No se pudo leer el diff de este archivo.' };
  }
  if (request !== latestDiff) return;
  diffPanel.setAttribute('aria-busy', 'false');
  renderDiff(result);
}

function selectDiffFile(file, index, button) {
  selectedFileButton?.setAttribute('aria-pressed', 'false');
  selectedFileButton = button;
  button.setAttribute('aria-pressed', 'true');
  diffPath.textContent = file.path;
  details.hidden = false;

  const multiple = file.views.length > 1;
  diffTabs.hidden = !multiple;
  diffTabs.replaceChildren();
  if (multiple) {
    diffPanel.setAttribute('role', 'tabpanel');
    for (const view of file.views) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.id = `diff-tab-${view}`;
      tab.textContent = viewLabels[view];
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'diff-panel');
      tab.addEventListener('click', () => {
        diffPanel.setAttribute('aria-labelledby', tab.id);
        loadDiff(index, view, tab);
      });
      diffTabs.append(tab);
    }
    diffTabs.firstElementChild.click();
  } else {
    diffPanel.removeAttribute('role');
    diffPanel.removeAttribute('aria-labelledby');
    loadDiff(index, file.views[0]);
  }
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
