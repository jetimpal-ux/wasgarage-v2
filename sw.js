/* Service Worker - Aplikasi Bengkel (PWA)
   Strategi:
   - Halaman (navigasi): jaringan dulu (selalu versi terbaru saat online), cadangan dari cache saat offline.
   - /api/config: jaringan dulu, simpan salinan agar aplikasi bisa dibuka saat offline.
   - Berkas statis milik sendiri (ikon, manifest, three.js): cache dulu.
   - Permintaan ke domain lain (Supabase, dsb.): TIDAK disentuh, langsung ke jaringan. Data offline
     ditangani antrean IndexedDB milik aplikasi.
   Versi (BUILD) berubah otomatis setiap index.html berubah. */
const BUILD = 'c70e3201bf';
const SHELL_CACHE = 'bengkel-shell-' + BUILD;
const CONFIG_CACHE = 'bengkel-config';
const SHELL = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'vendor/three.min.js'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // satu per satu: bila ada berkas yang belum diunggah, instalasi tidak gagal total
    await Promise.allSettled(SHELL.map(u => cache.add(new Request(u, { cache: 'reload' }))));
  })());
});
self.addEventListener('message', event => { if (event.data === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('bengkel-shell-') && k !== SHELL_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function networkFirst(req, cacheName, timeoutMs) {
  const cache = await caches.open(cacheName);
  try {
    const ctl = new AbortController();
    const t = timeoutMs ? setTimeout(() => ctl.abort(), timeoutMs) : null;
    const res = await fetch(req, { signal: ctl.signal, cache: 'no-cache' });
    if (t) clearTimeout(t);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/api/config') { event.respondWith(networkFirst(req, CONFIG_CACHE, 4000)); return; }
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
        const res = await fetch(req, { signal: ctl.signal, cache: 'no-cache' });
        clearTimeout(t);
        if (res && res.ok) cache.put('index.html', res.clone());
        return res;
      } catch (e) {
        return (await cache.match('index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res && res.ok) (await caches.open(SHELL_CACHE)).put(req, res.clone());
    return res;
  })());
});
