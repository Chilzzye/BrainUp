import { Hono } from 'hono'

import { privateJson } from '../auth'
import { now } from '../db'
import type { AppContext } from '../env'
import type { BookPick, BookState, BooksDay } from '../../shared/types'

export const books = new Hono<AppContext>()

/** Recommendations turn over at midnight in Brazil, not UTC. */
const dayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

/** Open Library queries per chosen interest (pt-BR, education-friendly). */
const INTEREST_QUERIES: Record<string, string> = {
  Esporte: 'esporte juvenil',
  Games: 'video games',
  Arte: 'arte para crianças',
  Música: 'música jovens',
  Ciências: 'ciência juvenil',
  Matemática: 'matemática estudantes',
  História: 'história do brasil',
  Idiomas: 'aprender inglês',
}

/** Reading pool for the student's stage (BNCC), independent of interests. */
function stageSource(schoolYear: string | null, level: string | null): string {
  if (schoolYear?.startsWith('ef1-') || level === 'fundamental1') return 'literatura infantil'
  if (schoolYear?.startsWith('ef2-') || level === 'fundamental2') return 'literatura infantojuvenil'
  if (schoolYear?.startsWith('em-') || level === 'medio') return 'literatura brasileira'
  // No year on file yet: default to what children actually read.
  return 'literatura infantojuvenil'
}

interface Doc {
  key?: string
  title?: string
  author_name?: string[]
  cover_i?: number
  first_publish_year?: number
}

interface Candidate extends BookPick {
  cover: boolean
}

async function search(query: string): Promise<Candidate[]> {
  const base = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=20&fields=key,title,author_name,cover_i,first_publish_year`
  // Popular first: Open Library's reading-log "want to read" counts are the
  // closest to best-seller/most-wanted (sort=reads currently errors with 500);
  // fall back to relevance if the sort is ever rejected.
  let response = await fetch(`${base}&sort=want_to_read&sort_desc=true`, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) response = await fetch(base, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`openlibrary ${response.status}`)
  const data = (await response.json()) as { docs?: Doc[] }
  return (data.docs ?? [])
    .filter((doc): doc is Doc & { key: string; title: string } => Boolean(doc.key && doc.title && doc.author_name?.length))
    .map((doc) => ({
      key: doc.key,
      title: doc.title.slice(0, 140),
      author: (doc.author_name as string[])[0].slice(0, 80),
      coverId: typeof doc.cover_i === 'number' ? doc.cover_i : null,
      year: typeof doc.first_publish_year === 'number' ? doc.first_publish_year : null,
      url: `https://openlibrary.org${doc.key}`,
      interest: null,
      cover: typeof doc.cover_i === 'number',
    }))
}

/** Deterministic shuffle keyed by the day: same list all day, new list tomorrow. */
function seededShuffle<T>(items: T[], seed: string): T[] {
  let h = 2166136261
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  const random = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
  const list = [...items]
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

/** Listas guardadas anteriores ao dia pedido — a consulta da família. */
async function historyFor(db: D1Database, owner: string, day: string): Promise<{ day: string; books: BookPick[] }[]> {
  const rows = await db.prepare(`SELECT day, books FROM book_picks WHERE owner_sub = ? AND day < ? ORDER BY day DESC LIMIT 7`).bind(owner, day).all<{ day: string; books: string }>()
  return rows.results.map((r) => ({ day: r.day, books: JSON.parse(r.books) as BookPick[] }))
}

/** O que o aluno já marcou: "li" ou "quero ler", por chave do livro. */
async function statesFor(db: D1Database, owner: string): Promise<Record<string, BookState>> {
  const rows = await db.prepare(`SELECT book_key, status FROM book_states WHERE owner_sub = ?`).bind(owner).all<{ book_key: string; status: string }>()
  return Object.fromEntries(rows.results.map((r) => [r.book_key, r.status as BookState]))
}

// Today's picks: Open Library search by stage + interests, cached per user/day.
books.get('/today', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const day = dayKey()
  const cached = await db.prepare(`SELECT books FROM book_picks WHERE owner_sub = ? AND day = ?`).bind(owner, day).first<{ books: string }>()
  if (cached) return privateJson(c, { day, books: JSON.parse(cached.books) as BookPick[], stale: false, history: await historyFor(db, owner, day), states: await statesFor(db, owner) } satisfies BooksDay)

  const [interestRows, profile, extraRows] = await db.batch([
    db.prepare(`SELECT interest FROM interests WHERE owner_sub = ? ORDER BY created_at LIMIT 2`).bind(owner),
    db.prepare(`SELECT schoolYear, schoolLevel FROM profile WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT label FROM extra_interests WHERE owner_sub = ? ORDER BY created_at LIMIT 3`).bind(owner),
  ])
  const row = profile.results[0] as { schoolYear: string | null; schoolLevel: string | null } | undefined
  const sources: { query: string; interest: string | null }[] = [{ query: stageSource(row?.schoolYear ?? null, row?.schoolLevel ?? null), interest: null }]
  for (const r of interestRows.results as { interest: string }[]) {
    const query = INTEREST_QUERIES[r.interest]
    if (query) sources.push({ query, interest: r.interest })
  }
  // The student's own favourites (games, bands, shows…) searched directly.
  for (const r of extraRows.results as { label: string }[]) sources.push({ query: r.label, interest: r.label })

  let candidates: Candidate[]
  try {
    const batches = await Promise.all(sources.map((source) => search(source.query).then((docs) => ({ source, docs }))))
    candidates = batches.flatMap(({ source, docs }) => docs.map((doc) => ({ ...doc, interest: source.interest })))
  } catch {
    // Provider down: serve the most recent saved list instead of failing.
    const previous = await db.prepare(`SELECT books, day FROM book_picks WHERE owner_sub = ? ORDER BY day DESC LIMIT 1`).bind(owner).first<{ books: string; day: string }>()
    if (previous) return privateJson(c, { day: previous.day, books: JSON.parse(previous.books) as BookPick[], stale: true, history: await historyFor(db, owner, previous.day), states: await statesFor(db, owner) } satisfies BooksDay)
    return c.json({ error: 'books_unavailable', message: 'Não consegui buscar recomendações na Open Library agora. Tente de novo em instantes.' }, 502)
  }

  const seen = new Set<string>()
  const unique = candidates.filter((doc) => (seen.has(doc.key) ? false : (seen.add(doc.key), true)))
  const covered = seededShuffle(unique.filter((doc) => doc.cover), day)
  const bare = seededShuffle(unique.filter((doc) => !doc.cover), day)
  const picked = [...covered, ...bare]
    .slice(0, 6)
    .map(({ cover: _cover, ...book }) => book)
  if (picked.length === 0) {
    return c.json({ error: 'books_unavailable', message: 'A Open Library não devolveu livros para o seu perfil hoje. Tente de novo em instantes.' }, 502)
  }
  await db.prepare(`INSERT OR IGNORE INTO book_picks (owner_sub, day, books, created_at) VALUES (?, ?, ?, ?)`).bind(owner, day, JSON.stringify(picked), now()).run()
  return privateJson(c, { day, books: picked, stale: false, history: await historyFor(db, owner, day), states: await statesFor(db, owner) } satisfies BooksDay)
})

/** Marca um livro como "li" ou "quero ler"; status null desmarca. */
books.put('/state', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ key?: unknown; status?: unknown }>().catch(() => ({ key: undefined, status: undefined }))
  const key = typeof input.key === 'string' ? input.key.trim().slice(0, 60) : ''
  const status = input.status === 'lido' || input.status === 'quero' ? input.status : null
  if (!key) return c.json({ error: 'invalid_request', message: 'Livro inválido.' }, 400)
  if (status) {
    await db
      .prepare(
        `INSERT INTO book_states (owner_sub, book_key, status, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(owner_sub, book_key) DO UPDATE SET status = excluded.status`,
      )
      .bind(owner, key, status, now())
      .run()
  } else {
    await db.prepare(`DELETE FROM book_states WHERE owner_sub = ? AND book_key = ?`).bind(owner, key).run()
  }
  return privateJson(c, { ok: true, key, status })
})
