/* Service worker: tiene l'app e le anteprime nel telefono, così si apre anche senza rete. */
const V = 'rr-app-3';
const IMG = 'rr-img';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  // cache: 'reload' = scarica dal server, non dalla memoria temporanea del browser (che può tenere file vecchi 10 minuti)
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== IMG).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (/script\.google(usercontent)?\.com$/.test(url.hostname)) return; // dati: sempre dalla rete
  if (url.origin === location.origin) {
    // app: risponde subito con la copia salvata e intanto la aggiorna
    e.respondWith(caches.open(V).then(async c => {
      const key = req.mode === 'navigate' ? 'index.html' : req;
      const hit = await c.match(key, { ignoreSearch: true });
      const net = fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (req.destination === 'image') {
    e.respondWith(caches.open(IMG).then(async c => {
      const hit = await c.match(req.url);
      if (hit) return hit;
      const r = await fetch(req);
      c.put(req.url, r.clone());
      return r;
    }));
  }
});

// l'app chiede di scaricare in anticipo le anteprime delle riprese da fare
self.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'prefetch') return;
  e.waitUntil(caches.open(IMG).then(c => Promise.all(e.data.urls.map(async u => {
    if (await c.match(u)) return;
    try { const r = await fetch(new Request(u, { mode: 'no-cors', referrerPolicy: 'no-referrer' })); await c.put(u, r); } catch (err) {}
  }))));
});
