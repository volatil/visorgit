function getFileSelectionRange(items, anchor, target) {
  const worktreeItems = items.filter(({ worktreePath }) => worktreePath === target.worktreePath);
  const targetIndex = worktreeItems.findIndex(({ fileId }) => fileId === target.fileId);
  if (targetIndex < 0) return { files: [], anchor: target };

  const anchorIndex = anchor?.worktreePath === target.worktreePath
    ? worktreeItems.findIndex(({ fileId }) => fileId === anchor.fileId)
    : -1;
  if (anchorIndex < 0) return { files: [worktreeItems[targetIndex]], anchor: target };

  const start = Math.min(anchorIndex, targetIndex);
  const end = Math.max(anchorIndex, targetIndex);
  return { files: worktreeItems.slice(start, end + 1), anchor };
}

function toggleCommitCheckboxes(checkboxes) {
  const eligible = checkboxes.filter(({ disabled }) => !disabled);
  if (!eligible.length) return null;

  const checked = eligible.some(({ checked: isChecked }) => !isChecked);
  for (const checkbox of eligible) checkbox.checked = checked;
  return checked;
}

const FileSelection = { getFileSelectionRange, toggleCommitCheckboxes };
if (typeof module !== 'undefined' && module.exports) module.exports = FileSelection;
if (typeof globalThis !== 'undefined') globalThis.VisorGitFileSelection = FileSelection;
