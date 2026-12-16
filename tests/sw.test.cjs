const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const scope = 'https://example.test/SFS-Pack-Maker/';
const prefix = `sfs-pack-maker:${scope}:`;
const current = `${prefix}15`;

function worker({ fetch: fetchImpl, blocked = false, full = false } = {}) {
  const listeners = {};
  const stores = new Map();
  let claims = 0;
  const keyOf = request => typeof request === 'string' ? new URL(request, scope).href : request.url;
  const caches = {
    async keys() { return [...stores.keys()]; },
    async delete(key) { return stores.delete(key); },
    async open(name) {
      if (blocked) throw new Error('Cache storage unavailable');
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async match(request) { return store.get(keyOf(request))?.clone(); },
        async put(request, response) {
          if (full) throw new Error('QuotaExceededError');
          store.set(keyOf(request), response);
        },
        async addAll() {},
      };
    },
  };
  vm.runInNewContext(readFileSync(join(__dirname, '../sw.js'), 'utf8'), {
    URL, caches,
    fetch: fetchImpl || (() => { throw new Error('Unexpected network request'); }),
    self: {
      registration: { scope },
      location: new URL(scope + 'sw.js'),
      clients: { async claim() { claims += 1; } },
      skipWaiting() {},
      addEventListener(name, listener) { listeners[name] = listener; },
    },
  });
  return {
    stores, get claims() { return claims; },
    async seed(name, path, body) {
      if (!stores.has(name)) stores.set(name, new Map());
      stores.get(name).set(new URL(path, scope).href, new Response(body));
    },
    async activate() {
      let done;
      listeners.activate({ waitUntil(promise) { done = promise; } });
      await done;
    },
    request(path, mode = 'cors') {
      let response;
      const background = [];
      listeners.fetch({
        request: { url: new URL(path, scope).href, method: 'GET', mode },
        respondWith(promise) { response = promise; },
        waitUntil(promise) { background.push(promise); },
      });
      return { response, background };
    },
  };
}

test('activation only removes obsolete caches belonging to this deployment', async () => {
  const sw = worker();
  for (const name of [current, `${prefix}14`, 'another-app-v1',
    'sfs-pack-maker:https://example.test/another-path/:14', 'sfs-web-14']) {
    await sw.seed(name, './', name);
  }
  await sw.activate();
  assert.equal(sw.stores.has(`${prefix}14`), false);
  assert.equal(sw.stores.size, 4);
  assert.equal(sw.claims, 1);
});

test('blocked cache storage does not break successful network requests', async () => {
  const sw = worker({ blocked: true, fetch: async () => new Response('online') });
  for (const path of ['./app.js', './pyodide/pyodide.asm.wasm', './catalog.json']) {
    const event = sw.request(path);
    assert.equal(await (await event.response).text(), 'online');
    await Promise.all(event.background);
  }
});

test('quota failures do not discard successful responses or reject background work', async () => {
  const sw = worker({ full: true, fetch: async () => new Response('online') });
  for (const path of ['./app.js', './catalog.json']) {
    const event = sw.request(path);
    assert.equal(await (await event.response).text(), 'online');
    await Promise.all(event.background);
  }
});

test('Pyodide JavaScript uses its cached copy without contacting the network', async () => {
  const sw = worker();
  await sw.seed(current, './pyodide/pyodide.asm.js', 'runtime');
  const event = sw.request('./pyodide/pyodide.asm.js');
  assert.equal(await (await event.response).text(), 'runtime');
});

test('offline navigation only falls back to the current deployment shell', async () => {
  const sw = worker({ fetch: async () => { throw new Error('offline'); } });
  await sw.seed('another-app', './?launch=1', 'foreign shell');
  await sw.seed(current, './', 'our shell');
  const event = sw.request('./?launch=1', 'navigate');
  assert.equal(await (await event.response).text(), 'our shell');
});

test('temporary HTTP server failure uses the cached exporter', async () => {
  const sw = worker({ fetch: async () => new Response('unavailable', { status: 503 }) });
  await sw.seed(current, './vendor.zip', 'exporter');
  assert.equal(await (await sw.request('./vendor.zip').response).text(), 'exporter');
});

test('cache hit extends worker lifetime until background refresh is written', async () => {
  let resolveFetch;
  const sw = worker({ fetch: () => new Promise(resolve => { resolveFetch = resolve; }) });
  await sw.seed(current, './catalog.json', 'old');
  const event = sw.request('./catalog.json');
  assert.equal(event.background.length, 1);
  assert.equal(await (await event.response).text(), 'old');
  resolveFetch(new Response('new'));
  await Promise.all(event.background);
  assert.equal(await sw.stores.get(current).get(scope + 'catalog.json').clone().text(), 'new');
});

test('uncached offline requests reject while background failures are handled', async () => {
  const sw = worker({ fetch: async () => { throw new Error('offline'); } });
  const event = sw.request('./catalog.json');
  await assert.rejects(event.response, /offline/);
  await Promise.all(event.background);
});
