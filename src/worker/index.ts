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
