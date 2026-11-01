import { Hono } from 'hono'

import { appOrigin, authMode, getAuth, requireUser } from './auth'
import { groqKeyOf, hasAi, primaryKeyOf } from './aiClient'
import { approvalPage } from './approval'
import { ensureSchema, now, requireDb, resetAllAccountsOnce } from './db'
import type { AppContext, Env } from './env'
import { account } from './routes/account'
import { activities } from './routes/activities'
import { appBuild } from './routes/appbuild'
import { ai } from './routes/ai'
import { books } from './routes/books'
import { decks } from './routes/decks'
import { family } from './routes/family'
import { gabarito } from './routes/gabarito'
import { rewards } from './routes/rewards'
import { study } from './routes/study'
import { teacher } from './routes/teacher'

const app = new Hono<AppContext>()

app.get('/api/auth/status', async (c) => {
  c.header('Cache-Control', 'private, no-store')
  // The one-shot reset rides on this unauthenticated endpoint so it runs as
  // soon as the new build is live — before anyone signs in again.
  if (c.env.DB) {
    await ensureSchema(c.env.DB)
    await resetAllAccountsOnce(c.env.DB, c.env.FILES)
  }
  return c.json({
    mode: authMode(c.env, c.req.raw),
    database: Boolean(c.env.DB),
    files: Boolean(c.env.FILES),
    ai: hasAi(c.env),
    // Which provider keys exist (never the values): Gemini as primary,
    // Groq as the automatic fallback when the primary fails.
    providers: { primary: Boolean(primaryKeyOf(c.env)), groq: Boolean(groqKeyOf(c.env)) },
  })
})
app.get('/api/health', (c) => c.json({ ok: true }))

// Digital Asset Links do app Android (TWA). O uploader da plataforma recusa
// arquivos ocultos (o postbuild até apaga o dist/.well-known), então o
// /.well-known/assetlinks.json nasce aqui: é o que faz o Android reconhecer o
// APK como “dono” do site e esconder a barra de endereço. O fingerprint é do
// keystore de assinatura (alias brainup) — trocar a chave exige trocar aqui.
app.get('/.well-known/assetlinks.json', (c) => {
  c.header('Cache-Control', 'public, max-age=3600')
  return c.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'page.freebuff.brainup',
        sha256_cert_fingerprints: [
          'A3:DF:71:4D:62:AA:FD:B6:64:5E:58:00:9E:0F:82:43:C9:12:9F:A2:43:68:03:F6:74:77:C4:C7:D0:4D:01:1D',
        ],
      },
    },
  ])
})

// Autorização de conta de professor: o link clicável que vem no e-mail, por
// isso público (sem sessão) e protegido pelo token de uso único. Fica fora do
// router autenticado de propósito — quem clica não tem sessão aberta.
app.get('/api/teacher/approve', requireDb, async (c) => {
  c.header('Cache-Control', 'no-store')
  const token = (c.req.query('token') ?? '').trim()
  const row = token
    ? await c.get('db').prepare(`SELECT owner_sub FROM profile WHERE teacher_token = ? AND teacher_pending = 1`).bind(token).first<{ owner_sub: string }>()
    : null
  if (!row) {
    return c.html(
      approvalPage('Link inválido ou já usado', [
        'Este link de autorização não existe mais — ele vale uma única vez.',
        'Se ainda precisar liberar a conta de professor, peça para gerar um pedido novo: ao criar a conta, um e-mail novo é enviado.',
      ]),
      404,
    )
  }
  await c
    .get('db')
    .prepare(`UPDATE profile SET teacher_pending = 0, teacher_token = NULL, updated_at = ? WHERE owner_sub = ?`)
    .bind(now(), row.owner_sub)
    .run()
  console.log(`approval: conta de professor autorizada (${row.owner_sub})`)
  const origin = appOrigin(c.env, c.req.raw)
  return c.html(
    approvalPage('Conta de professor autorizada ✅', [
      'O painel da turma foi liberado para esta conta.',
      'Quem pediu já pode entrar na BrainUp e usar o painel normalmente.',
    ], { href: origin, label: 'Abrir a BrainUp' }),
  )
})

// Download do app de desktop: registrado ANTES do router autenticado, de
// propósito — o arquivo é público (é para quem ainda nem entrou baixar) e só
// o upload é protegido pelo segredo APP_BUILD_TOKEN. Depois de `api`, o
// `requireUser` de `'*'` engoliria as rotas.
app.route('/api/app-build', appBuild)

// Baralho compartilhado por link público: fora do router autenticado de
// propósito — quem abre o /baralho/<token> não tem sessão. Só título,
// descrição e os pares de estudo saem daqui; progresso, sessões, imagens e o
// dono ficam atrás do login.
app.get('/api/decks/shared/:token', requireDb, async (c) => {
  c.header('Cache-Control', 'public, max-age=60')
  const db = c.get('db')
  const deck = await db
    .prepare(
      `SELECT d.id, d.owner_sub, d.title, d.description, d.hue,
         (SELECT COUNT(*) FROM cards x WHERE x.deck_id = d.id AND x.owner_sub = d.owner_sub) AS card_count
       FROM decks d WHERE d.share_token = ?`,
    )
    .bind(c.req.param('token'))
    .first<{ id: string; owner_sub: string; title: string; description: string | null; hue: number; card_count: number }>()
  if (!deck) return c.json({ error: 'Este link não existe mais ou o compartilhamento foi desligado.' }, 404)
  const cards = await db
    .prepare(`SELECT id, term, definition FROM cards WHERE owner_sub = ? AND deck_id = ? ORDER BY position ASC, created_at ASC`)
    .bind(deck.owner_sub, deck.id)
    .all<{ id: string; term: string; definition: string }>()
  return c.json({
    deck: { id: deck.id, title: deck.title, description: deck.description, hue: Number(deck.hue), cardCount: Number(deck.card_count) },
    cards: cards.results,
  })
})

// Landing pública para robôs: o SPA entrega o mesmo conteúdo em React para
// quem tem JavaScript, mas crawler e preview de WhatsApp/Telegram não
// executam o app — estes recebem o HTML estático com título, descrição e
// resumo colados (é o que o Google e a prévia do link leem).
const CRAWLER = /bot\b|crawl|spider|slurp|preview|embed|facebookexternalhit|twitterbot|whatsapp|telegram|linkedinbot|pinterest|reddit|applebot|google/i
app.get('/', async (c) => {
  if (!CRAWLER.test(c.req.header('user-agent') ?? '')) return c.env.ASSETS.fetch(c.req.raw)
  const page = await c.env.ASSETS.fetch(new Request(new URL('/landing.html', c.req.raw.url)))
  const headers = new Headers(page.headers)
  headers.set('cache-control', 'public, max-age=300')
  return new Response(page.body, { status: page.status, headers })
})

const api = new Hono<AppContext>()
api.use('*', requireUser, requireDb)
api.route('/', account)
api.route('/decks', decks)
api.route('/ai', ai)
api.route('/activities', activities)
api.route('/books', books)
api.route('/rewards', rewards)
api.route('/study', study)
api.route('/teacher', teacher)
api.route('/family', family)
api.route('/gabarito', gabarito)
app.route('/api', api)

app.onError((error, c) => {
  console.error(error)
  return c.json({ error: 'Algo deu errado.' }, 500)
})
app.notFound((c) => (c.req.path.startsWith('/api/') ? c.json({ error: 'Não encontrado.' }, 404) : c.env.ASSETS.fetch(c.req.raw)))

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // Sign in with Freebuff owns /auth/freebuff/* and keeps sessions fresh.
    // Without a client ID the app falls back to the loopback development user.
    const auth = getAuth(env, request)
    const handler = (req: Request) => Promise.resolve(app.fetch(req, env, ctx))
    return auth ? auth.wrap(handler)(request) : handler(request)
  },
}
