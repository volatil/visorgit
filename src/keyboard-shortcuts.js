const zoomActions = new Map([
  ['+', 'in'],
  ['=', 'in'],
  ['-', 'out'],
  ['0', 'reset'],
]);

function handleKeyboardShortcut(event, {
  dialogOpen,
  commitEnabled,
  pushEnabled,
  fetchEnabled,
  onCommit,
  onPush,
  onFetch,
  onOpenProjects,
  onOpenBranches,
  onOpenProject,
  onAdjustZoom,
}) {
  if (!event.ctrlKey || event.altKey || event.metaKey) return false;
  const zoomAction = zoomActions.get(event.key);
  if (zoomAction && !(zoomAction === 'reset' && event.shiftKey)) {
    event.preventDefault();
    if (!event.repeat) onAdjustZoom?.(zoomAction);
    return true;
  }

  if (event.shiftKey) {
    if (event.key?.toLowerCase() !== 'a') return false;
    event.preventDefault();
    if (!dialogOpen && !event.repeat) onOpenProject?.();
    return true;
  }

  if (event.key?.toLowerCase() === 't') {
    event.preventDefault();
    if (!event.repeat && !dialogOpen) onOpenProjects?.();
    return true;
  }

  const key = typeof event.key === 'string' ? event.key.toLowerCase() : undefined;
  if (key === 'r') {
    event.preventDefault();
    if (!event.repeat && !dialogOpen) onOpenBranches?.();
    return true;
  }
  const action = event.key === 'Enter'
    ? 'commit'
    : key === 'p'
      ? 'push'
      : key === 'f'
        ? 'fetch'
        : undefined;
  if (!action) return false;

  event.preventDefault();
  if (event.repeat || dialogOpen) return true;
  if (action === 'commit' && commitEnabled) onCommit();
  if (action === 'push' && pushEnabled) onPush();
  if (action === 'fetch' && fetchEnabled) onFetch();
  return true;
}

const KeyboardShortcuts = { handleKeyboardShortcut };
if (typeof module !== 'undefined' && module.exports) module.exports = KeyboardShortcuts;
if (typeof globalThis !== 'undefined') globalThis.VisorGitKeyboardShortcuts = KeyboardShortcuts;
