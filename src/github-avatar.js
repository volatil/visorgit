const maxAvatarBytes = 256 * 1024;
const maxCommitBytes = 2 * 1024 * 1024;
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

function createAvatarLoader(fetch) {
  const cache = new Map();
  const pending = new Map();

  async function fetchAvatar(commitUrl) {
    const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/commit\/([a-f0-9]{40})$/.exec(commitUrl);
    if (!match) return null;
    const [, owner, repo, sha] = match;
    const options = { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(4500) };
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/commits/${sha}?per_page=1`, {
      ...options,
      headers: { Accept: 'application/vnd.github+json' },
    });
    const json = await readLimited(response, maxCommitBytes);
    if (!json) return null;
    const avatar = JSON.parse(json.toString('utf8')).author?.avatar_url;
    if (!avatar) return null;
    const url = new URL(avatar);
    if (url.origin !== 'https://avatars.githubusercontent.com' || url.username || url.password) return null;
    url.searchParams.set('s', '64');
    const image = await fetch(url.href, options);
    const type = image.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    const matchesType = avatarTypes.get(type);
    if (!matchesType) {
      await image.body?.cancel().catch(() => {});
      return null;
    }
    const bytes = await readLimited(image, maxAvatarBytes);
    return bytes && matchesType(bytes) ? { type, bytes: Uint8Array.from(bytes) } : null;
  }

  return async (commitUrl) => {
    if (!commitUrl) return null;
    const cached = cache.get(commitUrl);
    if (cached && cached.expires > Date.now()) {
      cache.delete(commitUrl);
      cache.set(commitUrl, cached);
      return cached.avatar;
    }
    cache.delete(commitUrl);
    if (pending.has(commitUrl)) return pending.get(commitUrl);
    if (pending.size >= 8) return null;

    const request = fetchAvatar(commitUrl).catch(() => null).then((avatar) => {
      pending.delete(commitUrl);
      cache.set(commitUrl, { avatar, expires: avatar ? Infinity : Date.now() + 60_000 });
      if (cache.size > 96) cache.delete(cache.keys().next().value);
      return avatar;
    });
    pending.set(commitUrl, request);
    return request;
  };
}

module.exports = { createAvatarLoader };
