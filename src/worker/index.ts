import { Hono } from 'hono'

import { authMode, getAuth, requireUser } from './auth'
import { hasAi } from './aiClient'
import { ensureSchema, requireDb, resetAllAccountsOnce } from './db'
import type { AppContext, Env } from './env'
import { account } from './routes/account'
import { activities } from './routes/activities'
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
    providers: { primary: Boolean(c.env.AI_API_KEY || c.env.BRAINUP), groq: Boolean(c.env.GROQ) },
  })
})
app.get('/api/health', (c) => c.json({ ok: true }))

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
