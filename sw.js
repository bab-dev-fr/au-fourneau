// Fonctionnement hors ligne (réseau d'abord, cache en secours)
// + réception des tickets partagés depuis d'autres applis (Android).
const CACHE = 'menus-v19';   // même numéro que VERSION dans app.js
const PARTAGE = 'partage';
const FICHIERS = ['./', 'index.html', 'style.css', 'recettes.js', 'app.js', 'scan.js', 'ia.js', 'sync.js', 'config.js', 'manifest.webmanifest', 'icon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== PARTAGE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function recevoirPartage(requete) {
  const form = await requete.formData();
  const fichiers = form.getAll('fichiers').filter(f => f && f.size);
  const cache = await caches.open(PARTAGE);
  for (const cle of await cache.keys()) await cache.delete(cle);
  await Promise.all(fichiers.map((f, i) => cache.put(`./partage-fichier-${i}`,
    new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Nom': encodeURIComponent(f.name || `ticket-${i}`) } }))));
  return Response.redirect('./?partage=' + fichiers.length, 303);
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/partage')) {
    e.respondWith(recevoirPartage(e.request));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    // no-cache : on redemande toujours au serveur si le fichier a changé (l'hébergeur autorise sinon 10 min d'ancienne version).
    fetch(e.request, { cache: 'no-cache' })
      .then(r => { const copie = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copie)); return r; })
      .catch(() => caches.match(e.request))
  );
});
