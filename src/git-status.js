const trackedRecords = {
  '1': /^1 (\S{2})(?: \S+){6} ([\s\S]+)$/,
  '2': /^2 (\S{2})(?: \S+){7} ([\s\S]+)$/,
  u: /^u (\S{2})(?: \S+){8} ([\s\S]+)$/,
};

function decode(value) {
  return Buffer.from(value, 'latin1').toString('utf8');
}

function parseStatus(stdout) {
  // Keep path bytes intact while grouping entries. Decode them for the UI afterward.
  const records = stdout.toString('latin1').split('\0');
  if (records.pop() !== '') throw new Error('Estado de Git incompleto.');

  let branch;
  let head;
  const files = new Map();

  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];

    if (record.startsWith('# ')) {
      if (record.startsWith('# branch.head ')) branch = decode(record.slice(14));
      if (record.startsWith('# branch.oid ')) head = record.slice(13);
      continue;
    }

    const type = record[0];
    const untracked = record.startsWith('? ');
    const match = trackedRecords[type]?.exec(record);
    const path = untracked ? record.slice(2) : match?.[2];
    if (!path) throw new Error('Git devolvió una entrada de estado inválida.');

    let originalPath;
    if (type === '2') {
      index += 1;
      originalPath = records[index];
      if (!originalPath) throw new Error('Git omitió la ruta de origen de un renombre.');
    }

    const file = files.get(path) ?? {
      id: Buffer.from(path, 'latin1').toString('base64'),
      path: decode(path),
      indexStatus: null,
      worktreeStatus: null,
      untracked: false,
      conflict: false,
    };

    if (untracked) {
      file.untracked = true;
    } else {
      const [, , submodule, ...modes] = record.split(' ', 6);
      const [indexStatus, worktreeStatus] = match[1];
      if (indexStatus !== '.') file.indexStatus = indexStatus;
      if (worktreeStatus !== '.') file.worktreeStatus = worktreeStatus;
      file.conflict ||= type === 'u';
      if (submodule.startsWith('S') || modes.includes('160000')) file.submodule = true;
    }

    if (originalPath) file.originalPath = decode(originalPath);
    if (Buffer.from(file.path).toString('latin1') !== path ||
        (originalPath && Buffer.from(file.originalPath).toString('latin1') !== originalPath)) {
      file.unsupportedPath = true;
    }
    files.set(path, file);
  }

  if (!branch || !head) throw new Error('Git omitió la información de la rama.');
  return {
    branch: branch === '(detached)' ? null : branch,
    head: head === '(initial)' ? null : head,
    files: [...files.values()],
  };
}

module.exports = { parseStatus };
