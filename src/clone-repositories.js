const { cloneRepository, discoverGithubCredentials } = require('./worktree');

function parseCloneSource(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  let source = value.trim();
  if (/^[\w.-]+\/[\w.-]+$/.test(source)) source = 'https://github.com/' + source;
  if (!source || /[\s\\\x00-\x1f]/.test(source)) return null;
  let path;
  if (/^[\w.-]+@[\w.-]+:(?!-).+/.test(source)) {
    path = source.slice(source.indexOf(':') + 1);
  } else {
    try {
      const url = new URL(source);
      if (!['https:', 'ssh:'].includes(url.protocol) || url.password ||
          (url.protocol === 'https:' && url.username) || url.search || url.hash) return null;
      path = url.pathname;
    } catch { return null; }
  }
  const name = path.replace(/\/+$/, '').split('/').at(-1).replace(/\.git$/i, '');
  if (!name || /^[.]|[.]$|[^\p{L}\p{N}_.-]/u.test(name) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) return null;
  return { source, name };
}

function createCloneService() {
  let catalog = new Map();
  let pending;
  async function githubRequest(path, token) {
    const response = await fetch('https://api.github.com' + path, {
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), Accept: 'application/vnd.github+json', 'User-Agent': 'VisorGit' },
      redirect: 'error', signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error('GitHub rechazó la consulta');
    return response;
  }
  async function refresh() {
    const next = new Map();
    const accounts = new Map();
    for (const credential of await discoverGithubCredentials()) {
      const key = credential.login.toLowerCase();
      if (!accounts.has(key)) accounts.set(key, []);
      accounts.get(key).push(credential);
    }
    const failed = [];
    for (const [login, credentials] of accounts) {
      let complete = false;
      for (const credential of credentials) {
        try {
          const token = await credential.read();
          if (!token || /[\r\n\0]/.test(token)) continue;
          const user = await (await githubRequest('/user', token)).json();
          if (user.login?.toLowerCase() !== login) continue;
          for (let page = 1; ; page += 1) {
            const response = await githubRequest('/user/repos?per_page=100&affiliation=owner,collaborator,organization_member&page=' + page, token);
            for (const repo of await response.json()) {
              if (!/^[\w.-]+\/[\w.-]+$/.test(repo.full_name)) continue;
              const key = repo.full_name.toLowerCase();
              if (!next.has(key)) next.set(key, { name: repo.full_name, private: repo.private === true, accounts: new Map() });
              next.get(key).accounts.set(login, credential);
            }
            if (!response.headers.get('link')?.includes('rel="next"')) break;
          }
          complete = true;
          break;
        } catch { /* Try another credential for this account. */ }
      }
      if (!complete) failed.push(login);
    }
    catalog = next;
    return {
      repositories: [...catalog.values()].map(({ name, private: restricted }) => ({ name, private: restricted })),
      failed,
    };
  }

  return {
    async visibility(name, readCredential) {
      const known = catalog.get(name.toLowerCase());
      if (known) return known.private;
      const resource = '/repos/' + name.split('/').map(encodeURIComponent).join('/');
      const publicResponse = await githubRequest(resource).catch(() => null);
      const token = publicResponse ? undefined : await readCredential();
      const response = publicResponse ?? (token && await githubRequest(resource, token));
      if (!response) return null;
      const { private: restricted } = await response.json();
      return typeof restricted === 'boolean' ? restricted : null;
    },
    list() {
      pending ??= refresh().finally(() => { pending = undefined; });
      return pending;
    },
    async clone(request) {
      if (typeof request?.folder !== 'string' || !request.folder.trim() || request.folder.includes('\0')) {
        return { error: 'Selecciona una carpeta válida.' };
      }
      const fromGithub = request.mode === 'github';
      const item = fromGithub && typeof request.source === 'string' && catalog.get(request.source.toLowerCase());
      const parsed = parseCloneSource(fromGithub ? item?.name : request.source);
      if (!parsed) return { error: 'Indica una URL HTTPS, SSH o un repositorio usuario/repositorio válido.' };
      let token;
      if (fromGithub) {
        for (const credential of item.accounts.values()) {
          const candidate = await Promise.resolve().then(() => credential.read()).catch(() => null);
          if (candidate && !/[\r\n\0]/.test(candidate)) {
            token = candidate;
            break;
          }
        }
        if (!token) return { error: 'No hay una cuenta disponible. Actualiza la lista.' };
      }
      return cloneRepository(request.folder.trim(), parsed.source, parsed.name, token);
    },
  };
}

module.exports = { createCloneService, parseCloneSource };
