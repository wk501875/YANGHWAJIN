// Offline support for the app shell. Hashed build assets are cached on first use (they never change);
// the page itself is fetched fresh when online and served from cache when offline.
// API calls (Supabase) are never cached here; Bible text is cached by the app in localStorage.
const CACHE = 'goding-v2';
const TOV = 'tov-v1'; // 토브성경 자료 (public/tov/): 받은 것만 저장, 온라인이면 새로 받아 바꿔 둬요

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icon.svg'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== TOV).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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

  if (url.pathname.includes('/tov/')) {
    e.respondWith(caches.open(TOV).then((c) => c.match(req).then((hit) => {
      const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; });
      return hit ? (net.catch(() => hit), hit) : net;
    })));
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
