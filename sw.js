/* Yalnız uygulama kabuğu önbelleğe alınır; API (script.google.com) yanıtları hiçbir zaman önbelleğe alınmaz.
   V16.5: yalnız 'abd-' ile başlayan kendi önbellekleri silinir ve istekler bu uygulamanın klasörüyle sınırlıdır. */
const V = 'abd-17.10.0';
const SCOPE = new URL('./', self.registration.scope).pathname;
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.indexOf('abd-') === 0 && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.indexOf(SCOPE) !== 0) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
