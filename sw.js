// 离线缓存：第二次打开几乎不用再下载 14MB 运行时
const VERSION = 'sfs-web-1';
const SHELL = './';
const IMMUTABLE = [/\/pyodide\//, /\/icons\//, /vendor\.zip$/];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll([SHELL, './manifest.webmanifest']))
    .catch(() => {}) // 预缓存失败不阻塞安装
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// 不变的大文件：缓存优先
async function cacheFirst(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

// 页面和脚本：先给缓存（秒开），后台再更新
async function staleWhileRevalidate(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request);
  const network = fetch(request).then((response) => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  }).catch(() => hit);
  return hit || network;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // 导航走网络优先，保证能拿到新版本
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        if (fresh.ok) (await caches.open(VERSION)).put(request, fresh.clone());
        return fresh;
      } catch {
        return (await caches.match(request)) || (await caches.match(SHELL));
      }
    })());
    return;
  }

  if (IMMUTABLE.some((pattern) => pattern.test(url.pathname))) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});
