import { Hono } from 'hono'

import { privateJson } from '../auth'
import { CARD_SELECT, DECK_SELECT, hueFor, id, mapCard, mapDeck, mapSession, now } from '../db'
import type { AppContext } from '../env'
import { elapsedSince, gradeFor, schedule } from '../../shared/fsrs'
import { INTERESTS, type SessionResult, type StudyMode } from '../../shared/types'

export const decks = new Hono<AppContext>()

const MODES = new Set<StudyMode>(['flashcards', 'learn', 'match'])
const DAY = 86_400_000

const cleanInterest = (value: string | null | undefined) => (typeof value === 'string' && (INTERESTS as readonly string[]).includes(value) ? value : null)

decks.get('/', async (c) => {
  const rows = await c.get('db').prepare(`${DECK_SELECT} WHERE d.owner_sub = ? ORDER BY COALESCE(d.last_studied_at, d.updated_at) DESC`).bind(now(), c.get('user').sub).all()
  return privateJson(c, { items: (rows.results as Record<string, unknown>[]).map(mapDeck) })
})

decks.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ title?: string; description?: string; interest?: string | null; cards?: { term: string; definition: string }[] }>()
  const title = input.title?.trim().slice(0, 80)
  if (!title) return c.json({ error: 'Dê um título ao baralho.' }, 400)
  const interest = cleanInterest(input.interest)
  const deckId = id()
  const t = now()
  const statements = [
    db
      .prepare(`INSERT INTO decks (id, owner_sub, title, description, hue, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(deckId, owner, title, input.description?.trim().slice(0, 300) || null, hueFor(title), t, t),
  ]
  if (interest) statements.push(db.prepare(`INSERT INTO deck_interests (deck_id, owner_sub, interest) VALUES (?, ?, ?)`).bind(deckId, owner, interest))
  cleanCards(input.cards).forEach((card, i) => {
    statements.push(
      db.prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(id(), owner, deckId, card.term, card.definition, i, t + i),
    )
  })
  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))
  const row = await db.prepare(`${DECK_SELECT} WHERE d.owner_sub = ? AND d.id = ?`).bind(t, owner, deckId).first()
  return privateJson(c, { deck: mapDeck(row as Record<string, unknown>) }, 201)
})

decks.get('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const deckId = c.req.param('id')
  const [deck, cards, sessions] = await db.batch([
    db.prepare(`${DECK_SELECT} WHERE d.owner_sub = ? AND d.id = ?`).bind(now(), owner, deckId),
    db.prepare(`${CARD_SELECT} WHERE c.owner_sub = ? AND c.deck_id = ? ORDER BY c.position ASC, c.created_at ASC`).bind(owner, deckId),
    db.prepare(`SELECT * FROM sessions WHERE owner_sub = ? AND deck_id = ? ORDER BY created_at DESC LIMIT 10`).bind(owner, deckId),
  ])
  if (!deck.results[0]) return c.json({ error: 'Não encontrado.' }, 404)
  return privateJson(c, {
    deck: mapDeck(deck.results[0] as Record<string, unknown>),
    cards: (cards.results as Record<string, unknown>[]).map(mapCard),
    sessions: (sessions.results as Record<string, unknown>[]).map(mapSession),
  })
})

// ---- Compartilhar por link público (somente-leitura) ----

/** Token opaco de 16 caracteres (80 bits) num alfabeto sem 0/O/1/I — dá para
 *  copiar à mão sem trocar letra por número. */
function newShareToken(): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}

/** Liga o compartilhamento do baralho e devolve o link pronto para copiar. */
decks.post('/:id/share', async (c) => {
  const token = newShareToken()
  const result = await c
    .get('db')
    .prepare(`UPDATE decks SET share_token = ? WHERE owner_sub = ? AND id = ?`)
    .bind(token, c.get('user').sub, c.req.param('id'))
    .run()
  if (!result.meta.changes) return c.json({ error: 'Não encontrado.' }, 404)
  return privateJson(c, { token })
})

/** Desliga: o link público deixa de resolver na hora. */
decks.delete('/:id/share', async (c) => {
  const result = await c
    .get('db')
    .prepare(`UPDATE decks SET share_token = NULL WHERE owner_sub = ? AND id = ?`)
    .bind(c.get('user').sub, c.req.param('id'))
    .run()
  if (!result.meta.changes) return c.json({ error: 'Não encontrado.' }, 404)
  return privateJson(c, { ok: true })
})

decks.patch('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const deckId = c.req.param('id')
  const input = await c.req.json<{ title?: string; description?: string | null; interest?: string | null }>()
  const existing = await db.prepare(`SELECT * FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId).first<Record<string, unknown>>()
  if (!existing) return c.json({ error: 'Não encontrado.' }, 404)
  const title = (input.title ?? (existing.title as string)).trim().slice(0, 80)
  if (!title) return c.json({ error: 'Dê um título ao baralho.' }, 400)
  const description = input.description === undefined ? (existing.description as string | null) : input.description?.trim().slice(0, 300) || null
  await db.prepare(`UPDATE decks SET title = ?, description = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(title, description, now(), owner, deckId).run()
  if (input.interest !== undefined) {
    const interest = cleanInterest(input.interest)
    await db.prepare(`DELETE FROM deck_interests WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId).run()
    if (interest) await db.prepare(`INSERT INTO deck_interests (deck_id, owner_sub, interest) VALUES (?, ?, ?)`).bind(deckId, owner, interest).run()
  }
  return privateJson(c, { ok: true })
})

decks.delete('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const deckId = c.req.param('id')
  const keys = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND deck_id = ? AND image_key IS NOT NULL`).bind(owner, deckId).all<{ image_key: string }>()
  await db.batch([
    db.prepare(`DELETE FROM sessions WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId),
    db.prepare(`DELETE FROM card_progress WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId),
    db.prepare(`DELETE FROM cards WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId),
    db.prepare(`DELETE FROM deck_interests WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId),
    db.prepare(`DELETE FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId),
  ])
  if (c.env.FILES && keys.results.length) await c.env.FILES.delete(keys.results.map((r) => r.image_key))
  return privateJson(c, { ok: true })
})

// Cards

function cleanCards(input: { term?: string; definition?: string }[] | undefined) {
  return (input ?? [])
    .map((card) => ({ term: card.term?.trim().slice(0, 300) ?? '', definition: card.definition?.trim().slice(0, 600) ?? '' }))
    .filter((card) => card.term && card.definition)
    .slice(0, 500)
}

/** Quebra o texto inteiro em linhas de c\u00E9lulas respeitando aspas (RFC 4180):
 *  aspas guardam separador, aspas duplas escapadas E quebra de linha \u2014 \u00E9 o
 *  que faz o CSV ida-e-volta com defini\u00E7\u00E3o multilinha n\u00E3o perder cart\u00E3o. */
function parseRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let cells: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 1
        } else quoted = false
      } else if (ch !== '\r') cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === delimiter) {
      cells.push(cell)
      cell = ''
    } else if (ch === '\n') {
      cells.push(cell)
      rows.push(cells)
      cells = []
      cell = ''
    } else if (ch !== '\r') cell += ch
  }
  if (cell.length > 0 || cells.length > 0) {
    cells.push(cell)
    rows.push(cells)
  }
  return rows.map((row) => row.map((value) => value.trim()))
}

/** L\u00EA o que o usu\u00E1rio exportou ou colou. O formato \u00E9 escolhido pela PRIMEIRA
 *  linha e vale para o arquivo inteiro: tab = Anki/TSV, ';' = Excel pt-BR,
 *  ',' = CSV cl\u00E1ssico, sen\u00E3o o formato do app ("termo - defini\u00E7\u00E3o"). Linha de
 *  cabe\u00E7alho (Frente/Verso) cai fora; linha sem par v\u00E1lida \u00E9 ignorada. */
export function parseCardTable(raw: string): { term: string; definition: string }[] {
  const text = raw.replace(/^\uFEFF/, '') // BOM que o Excel e o Anki escrevem
  if (!text.trim()) return []
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const mode = firstLine.includes('\t') ? 'tsv' : firstLine.includes(';') ? 'semi' : firstLine.includes(',') ? 'comma' : 'line'
  const HEAD = /^(frente|front|termo|term|pergunta|question)$/i
  const BACK = /^(verso|back|defini[c\u00E7][a\u00E3]o|definition|resposta|answer)$/i
  const pairs: { term: string; definition: string }[] = []
  const push = (term: string, definition: string) => {
    const t = term.trim()
    const d = definition.trim()
    if (!t || !d || (HEAD.test(t) && BACK.test(d))) return
    pairs.push({ term: t.slice(0, 300), definition: d.slice(0, 600) })
  }

  if (mode === 'line') {
    for (const line of text.split(/\r?\n/)) {
      const match = line.trim().match(/^([^\t\u2013\u2014:]+?)\s*(?:\t|\s[-\u2013\u2014]\s|\s*:\s+)\s*(.+)$/)
      if (match) push(match[1], match[2])
      if (pairs.length >= 500) break
    }
    return pairs
  }

  const delimiter = mode === 'tsv' ? '\t' : mode === 'semi' ? ';' : ','
  const rows = parseRows(text, delimiter)
  for (const cells of rows) {
    // TSV do Anki: 3\u00AA coluna s\u00E3o tags \u2014 n\u00E3o vira defini\u00E7\u00E3o.
    push(cells[0] ?? '', mode === 'tsv' ? cells[1] ?? '' : cells.slice(1).join(delimiter))
    if (pairs.length >= 500) break
  }
  return pairs
}

/** Nome de arquivo seguro (ASCII, sem acento) para o download. */
function fileSlug(title: string): string {
  return (
    title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 48) || 'baralho'
  )
}

decks.post('/:id/cards', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const deckId = c.req.param('id')
  const deck = await db.prepare(`SELECT id FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId).first()
  if (!deck) return c.json({ error: 'Não encontrado.' }, 404)
  const input = await c.req.json<{ cards?: { term: string; definition: string }[] }>()
  const cards = cleanCards(input.cards)
  if (cards.length === 0) return c.json({ error: 'Cada cartão precisa de um termo e uma definição.' }, 400)
  const top = await db.prepare(`SELECT COALESCE(MAX(position), -1) AS p FROM cards WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId).first<{ p: number }>()
  const t = now()
  const statements = cards.map((card, i) =>
    db
      .prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(id(), owner, deckId, card.term, card.definition, (top?.p ?? -1) + 1 + i, t + i),
  )
  statements.push(db.prepare(`UPDATE decks SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, deckId))
  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))
  return privateJson(c, { added: cards.length }, 201)
})

/** Anexa pares já validados a um baralho existente (usado pelo import). */
async function appendCards(db: D1Database, owner: string, deckId: string, cards: { term: string; definition: string }[]): Promise<number> {
  const top = await db.prepare(`SELECT COALESCE(MAX(position), -1) AS p FROM cards WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId).first<{ p: number }>()
  const t = now()
  const statements = cards.map((card, i) =>
    db
      .prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(id(), owner, deckId, card.term, card.definition, (top?.p ?? -1) + 1 + i, t + i),
  )
  statements.push(db.prepare(`UPDATE decks SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, deckId))
  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))
  return cards.length
}

/** Importa um arquivo colado num baralho existente (CSV, Anki/TSV ou texto). */
decks.post('/:id/import', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const deckId = c.req.param('id')
  const deck = await db.prepare(`SELECT id FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId).first()
  if (!deck) return c.json({ error: 'Não encontrado.' }, 404)
  const input = await c.req.json<{ text?: unknown }>().catch(() => ({}) as { text?: unknown })
  const cards = parseCardTable(typeof input.text === 'string' ? input.text : '')
  if (cards.length === 0) {
    return c.json({ error: 'Não consegui ler nenhum cartão neste arquivo.', message: 'Confira se é CSV, TSV (Anki) ou linhas no formato "termo - definição".' }, 400)
  }
  const added = await appendCards(db, owner, deckId, cards)
  return privateJson(c, { added }, 201)
})

/** Cria um baralho novo a partir de um arquivo/colagem. */
decks.post('/import', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ title?: unknown; text?: unknown; description?: unknown }>().catch(() => ({}) as { title?: unknown; text?: unknown; description?: unknown })
  const cards = parseCardTable(typeof input.text === 'string' ? input.text : '')
  if (cards.length === 0) {
    return c.json({ error: 'Não consegui ler nenhum cartão neste arquivo.', message: 'Confira se é CSV, TSV (Anki) ou linhas no formato "termo - definição".' }, 400)
  }
  const title = (typeof input.title === 'string' && input.title.trim() ? input.title.trim().slice(0, 80) : '') || 'Baralho importado'
  const deckId = id()
  const t = now()
  const statements: D1PreparedStatement[] = [
    db
      .prepare(`INSERT INTO decks (id, owner_sub, title, description, hue, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(deckId, owner, title, typeof input.description === 'string' ? input.description.trim().slice(0, 300) || null : null, hueFor(title), t, t),
  ]
  cards.forEach((card, i) => {
    statements.push(
      db
        .prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .bind(id(), owner, deckId, card.term, card.definition, i, t + i),
    )
  })
  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))
  const row = await db.prepare(`${DECK_SELECT} WHERE d.owner_sub = ? AND d.id = ?`).bind(t, owner, deckId).first()
  return privateJson(c, { deck: mapDeck(row as Record<string, unknown>), added: cards.length }, 201)
})

/** Exporta o baralho: CSV com `;` (abre no Excel brasileiro e no Anki) ou
 *  TSV puro no formato que o Anki importa direto (Frente Tab Verso). */
decks.get('/:id/export', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const deckId = c.req.param('id')
  const format = c.req.query('format') === 'anki' ? 'anki' : 'csv'
  const [deck, cards] = await db.batch([
    db.prepare(`SELECT title FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId),
    db.prepare(`SELECT term, definition FROM cards WHERE owner_sub = ? AND deck_id = ? ORDER BY position ASC, created_at ASC`).bind(owner, deckId),
  ])
  const title = (deck.results[0] as { title?: string } | undefined)?.title
  if (!title) return c.json({ error: 'Não encontrado.' }, 404)
  const rows = cards.results as { term: string; definition: string }[]
  const quote = (value: string) => `"${value.replace(/"/g, '""')}"`
  const body =
    format === 'csv'
      ? `\uFEFFFrente;Verso\n${rows.map((row) => `${quote(row.term)};${quote(row.definition)}`).join('\n')}\n`
      : `${rows
          .map(
            (row) =>
              `${row.term.replace(/[\t\r\n]+/g, ' ')}\t${row.definition.replace(/[\t\r\n]+/g, ' ')}`,
          )
          .join('\n')}\n`
  return new Response(body, {
    headers: {
      'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'text/tab-separated-values; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileSlug(title)}.${format === 'csv' ? 'csv' : 'txt'}"`,
      'Cache-Control': 'private, no-store',
    },
  })
})

decks.patch('/:id/cards/:cardId', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ term?: string; definition?: string }>()
  const [card] = cleanCards([{ term: input.term, definition: input.definition }])
  if (!card) return c.json({ error: 'Cada cartão precisa de um termo e uma definição.' }, 400)
  const result = await db
    .prepare(`UPDATE cards SET term = ?, definition = ? WHERE owner_sub = ? AND id = ? AND deck_id = ?`)
    .bind(card.term, card.definition, owner, c.req.param('cardId'), c.req.param('id'))
    .run()
  if (!result.meta.changes) return c.json({ error: 'Não encontrado.' }, 404)
  return privateJson(c, { ok: true })
})

decks.delete('/:id/cards/:cardId', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const cardId = c.req.param('cardId')
  const existing = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, cardId).first<{ image_key: string | null }>()
  if (!existing) return c.json({ error: 'Não encontrado.' }, 404)
  await db.batch([
    db.prepare(`DELETE FROM card_progress WHERE owner_sub = ? AND card_id = ?`).bind(owner, cardId),
    db.prepare(`DELETE FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, cardId),
  ])
  if (existing.image_key && c.env.FILES) await c.env.FILES.delete(existing.image_key)
  return privateJson(c, { ok: true })
})

// Card images (R2). One image per card, replaced on upload.

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])

decks.put('/:id/cards/:cardId/image', async (c) => {
  const bucket = c.env.FILES
  if (!bucket) return c.json({ error: 'storage_missing', message: 'As fotos dos cartões ainda não estão disponíveis.' }, 503)
  const db = c.get('db')
  const owner = c.get('user').sub
  const cardId = c.req.param('cardId')
  const existing = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, cardId).first<{ image_key: string | null }>()
  if (!existing) return c.json({ error: 'Não encontrado.' }, 404)
  const form = await c.req.formData()
  const file = form.get('file')
  if (!(file instanceof File) || !IMAGE_TYPES.has(file.type)) return c.json({ error: 'Escolha uma imagem PNG, JPEG, WebP ou GIF.' }, 400)
  if (file.size > 4 * 1024 * 1024) return c.json({ error: 'As imagens são limitadas a 4 MB.' }, 400)
  const key = `${owner}/cards/${cardId}/${crypto.randomUUID()}`
  await bucket.put(key, file.stream(), { httpMetadata: { contentType: file.type } })
  await db.prepare(`UPDATE cards SET image_key = ? WHERE owner_sub = ? AND id = ?`).bind(key, owner, cardId).run()
  if (existing.image_key) await bucket.delete(existing.image_key)
  return privateJson(c, { ok: true })
})

decks.delete('/:id/cards/:cardId/image', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const cardId = c.req.param('cardId')
  const existing = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, cardId).first<{ image_key: string | null }>()
  if (!existing) return c.json({ error: 'Não encontrado.' }, 404)
  await db.prepare(`UPDATE cards SET image_key = NULL WHERE owner_sub = ? AND id = ?`).bind(owner, cardId).run()
  if (existing.image_key && c.env.FILES) await c.env.FILES.delete(existing.image_key)
  return privateJson(c, { ok: true })
})

decks.get('/:id/cards/:cardId/image', async (c) => {
  const bucket = c.env.FILES
  if (!bucket) return c.json({ error: 'Não encontrado.' }, 404)
  const owner = c.get('user').sub
  const card = await c.get('db').prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, c.req.param('cardId')).first<{ image_key: string | null }>()
  if (!card?.image_key) return c.json({ error: 'Não encontrado.' }, 404)
  const object = await bucket.get(card.image_key)
  if (!object) return c.json({ error: 'Não encontrado.' }, 404)
  return new Response(object.body, {
    headers: {
      'Content-Type': object.httpMetadata?.contentType ?? 'image/jpeg',
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  })
})

// Sessions: the client plays the round, the server records it and updates
// each card's mastery and due date (a light spaced-repetition schedule).

decks.post('/:id/sessions', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const deckId = c.req.param('id')
  const input = await c.req.json<{ mode?: StudyMode; results?: SessionResult[]; durationMs?: number }>()
  if (!input.mode || !MODES.has(input.mode)) return c.json({ error: 'Modo de estudo desconhecido.' }, 400)
  const results = (input.results ?? []).filter((r) => typeof r.cardId === 'string' && typeof r.correct === 'boolean').slice(0, 500)
  if (results.length === 0) return c.json({ error: 'Nada para registrar.' }, 400)
  const deck = await db.prepare(`SELECT id FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId).first()
  if (!deck) return c.json({ error: 'Não encontrado.' }, 404)

  const ids = [...new Set(results.map((r) => r.cardId))]
  const owned = await db
    .prepare(`SELECT c.id, p.correct, p.incorrect, p.streak, p.mastery, p.stability, p.difficulty, p.last_seen FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.owner_sub = ? AND c.deck_id = ? AND c.id IN (${ids.map(() => '?').join(',')})`)
    .bind(owner, deckId, ...ids)
    .all<{ id: string; correct: number | null; incorrect: number | null; streak: number | null; mastery: number | null; stability: number | null; difficulty: number | null; last_seen: number | null }>()
  const byId = new Map(owned.results.map((r) => [r.id, r]))

  const t = now()
  const statements: D1PreparedStatement[] = []
  let score = 0
  const seen = new Set<string>()
  for (const r of results) {
    const row = byId.get(r.cardId)
    if (!row) continue
    seen.add(r.cardId)
    if (r.correct) score++
    const correct = Number(row.correct ?? 0) + (r.correct ? 1 : 0)
    const incorrect = Number(row.incorrect ?? 0) + (r.correct ? 0 : 1)
    const streak = r.correct ? Number(row.streak ?? 0) + 1 : 0
    const previous = Number(row.mastery ?? 0)
    const mastery = r.correct ? Math.min(100, previous + Math.max(10, Math.round((100 - previous) * 0.35))) : Math.max(0, Math.round(previous * 0.5))
    // Revisão espaçada FSRS: o intervalo sai da curva de esquecimento do
    // cartão (estabilidade/dificuldade), não de uma contagem de acertos.
    const state = row.stability === null || row.stability === undefined || Number(row.stability) <= 0 ? null : { stability: Number(row.stability), difficulty: Number(row.difficulty ?? 5) }
    const fsrs = schedule(state, gradeFor(r.correct), elapsedSince(row.last_seen, t))
    statements.push(
      db
        .prepare(
          `INSERT INTO card_progress (card_id, owner_sub, deck_id, correct, incorrect, streak, mastery, next_due, last_seen, stability, difficulty) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(card_id) DO UPDATE SET correct = excluded.correct, incorrect = excluded.incorrect, streak = excluded.streak, mastery = excluded.mastery, next_due = excluded.next_due, last_seen = excluded.last_seen, stability = excluded.stability, difficulty = excluded.difficulty`,
        )
        .bind(r.cardId, owner, deckId, correct, incorrect, streak, mastery, t + fsrs.intervalDays * DAY, t, fsrs.state.stability, fsrs.state.difficulty),
    )
    byId.set(r.cardId, { id: r.cardId, correct, incorrect, streak, mastery, stability: fsrs.state.stability, difficulty: fsrs.state.difficulty, last_seen: t })
  }
  const total = results.filter((r) => byId.has(r.cardId)).length
  const sessionId = id()
  statements.push(
    db
      .prepare(`INSERT INTO sessions (id, owner_sub, deck_id, mode, score, total, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(sessionId, owner, deckId, input.mode, score, total, Math.max(0, Math.round(Number(input.durationMs) || 0)), t),
  )
  statements.push(db.prepare(`UPDATE decks SET last_studied_at = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, t, owner, deckId))
  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))
  return privateJson(c, { session: { id: sessionId, score, total, accuracy: total ? Math.round((score / total) * 100) : 0 } }, 201)
})
