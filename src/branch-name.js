(function exposeBranchNames(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VisorGitBranchNames = api;
})(globalThis, () => {
  const forbiddenCharacters = new Set(['~', '^', ':', '?', '*', '[', ']', '\\']);

  function normalizeBranchName(value, { preserveTrailingSlash = false } = {}) {
    if (typeof value !== 'string') return '';

    let name = '';
    let replacing = false;
    for (const character of value) {
      const codePoint = character.codePointAt(0);
      const forbidden = codePoint <= 0x20 || codePoint === 0x7f || forbiddenCharacters.has(character);
      if (forbidden) {
        if (!replacing) name += '-';
        replacing = true;
      } else {
        name += character;
        replacing = false;
      }
    }

    name = name
      .replace(/-+/g, '-')
      .replace(/\.\.+/g, '-')
      .replace(/@\{/g, '@-')
      .replace(/\/{2,}/g, '/')
      .replace(/^\/+/, '');
    const hasTrailingSlash = preserveTrailingSlash && name.endsWith('/');
    if (!preserveTrailingSlash) name = name.replace(/\/+$/g, '');

    const components = name.split('/').map((component) => component
      .replace(/\.lock$/g, '-lock')
      .replace(/^\.+/g, '-')
      .replace(/\.+$/g, '-')
      .replace(/-+/g, '-'));

    const firstComponent = components.findIndex((component) => component.replace(/^-+/, '').length > 0);
    if (firstComponent < 0) return '';
    components[firstComponent] = components[firstComponent].replace(/^-+/, '');
    const normalized = components.filter(Boolean).join('/');
    return hasTrailingSlash && normalized ? `${normalized}/` : normalized;
  }

  function normalizeBranchNameInput(value, selectionStart, selectionEnd, selectionDirection = 'none') {
    const original = typeof value === 'string' ? value : '';
    const start = Math.max(0, Math.min(original.length, Number.isInteger(selectionStart) ? selectionStart : original.length));
    const end = Math.max(start, Math.min(original.length, Number.isInteger(selectionEnd) ? selectionEnd : start));
    const options = { preserveTrailingSlash: true };
    const normalized = normalizeBranchName(original, options);
    const mappedStart = normalizeBranchName(original.slice(0, start), options).length;
    const mappedEnd = normalizeBranchName(original.slice(0, end), options).length;
    return {
      value: normalized,
      selectionStart: Math.min(normalized.length, mappedStart),
      selectionEnd: Math.min(normalized.length, mappedEnd),
      selectionDirection,
    };
  }

  return { normalizeBranchName, normalizeBranchNameInput };
});
