// Service worker da BrainUp (PWA).
//
// O que ele faz: guarda o shell (HTML/JS/CSS/imagens da própria origem) para o
// app abrir mesmo sem internet e para o navegador oferecer "Adicionar à tela
// de início". Estratégia: stale-while-revalidate — responde do cache na hora e
// atualiza em seguida.
//
// O que ele NUNCA faz: guardar `/api/` — ali moram sessão, progresso e dados
// da família; dado pessoal não entra em cache de navegador.

// v2: shell com a tela de abertura (símbolo) e o ícone novo da marca.
const CACHE = 'brainup-v2'
const SHELL = ['/', '/manifest.webmanifest', '/splash-symbol.png', '/icon-192.png', '/logo.png', '/favicon.svg']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  // API privada: sempre rede, nunca cache.
  if (url.pathname.startsWith('/api/')) return

  // Navegação (SPA): rede primeiro, shell do cache quando cair a internet.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/')))
    return
  }

  event.respondWith(
    caches.match(request).then(
      (hit) =>
        hit ||
        fetch(request).then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone()
            void caches.open(CACHE).then((cache) => cache.put(request, copy))
          }
          return response
        }),
    ),
  )
})
