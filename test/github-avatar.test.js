const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createAvatarLoader } = require('../src/github-avatar');

const commitUrl = `https://github.com/owner/private-repo/commit/${'a'.repeat(40)}`;
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function response(body, type) {
  return new Response(body, { status: 200, headers: { 'content-type': type } });
}

test('usa la credencial solo en la API de GitHub y reutiliza el avatar en caché', async () => {
  const requests = [];
  const loader = createAvatarLoader(async (url, options) => {
    requests.push({ url, options });
    return url.startsWith('https://api.github.com/')
      ? response(JSON.stringify({ author: { avatar_url: 'https://avatars.githubusercontent.com/u/42?v=4' } }), 'application/json')
      : response(png, 'image/png');
  });
  let credentialReads = 0;

  const avatar = await loader(commitUrl, async () => {
    credentialReads += 1;
    return 'token-privado';
  });
  const cached = await loader(commitUrl, async () => {
    credentialReads += 1;
    return 'otro-token';
  });

  assert.equal(avatar.type, 'image/png');
  assert.deepEqual(Buffer.from(avatar.bytes), png);
  assert.equal(cached, avatar);
  assert.equal(credentialReads, 1);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].options.headers.Authorization, 'Bearer token-privado');
  assert.equal(requests[0].options.credentials, 'omit');
  assert.equal(requests[1].options.headers?.Authorization, undefined);
  assert.equal(requests[1].options.credentials, 'omit');
});

test('consulta repositorios públicos sin credencial y conserva el respaldo si GitHub no reconoce al autor', async () => {
  const requests = [];
  const loader = createAvatarLoader(async (url, options) => {
    requests.push({ url, options });
    return response(JSON.stringify({ author: null }), 'application/json');
  });

  assert.equal(await loader(commitUrl, async () => undefined), null);
  assert.equal(requests.length, 1);
  assert.equal('Authorization' in requests[0].options.headers, false);
});

test('limita la concurrencia y procesa en cola los avatares visibles', async () => {
  let active = 0;
  let maximumActive = 0;
  const loader = createAvatarLoader(async (url) => {
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
    return url.startsWith('https://api.github.com/')
      ? response(JSON.stringify({ author: { avatar_url: 'https://avatars.githubusercontent.com/u/42' } }), 'application/json')
      : response(png, 'image/png');
  });
  const results = await Promise.all(Array.from({ length: 12 }, (_, index) =>
    loader(`https://github.com/owner/repo/commit/${index.toString(16).padStart(40, '0')}`)));

  assert.ok(results.every(Boolean));
  assert.ok(maximumActive <= 8);
});
