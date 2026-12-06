/* Service worker do app Empréstimos (PWA).
 *
 * Guarda apenas a "casca" do aplicativo (HTML, JavaScript, ícones), do PRÓPRIO site.
 * NUNCA guarda respostas do Supabase nem de qualquer outro domínio: dados de
 * clientes, empréstimos e login vão sempre direto para o servidor.
 *
 * Para forçar todos a baixarem tudo de novo, aumente o número da versão abaixo.
 */
const VERSION = 'v2';
const SHELL_CACHE = `shell-${VERSION}`;
const STATIC_CACHE = `static-${VERSION}`;
const SHELL_FILES = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'];
const MAX_STATIC_ENTRIES = 80;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL_CACHE && k !== STATIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isApiRequest(url) {
  return (
    url.origin !== self.location.origin ||
    /supabase\.(co|in|net)$/.test(url.hostname) ||
    /^\/(rest|auth|functions|storage|realtime)\/v1\//.test(url.pathname)
  );
}

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Supabase / outros domínios: o navegador busca normalmente, sem cache.
  if (isApiRequest(url)) return;

  // Páginas (navegação): sempre tenta a internet primeiro; sem internet, abre a casca guardada.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put('/', copy));
          }
          return res;
        })
        .catch(() => caches.match('/').then((r) => r || Response.error())),
    );
    return;
  }

  // Arquivos do app com nome versionado (JS/CSS/imagens/fontes): cache primeiro.
  if (url.pathname.startsWith('/_expo/') || url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res.ok && res.type === 'basic') {
              const copy = res.clone();
              caches
                .open(STATIC_CACHE)
                .then((c) => c.put(req, copy))
                .then(() => trim(STATIC_CACHE, MAX_STATIC_ENTRIES));
            }
            return res;
          }),
      ),
    );
  }
});
