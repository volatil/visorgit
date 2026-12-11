function distinctRepositoryLabels(candidates) {
  const labels = candidates.map(([first]) => first);
  const depths = candidates.map(() => 0);
  while (true) {
    const counts = new Map();
    for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);

    let expanded = false;
    for (const [index, label] of labels.entries()) {
      const next = candidates[index][depths[index] + 1];
      if (counts.get(label) > 1 && next) {
        depths[index] += 1;
        labels[index] = next;
        expanded = true;
      }
    }
    if (expanded) continue;

    // Names can contain the same separators as the generated labels.
    const used = new Set(labels);
    const shown = new Set();
    return labels.map((label) => {
      if (!shown.has(label)) {
        shown.add(label);
        return label;
      }
      let number = 2;
      while (used.has(`${label} (${number})`)) number += 1;
      const unique = `${label} (${number})`;
      used.add(unique);
      return unique;
    });
  }
}

function repositoryLabelCandidates({ path, name }, groupName, grouped) {
  const parents = path.split('/').filter(Boolean).slice(0, -1);
  if (!parents.length) parents.push('/');
  const label = name || groupName;
  const useParent = grouped && !name;
  const candidates = useParent ? [] : [label];
  for (let depth = 1; depth <= parents.length; depth += 1) {
    const context = parents.slice(-depth).join('/');
    candidates.push(useParent ? context : `${label} · ${context}`);
  }
  if (name && name !== groupName) candidates.push(`${label} · ${groupName}`);
  return candidates;
}

function describeSavedRepositories(repositories) {
  const groupedByName = new Map();
  for (const worktree of repositories) {
    const name = worktree.path.split('/').filter(Boolean).at(-1) || worktree.path;
    if (!groupedByName.has(name)) groupedByName.set(name, []);
    groupedByName.get(name).push(worktree);
  }

  const groups = [...groupedByName].map(([name, worktrees]) => ({ name, worktrees, grouped: worktrees.length > 1 }));
  const singletons = groups.filter(({ grouped }) => !grouped);
  const standaloneLabels = distinctRepositoryLabels(singletons.map(({ name, worktrees }) =>
    repositoryLabelCandidates(worktrees[0], name, false)));
  const standaloneByName = new Map(singletons.map(({ name }, index) => [name, standaloneLabels[index]]));

  return groups.map(({ name, worktrees, grouped }) => {
    const labels = grouped ? distinctRepositoryLabels(worktrees.map((worktree) =>
      repositoryLabelCandidates(worktree, name, true))) : [standaloneByName.get(name)];
    return {
      name,
      grouped,
      members: worktrees.map((worktree, index) => ({
        ...worktree,
        label: labels[index],
        selectedLabel: grouped ? `${name} · ${labels[index]}` : labels[index],
      })),
    };
  });
}

if (typeof module !== 'undefined' && module.exports) module.exports = { describeSavedRepositories };
if (typeof window !== 'undefined') window.VisorGitSavedRepoLabels = { describeSavedRepositories };
