// Glairen — çevrimdışı önbellek. Dosya adı eklerseniz FILES listesine de ekleyin.
// Dosyaları değiştirdiğinizde CACHE adındaki sürüm numarasını artırın.
const CACHE = "glairen-v1130";
const FILES = [
  './',
  'index.html',
  'glairen-style.css',
  'glairen-app.js',
  'glairen-db.js',
  'glairen-manifest.json',
  'glairen-icon-192.png',
  'glairen-icon-512.png',
  'AvantGardeB.otf'
];

self.addEventListener('install', e => {
  // Tek bir dosya eksik olsa bile kurulum tamamen çökmesin diye tek tek eklenir.
  e.waitUntil(
    caches.open(CACHE).then(c =>
      Promise.all(FILES.map(f => c.add(f).catch(() => console.warn('Önbelleğe alınamadı:', f))))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(k => Promise.all(k.filter(x => x !== CACHE && x !== 'glairen-share').map(x => caches.delete(x))))
      .then(() => self.clients.claim())
  );
});

// Önce ağ, olmazsa önbellek: güncellemeler hemen görünür.
// Başqa tətbiqdən "Paylaş" (POST) — mətn URL-ə, fayl müvəqqəti önbelleğə qoyulur, sonra əsas səhifə açılır.
self.addEventListener('fetch', e => {
  const r0 = e.request;
  if (r0.method === 'POST' && new URL(r0.url).origin === location.origin && new URL(r0.url).searchParams.has('share')) {
    e.respondWith((async () => {
      const fd = await r0.formData();
      const c = await caches.open('glairen-share');
      for (const k of await c.keys()) await c.delete(k);
      const f = fd.get('media');
      const hasFile = f && typeof f !== 'string' && f.size > 0;
      if (hasFile) await c.put('shared-file', new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name || 'shared') } }));
      const text = ['title', 'text', 'url'].map(k => fd.get(k)).filter(v => typeof v === 'string' && v).join('\n').slice(0, 4000);
      return Response.redirect(new URL('./', self.registration.scope).href + '?shared=' + encodeURIComponent(text) + (hasFile ? '&sf=1' : ''), 303);
    })());
  }
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then(r => {
        if (r && r.ok && r.type === 'basic') {
          const copy = r.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return r;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true }).then(hit => hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined))
      )
  );
});
