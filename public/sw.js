// Service worker da BrainUp (PWA).
//
// O que ele faz:
// 1. Guarda o shell (HTML/JS/CSS/imagens da própria origem) para o app abrir
//    mesmo sem internet e para o navegador oferecer "Adicionar à tela de início".
// 2. Guarda os dados de ESTUDO mais usados — /api/me e /api/decks/** (JSON e
//    fotos dos cartões) — estratégia rede-primeiro: online sempre vale a
//    resposta fresca do servidor; a cópia local só entra quando a rede cai.
//    É o que deixa cartões e revisão abrirem no ônibus, sem sinal.
//
// O que ele NUNCA faz:
// - Guardar sessões, progresso da família, ranking ou dados de professor —
//   só /api/me e /api/decks entram em cache;
// - Cache de escrita: POST/PATCH/PUT/DELETE nunca são interceptados (vão
//   direto à rede, e sem internet falham com o aviso padrão do app);
// - Servir dado pessoal de outras origens (só mesma origem, resposta ok).

// v3: shell + dados de estudo (/api/me, /api/decks) para estudo offline.
const CACHE = 'brainup-v3'
const SHELL = ['/', '/manifest.webmanifest', '/splash-symbol.png', '/icon-192.png', '/logo.png', '/favicon.svg']

/** GET de estudo que pode ficar no cache local: perfil (/me) e baralhos —
 *  o suficiente para abrir a biblioteca, ler os cartões e revisar offline. */
function cacheableApi(pathname) {
  return pathname === '/api/me' || pathname.startsWith('/api/decks')
}

/** Resposta offline para GET de estudo sem cópia local: o app lê o `error`
 *  e mostra a frase em português, igual a qualquer outro erro de rede. */
function offlineJson() {
  return new Response(JSON.stringify({ error: 'Sem conexão. Este conteúdo fica disponível quando a internet voltar.' }), {
    status: 503,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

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

  // API de estudo: rede primeiro (dados frescos), cache só quando a rede cai.
  if (url.pathname.startsWith('/api/')) {
    if (!cacheableApi(url.pathname)) return // o resto: rede sempre, sem interceptar
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Guarda só sucesso JSON/imagem da mesma origem — erro nunca vira
          // "dado offline" (um 401/500 não pode sobrescrever a última cópia boa).
          if (response.ok && response.type === 'basic') {
            const type = response.headers.get('content-type') ?? ''
            if (type.includes('application/json') || type.includes('image/')) {
              const copy = response.clone()
              void caches.open(CACHE).then((cache) => cache.put(request, copy))
            }
          }
          return response
        })
        .catch(async () => (await caches.match(request)) ?? offlineJson()),
    )
    return
  }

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
