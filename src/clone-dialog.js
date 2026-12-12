{
  const get = (name) => document.getElementById('clone-' + name);
  const dialog = get('dialog');
  const tabs = [get('github-tab'), get('url-tab')];
  const folder = get('folder');
  const url = get('url');
  const search = get('search');
  const list = get('repositories');
  const status = get('status');
  const catalogStatus = get('catalog-status');
  const addTrigger = get('add-trigger');
  const addMenu = get('add-menu');
  let mode = 'github';
  let repositories = [];
  let selected;
  let loading = false;
  let busy = false;

  function update() {
    const source = mode === 'github' ? selected?.name : url.value.trim();
    const name = source?.replace(/\/+$/, '').split(/[/:]/).at(-1).replace(/\.git$/i, '');
    const parent = folder.value.trim();
    const separator = parent.includes('\\') ? '\\' : '/';
    get('preview').textContent = parent && name
      ? 'Destino: ' + parent.replace(/[\\/]+$/, '') + separator + name : '';
    get('submit').disabled = busy || !source || !parent;
  }

  function closeAddMenu(returnFocus = false) {
    addMenu.hidden = true;
    addTrigger.setAttribute('aria-expanded', 'false');
    if (returnFocus) addTrigger.focus();
  }

  function renderRepositories() {
    list.replaceChildren();
    const query = search.value.trim().toLowerCase();
    let owner;
    for (const repo of repositories) {
      if (!repo.name.toLowerCase().includes(query)) continue;
      const group = repo.name.split('/')[0];
      if (owner !== group) {
        owner = group;
        const heading = document.createElement('h3');
        heading.textContent = owner;
        list.append(heading);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = repo.name;
      const icon = repositoryVisibilityIcon(repo.private);
      if (icon) button.prepend(icon);
      button.setAttribute('aria-pressed', String(selected === repo));
      if (repo.private) button.title = 'Repositorio privado';
      button.addEventListener('click', () => {
        list.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
        selected = repo;
        button.setAttribute('aria-pressed', 'true');
        update();
      });
      list.append(button);
    }
    if (!list.childElementCount && repositories.length) list.textContent = 'No se encontraron repositorios.';
  }

  async function refresh() {
    if (loading || busy) return;
    loading = true;
    get('refresh').disabled = true;
    catalogStatus.textContent = 'Consultando repositorios de GitHub…';
    const result = await window.visorgit.listCloneRepositories()
      .catch(() => ({ error: 'No se pudieron consultar las cuentas de GitHub.' }));
    loading = false;
    get('refresh').disabled = false;
    repositories = (result.repositories ?? []).sort((a, b) => a.name.localeCompare(b.name));
    selected = undefined;
    renderRepositories();
    catalogStatus.textContent = result.error || (result.failed?.length
      ? 'No se pudieron consultar estas cuentas: ' + result.failed.join(', ')
      : repositories.length ? '' : 'No hay repositorios disponibles. Vincula tu cuenta con gh auth login o git credential-manager github login y pulsa Actualizar.');
    update();
  }

  function selectTab(index) {
    if (busy) return;
    mode = index === 0 ? 'github' : 'url';
    get('github').hidden = index !== 0;
    get('url-panel').hidden = index !== 1;
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
    status.textContent = '';
    update();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(index));
    tab.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || busy) return;
      event.preventDefault();
      selectTab(1 - index);
      tabs[1 - index].focus();
    });
  });
  get('open').addEventListener('click', () => {
    closeAddMenu();
    closeSavedRepoPicker(true);
    status.textContent = '';
    dialog.showModal();
    (mode === 'github' ? search : url).focus();
    if (!repositories.length && mode === 'github') void refresh();
  });
  addTrigger.addEventListener('click', () => {
    const open = addMenu.hidden;
    addMenu.hidden = !open;
    addTrigger.setAttribute('aria-expanded', String(open));
  });
  addTrigger.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' || !addMenu.hidden) return;
    event.preventDefault();
    addMenu.hidden = false;
    addTrigger.setAttribute('aria-expanded', 'true');
    addMenu.querySelector('button').focus();
  });
  addMenu.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closeAddMenu(true);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('.clone-add-control')) closeAddMenu();
  });
  get('add-existing').addEventListener('click', () => {
    closeAddMenu();
  });
  tabs[0].addEventListener('click', () => {
    if (!repositories.length && !catalogStatus.textContent) void refresh();
  });
  get('refresh').addEventListener('click', refresh);
  search.addEventListener('input', renderRepositories);
  for (const field of [folder, url]) field.addEventListener('input', update);
  get('choose').addEventListener('click', async () => {
    const result = await window.visorgit.chooseWorktreeFolder(true)
      .catch(() => ({ error: 'No se pudo abrir el selector de carpetas.' }));
    if (result.error) status.textContent = result.error;
    if (result.path) folder.value = result.path;
    update();
  });
  get('cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => { if (busy) event.preventDefault(); });
  get('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (get('submit').disabled) return;
    const request = { mode, source: mode === 'github' ? selected.name : url.value, folder: folder.value };
    busy = true;
    status.textContent = 'Clonando repositorio…';
    const controls = [...get('form').querySelectorAll('button, input, select')].filter(control => !control.disabled);
    controls.forEach(control => { control.disabled = true; });
    const result = await window.visorgit.cloneRepository(request)
      .catch(() => ({ error: 'No se pudo completar la clonación.' }));
    controls.forEach(control => { control.disabled = false; });
    busy = false;
    update();
    if (result.error) {
      status.textContent = result.error;
      return;
    }
    dialog.close();
    savedRepositories.value = '';
    syncSavedRepoPicker();
    await openSelectedWorktree(result.path);
  });
}
