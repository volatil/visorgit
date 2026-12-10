function handleKeyboardShortcut(event, {
  dialogOpen,
  commitEnabled,
  pushEnabled,
  onCommit,
  onPush,
}) {
  if (!event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return false;

  const action = event.key === 'Enter'
    ? 'commit'
    : typeof event.key === 'string' && event.key.toLowerCase() === 'p'
      ? 'push'
      : undefined;
  if (!action) return false;

  event.preventDefault();
  if (event.repeat || dialogOpen) return true;
  if (action === 'commit' && commitEnabled) onCommit();
  if (action === 'push' && pushEnabled) onPush();
  return true;
}

const KeyboardShortcuts = { handleKeyboardShortcut };
if (typeof module !== 'undefined' && module.exports) module.exports = KeyboardShortcuts;
if (typeof globalThis !== 'undefined') globalThis.VisorGitKeyboardShortcuts = KeyboardShortcuts;
