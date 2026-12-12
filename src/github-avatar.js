const { readFile } = require('node:fs/promises');
const { writeJsonAtomically } = require('./saved-worktrees');

const maxAvatarBytes = 256 * 1024;
const maxCommitBytes = 2 * 1024 * 1024;
const maxCachedAvatars = 96;
const avatarMaxAge = 7 * 24 * 60 * 60_000;
const commitUrlPattern = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/commit\/([a-f0-9]{40}|[a-f0-9]{64})$/;
const avatarTypes = new Map([
  ['image/png', (bytes) => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))],
  ['image/jpeg', (bytes) => bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255],
  ['image/webp', (bytes) => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'],
  ['image/gif', (bytes) => /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))],
]);

async function readLimited(response, limit) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

function createAvatarLoader(fetch, cachePath) {
  const cache = new Map();
  const pending = new Map();
  const queue = [];
  let active = 0;
  let writing;
  let dirty = false;
  const ready = cachePath ? readFile(cachePath, 'utf8').then(JSON.parse).then((entries) => {
    if (!Array.isArray(entries)) return;
    for (const entry of entries.slice(-maxCachedAvatars)) {
      if (!entry || !commitUrlPattern.test(entry.url) || !Number.isFinite(entry.expires) ||
          typeof entry.bytes !== 'string' || entry.bytes.length > Math.ceil(maxAvatarBytes / 3) * 4) continue;
      const bytes = Buffer.from(entry.bytes, 'base64');
      if (bytes.length > maxAvatarBytes || !avatarTypes.get(entry.type)?.(bytes)) continue;
      cache.set(entry.url, { avatar: { type: entry.type, bytes: Uint8Array.from(bytes) }, expires: entry.expires });
    }
  }).catch(() => {}) : undefined;

  function persistAvatars() {
    if (!cachePath) return;
    dirty = true;
    if (writing) return;
    writing = (async () => {
      while (dirty) {
        dirty = false;
        const entries = [...cache].flatMap(([url, { avatar, expires }]) => avatar ? [{
          url, type: avatar.type, bytes: Buffer.from(avatar.bytes).toString('base64'), expires,
        }] : []);
        await writeJsonAtomically(cachePath, entries).catch(() => {});
      }
    })().finally(() => { writing = undefined; });
  }

  async function fetchAvatar(commitUrl, readCredential) {
    const match = commitUrlPattern.exec(commitUrl);
    if (!match) return null;
    const [, owner, repo, sha] = match;
    const credential = await Promise.resolve().then(() => readCredential?.()).catch(() => undefined);
    const headers = { Accept: 'application/vnd.github+json' };
    if (typeof credential === 'string' && credential && !/[\0\r\n]/.test(credential)) {
      headers.Authorization = `Bearer ${credential}`;
    }
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/commits/${sha}?per_page=1`, {
      credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(4500), headers,
    });
    const json = await readLimited(response, maxCommitBytes);
    if (!json) return null;
    const avatar = JSON.parse(json.toString('utf8')).author?.avatar_url;
    if (!avatar) return null;
    const url = new URL(avatar);
    if (url.origin !== 'https://avatars.githubusercontent.com' || url.username || url.password) return null;
    url.searchParams.set('s', '64');
    const image = await fetch(url.href, {
      credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(4500),
    });
    const type = image.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    const matchesType = avatarTypes.get(type);
    if (!matchesType) {
      await image.body?.cancel().catch(() => {});
      return null;
    }
    const bytes = await readLimited(image, maxAvatarBytes);
    return bytes && matchesType(bytes) ? { type, bytes: Uint8Array.from(bytes) } : null;
  }

  function startNext() {
    while (active < 8 && queue.length) {
      const job = queue.shift();
      active += 1;
      fetchAvatar(job.commitUrl, job.readCredential).catch(() => null).then((avatar) => {
        const retained = avatar ?? job.previous;
        cache.set(job.commitUrl, { avatar: retained, expires: Date.now() + (avatar ? avatarMaxAge : 60_000) });
        if (cache.size > maxCachedAvatars) cache.delete(cache.keys().next().value);
        if (avatar) persistAvatars();
        job.resolve(retained);
      }).finally(() => {
        pending.delete(job.commitUrl);
        active -= 1;
        startNext();
      });
    }
  }

  return async (commitUrl, readCredential) => {
    if (!commitUrl) return null;
    await ready;
    const cached = cache.get(commitUrl);
    if (cached && cached.expires > Date.now()) {
      cache.delete(commitUrl);
      cache.set(commitUrl, cached);
      return cached.avatar;
    }
    cache.delete(commitUrl);
    if (pending.has(commitUrl)) return pending.get(commitUrl);
    if (pending.size >= 64) return null;

    let resolve;
    const request = new Promise((done) => { resolve = done; });
    pending.set(commitUrl, request);
    queue.push({ commitUrl, readCredential, resolve, previous: cached?.avatar ?? null });
    startNext();
    return request;
  };
}

module.exports = { createAvatarLoader };
