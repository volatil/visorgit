const { createHash } = require('node:crypto');
const hljs = require('highlight.js/lib/common');
const maxHighlightedCharacters = 250_000;
const maxHighlightedLineLength = 20_000;

const languageByExtension = new Map(Object.entries({
  '.c': 'c', '.h': 'c', '.cc': 'cpp', '.cpp': 'cpp', '.cxx': 'cpp', '.hpp': 'cpp',
  '.cs': 'csharp', '.css': 'css', '.go': 'go', '.graphql': 'graphql', '.gql': 'graphql',
  '.html': 'xml', '.htm': 'xml', '.xhtml': 'xml', '.svg': 'xml', '.xml': 'xml',
  '.java': 'java', '.js': 'javascript', '.cjs': 'javascript', '.mjs': 'javascript', '.jsx': 'javascript',
  '.json': 'json', '.jsonc': 'json', '.kt': 'kotlin', '.kts': 'kotlin', '.less': 'less',
  '.lua': 'lua', '.md': 'markdown', '.mdx': 'markdown', '.php': 'php', '.phtml': 'php',
  '.pl': 'perl', '.py': 'python', '.rb': 'ruby', '.rs': 'rust', '.scss': 'scss', '.sh': 'bash',
  '.sql': 'sql', '.swift': 'swift', '.toml': 'ini', '.ts': 'typescript', '.tsx': 'typescript',
  '.yaml': 'yaml', '.yml': 'yaml', '.twig': 'xml', '.vue': 'xml', '.ps1': 'powershell',
  '.bat': 'dos', '.cmd': 'dos', '.ini': 'ini', '.conf': 'ini', '.properties': 'properties',
}));

function syntaxLanguage(filePath) {
  const name = filePath.split('/').at(-1).toLowerCase();
  if (name === 'dockerfile' || name.startsWith('dockerfile.')) return 'dockerfile';
  if (name === 'makefile' || name === 'gnumakefile') return 'makefile';
  if (name === '.gitignore' || name === '.dockerignore') return 'ignore';
  if (name === '.env' || name.startsWith('.env.')) return 'bash';
  if (name === '.htaccess') return 'apache';
  return languageByExtension.get(name.slice(name.lastIndexOf('.'))) ?? 'plaintext';
}

function highlightHunks(hunks, filePath) {
  if (!filePath) return;
  const language = syntaxLanguage(filePath);
  if (language === 'plaintext' || !hljs.getLanguage(language)) return;
  let remaining = maxHighlightedCharacters;
  for (const { lines } of hunks) {
    for (const line of lines) {
      if (line.text.length > remaining || line.text.length > maxHighlightedLineLength) continue;
      line.highlighted = hljs.highlight(line.text, { language, ignoreIllegals: true }).value;
      remaining -= line.text.length;
      if (!remaining) return;
    }
  }
}

function markChangedParts(lines) {
  let removed = [];
  let added = [];

  function changedParts(before, after) {
    const beforeCharacters = Array.from(before);
    const afterCharacters = Array.from(after);
    let prefix = 0;
    while (prefix < beforeCharacters.length && prefix < afterCharacters.length &&
      beforeCharacters[prefix] === afterCharacters[prefix]) prefix += 1;
    let suffix = 0;
    while (suffix < beforeCharacters.length - prefix && suffix < afterCharacters.length - prefix &&
      beforeCharacters[beforeCharacters.length - suffix - 1] === afterCharacters[afterCharacters.length - suffix - 1]) suffix += 1;

    function parts(characters) {
      return [
        [characters.slice(0, prefix).join(''), false],
        [characters.slice(prefix, characters.length - suffix).join(''), true],
        [characters.slice(characters.length - suffix).join(''), false],
      ].filter(([text]) => text.length);
    }

    return [parts(beforeCharacters), parts(afterCharacters)];
  }

  function annotate() {
    for (let index = 0; index < Math.min(removed.length, added.length); index += 1) {
      const before = removed[index];
      const after = added[index];
      [before.parts, after.parts] = changedParts(before.text, after.text);
    }
    removed = [];
    added = [];
  }

  for (const line of lines) {
    if (line.kind === 'removed') removed.push(line);
    else if (line.kind === 'added') added.push(line);
    else annotate();
  }
  annotate();
}

function parseDiff(stdout, fingerprintOnly = false, filePath) {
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
  for (const { lines } of hunks) markChangedParts(lines);
  highlightHunks(hunks, filePath);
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
