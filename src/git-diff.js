const { createHash } = require('node:crypto');
const { diffChars } = require('diff');

function alternateChanges(lines) {
  const ordered = [];
  let removed = [];
  let added = [];

  function appendChanges() {
    for (let index = 0; index < Math.max(removed.length, added.length); index += 1) {
      const before = removed[index];
      const after = added[index];
      if (before && after) {
        const parts = diffChars(before.text, after.text, { maxEditLength: 256, timeout: 15 });
        if (parts) {
          before.parts = parts.filter((part) => !part.added).map((part) => [part.value, Boolean(part.removed)]);
          after.parts = parts.filter((part) => !part.removed).map((part) => [part.value, Boolean(part.added)]);
        }
      }
      if (before) ordered.push(before);
      if (after) ordered.push(after);
    }
    removed = [];
    added = [];
  }

  for (const line of lines) {
    if (line.kind === 'removed') removed.push(line);
    else if (line.kind === 'added') added.push(line);
    else {
      appendChanges();
      ordered.push(line);
    }
  }
  appendChanges();
  return ordered;
}

function parseDiff(stdout, fingerprintOnly = false) {
  const hunks = [];
  let hunk;
  let before;
  let after;
  let binary = false;
  const records = stdout.toString('utf8').split('\n');
  if (records.at(-1) === '') records.pop();

  for (const record of records) {
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(record);
    if (header) {
      hunk = { header: record, lines: [] };
      hunks.push(hunk);
      before = Number(header[1]);
      after = Number(header[2]);
      continue;
    }
    if (record.startsWith('diff --git ')) hunk = undefined;
    if (!hunk) {
      binary ||= record.startsWith('Binary files ');
      continue;
    }

    const prefix = record[0];
    const text = record.slice(1);
    if (prefix === '-') hunk.lines.push({ kind: 'removed', before: before++, text });
    else if (prefix === '+') hunk.lines.push({ kind: 'added', after: after++, anchor: Math.max(0, before - 1), text });
    else if (prefix === ' ' || record === '') hunk.lines.push({ kind: 'context', before: before++, after: after++, text });
    else if (prefix === '\\' && hunk.lines.length) hunk.lines.at(-1).noNewline = true;
  }

  const fingerprint = createHash('sha256').update(JSON.stringify({ hunks, binary })).digest('hex');
  if (fingerprintOnly) return { fingerprint };
  for (const section of hunks) section.lines = alternateChanges(section.lines);
  return { hunks, binary, fingerprint };
}

function changedLineId(line) {
  return line.kind === 'added' ? '+' + line.after : '-' + line.before;
}

function selectDiffLines(base, hunks, selected) {
  const lines = base.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const edits = hunks.flatMap(({ lines }) => lines).filter((line) => line.kind !== 'context');
  const ids = new Set(selected);
  const chosen = edits.filter((line) => ids.has(changedLineId(line)));
  if (chosen.length !== ids.size) throw new Error('La selección de líneas cambió.');
  const removed = new Set();
  const additions = new Map();
  for (const line of chosen) {
    if (line.kind === 'removed') {
      if (lines[line.before - 1] !== line.text + (line.noNewline ? '' : '\n')) {
        throw new Error('El contenido original cambió.');
      }
      removed.add(line.before);
    } else {
      if (line.anchor < 0 || line.anchor > lines.length) throw new Error('El contenido original cambió.');
      if (!additions.has(line.anchor)) additions.set(line.anchor, []);
      additions.get(line.anchor).push(line);
    }
  }
  const result = [];
  for (let position = 0; position <= lines.length; position += 1) {
    if (position > 0 && !removed.has(position)) result.push(lines[position - 1]);
    for (const line of (additions.get(position) ?? []).sort((a, b) => a.after - b.after)) {
      result.push(line.text + (line.noNewline ? '' : '\n'));
    }
  }
  return result.map((line, index) => index < result.length - 1 && !line.endsWith('\n') ? line + '\n' : line).join('');
}

module.exports = { parseDiff, selectDiffLines };
