// 每个部署路径单独缓存，避免 GitHub Pages 上的其他应用互相清理。
const CACHE_PREFIX = 'sfs-pack-maker:' + self.registration.scope + ':';
const VERSION = CACHE_PREFIX + '15';
const SHELL = new URL('./', self.registration.scope).href;
// vendor.zip 会随代码更新，不能当永久不可变缓存。
const IMMUTABLE = [/\/pyodide\//, /\/icons\//];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll([SHELL, './manifest.webmanifest']))
    .catch(() => {}) // 预缓存失败不阻塞安装
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== VERSION)
        .map((key) => caches.delete(key))))
      .catch(() => {}) // 缓存不可用时仍然允许正常联网使用
      .then(() => self.clients.claim()),
  );
});

async function cached(request) {
  try {
    return await (await caches.open(VERSION)).match(request);
  } catch {
    return undefined;
  }
}

async function remember(request, response) {
  if (!response.ok) return;
  try {
    await (await caches.open(VERSION)).put(request, response.clone());
  } catch {
    // 存储空间不足/隐私模式不能让成功的网络请求变成失败。
  }
}

async function networkFirst(request, navigation = false) {
  try {
    const response = await fetch(request);
    if (response.status >= 500) {
      const hit = await cached(request);
      if (hit) return hit;
    }
    await remember(request, response);
    return response;
  } catch (error) {
    const hit = await cached(request) || (navigation && await cached(SHELL));
    if (hit) return hit;
    throw error;
  }
}

// 不变的大文件：缓存优先，包括 Pyodide 自身的 JS 运行时。
async function cacheFirst(request) {
  return await cached(request) || networkFirst(request);
}

function staleWhileRevalidate(request, event) {
  const hit = cached(request);
  const network = fetch(request).then(async (response) => {
    await remember(request, response);
    return response;
  });
  // 即便已经返回缓存，也必须让 worker 活到后台刷新结束。
  event.waitUntil(network.catch(() => {}));
  return hit.then(async (response) => {
    if (response) return response;
    return network;
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, true));
  } else if (IMMUTABLE.some((pattern) => pattern.test(url.pathname))) {
    event.respondWith(cacheFirst(request));
  } else if (/vendor\.zip$/.test(url.pathname) || /\.(js|css)$/.test(url.pathname)) {
    // 导出器、脚本和样式走网络优先，及时应用发布的修复。
    event.respondWith(networkFirst(request));
  } else {
    event.respondWith(staleWhileRevalidate(request, event));
  }
});
