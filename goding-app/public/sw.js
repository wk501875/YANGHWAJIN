// Offline support for the app shell. Hashed build assets are cached on first use (they never change);
// the page itself is fetched fresh when online and served from cache when offline.
// API calls (Supabase) are never cached here; Bible text is cached by the app in localStorage.
const CACHE = 'goding-v3';
const TOV = 'tov-v2'; // 토브성경 자료: 앱(src/api/tov.ts)이 직접 저장해요. 지우지 않게만 둬요

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icon.svg'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // 예전 버전이 있었다면(= 앱이 업데이트된 거라면) 열려 있는 화면을 한 번 새로 불러와서 새 버전이 바로 보이게 해요.
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const updated = keys.some((k) => k.startsWith('goding-') && k !== CACHE);
    await Promise.all(keys.filter((k) => k !== CACHE && k !== TOV).map((k) => caches.delete(k)));
    await self.clients.claim();
    if (updated) {
      const list = await self.clients.matchAll({ type: 'window' });
      for (const c of list) { try { await c.navigate(c.url); } catch { /* 이동할 수 없는 창은 그대로 둬요 */ } }
    }
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); return res; })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  if (url.pathname.includes('/assets/')) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
  }
});

// Web Push: show the notification, open the app at its link when tapped.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || '고등부', {
    body: d.body || '', icon: './icon.svg', badge: './icon.svg', data: { link: d.link || '/' }, tag: d.link || undefined,
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL(`./#${e.notification.data?.link || '/'}`, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.navigate(target); return c.focus(); } }
    return self.clients.openWindow(target);
  }));
});
