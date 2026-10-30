import { Hono } from 'hono'

import { privateJson } from '../auth'
import { id, now, streakWithShield, studyDaysSql, type StudyDaysRange } from '../db'
import type { AppContext } from '../env'
import { assignmentStatus, SCHOOL_YEARS, type Assignment, type AssignmentStatus, type ClassStudentDetail, type ClassStudentSummary, type MonthlyReport, type MonthlyReportItem, type MonthlyReportTotals, type SchoolYear, type TeacherClass } from '../../shared/types'

export const teacher = new Hono<AppContext>()

// Tarefas da turma: o professor cria com prazo opcional; o aluno marca como
// concluída. Guardadas por turma — os dados dos alunos continuam intactos.

/** Só contas com papel de professor passam; alunos recebem 403 em tudo.
 *  Conta criada e ainda sem autorização também fica de fora: o painel só
 *  abre depois que o link do e-mail de autorização é usado. */
teacher.use('*', async (c, next) => {
  const row = await c
    .get('db')
    .prepare(`SELECT role, teacher_pending FROM profile WHERE owner_sub = ?`)
    .bind(c.get('user').sub)
    .first<{ role: string; teacher_pending: number | null }>()
  if (row?.role !== 'teacher') return c.json({ error: 'forbidden', message: 'Área restrita a professores.' }, 403)
  if (Number(row.teacher_pending ?? 0) === 1) {
    return c.json({ error: 'teacher_pending', message: 'Conta de professor aguardando autorização por e-mail.' }, 403)
  }
  await next()
})

/** Sem caracteres parecidos (0/O, 1/I/L) — fácil de ler ao ditar.
 *  Exportado: o código de responsável do aluno usa o mesmo alfabeto. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('')

const placeholders = (n: number) => Array.from({ length: n }, () => '?').join(',')

/** Prazos contam pelo dia no Brasil, igual às listas de livros e simulados. */
const todayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

type ClassRow = { id: string; school_name: string; class_name: string; code?: string; created_at?: number }

/** Alunos vinculados ao professor: entraram pelo código de alguma turma, ou a
 *  identificação deles (escola + turma) bate com alguma turma do professor.
 *  Devolve também a turma de cada um (id + nome) para as consultas por aluno. */
async function linkedStudents(
  db: D1Database,
  teacherSub: string,
): Promise<{ subs: string[]; classOf: Map<string, { id: string; name: string }> }> {
  const classes = await db
    .prepare(`SELECT id, school_name, class_name FROM classes WHERE owner_sub = ? ORDER BY created_at`)
    .bind(teacherSub)
    .all<ClassRow>()
  const list = classes.results
  const classOf = new Map<string, { id: string; name: string }>()
  if (list.length === 0) return { subs: [], classOf }

  const byCode = await db
    .prepare(`SELECT class_id, owner_sub FROM class_members WHERE class_id IN (${placeholders(list.length)})`)
    .bind(...list.map((k) => k.id))
    .all<{ class_id: string; owner_sub: string }>()
  for (const row of byCode.results) {
    const klass = list.find((k) => k.id === row.class_id)
    if (!classOf.has(row.owner_sub)) classOf.set(row.owner_sub, { id: row.class_id, name: klass?.class_name ?? '' })
  }

  // Pareamento automático: mesma escola + mesma turma na identificação.
  for (const klass of list) {
    const rows = await db
      .prepare(
        `SELECT sp.owner_sub FROM student_profile sp JOIN profile p ON p.owner_sub = sp.owner_sub
         WHERE LOWER(TRIM(sp.school_name)) = LOWER(?) AND LOWER(TRIM(sp.class_name)) = LOWER(?) AND p.role = 'student'`,
      )
      .bind(klass.school_name, klass.class_name)
      .all<{ owner_sub: string }>()
    for (const row of rows.results) if (!classOf.has(row.owner_sub)) classOf.set(row.owner_sub, { id: klass.id, name: klass.class_name })
  }

  classOf.delete(teacherSub)
  let subs = [...classOf.keys()]
  // Só contas de aluno já registradas (e um teto por turma, por segurança).
  if (subs.length > 0) {
    const rows = await db
      .prepare(`SELECT owner_sub FROM profile WHERE owner_sub IN (${placeholders(subs.length)}) AND role = 'student'`)
      .bind(...subs)
      .all<{ owner_sub: string }>()
    const valid = new Set(rows.results.map((r) => r.owner_sub))
    subs = subs.filter((sub) => valid.has(sub))
  }
  subs = subs.slice(0, 200)
  for (const sub of [...classOf.keys()]) if (!subs.includes(sub)) classOf.delete(sub)
  return { subs, classOf }
}

/** Acompanhamento diário de um aluno: dias de estudo, dias com lista de livros,
 *  simulados (%) e tarefas da turma. Tudo calculado aqui — nenhum dado novo é
 *  gravado, são as tabelas que já existem lidas por outro ângulo.
 *
 *  Dias e listas vêm na janela de 7 dias (chegam prontos de `dayRows`), igual
 *  ao boletim da família — as duas telas passam a contar o mesmo. Simulados
 *  (%) continuam de todo o tempo, porque é recorde, não frequência. */
interface FollowUp {
  days: number
  booksDays: number
  booksLast: string | null
  mockBest: number | null
  mockLast: number | null
  mockAttempts: number
  tasks: { id: string; title: string; dueDay: string | null; status: AssignmentStatus }[]
}

async function followUp(
  db: D1Database,
  classOf: Map<string, { id: string; name: string }>,
  dayRows: { owner_sub: string; day: string }[],
  today: string,
): Promise<Map<string, FollowUp>> {
  const subs = [...classOf.keys()]
  const out = new Map<string, FollowUp>()
  for (const sub of subs) out.set(sub, { days: 0, booksDays: 0, booksLast: null, mockBest: null, mockLast: null, mockAttempts: 0, tasks: [] })

  const daysBy = new Map<string, Set<string>>()
  for (const row of dayRows) {
    if (!daysBy.has(row.owner_sub)) daysBy.set(row.owner_sub, new Set())
    daysBy.get(row.owner_sub)!.add(row.day)
  }
  for (const sub of subs) out.get(sub)!.days = daysBy.get(sub)?.size ?? 0
  if (subs.length === 0) return out

  const ph = placeholders(subs.length)
  const classIds = [...new Set([...classOf.values()].map((k) => k.id))]
  const [bookRows, mockRows, assignRows] = await db.batch([
    db
      .prepare(`SELECT owner_sub, day FROM book_picks WHERE owner_sub IN (${ph}) AND day >= ? AND day <= ?`)
      .bind(...subs, weekAgoDay(), today),
    db
      .prepare(`SELECT owner_sub, day, correct, total FROM mock_scores WHERE owner_sub IN (${ph}) AND day <= ? ORDER BY created_at DESC LIMIT 400`)
      .bind(...subs, today),
    classIds.length > 0
      ? db.prepare(`SELECT id, class_id, title, due_day FROM assignments WHERE class_id IN (${placeholders(classIds.length)})`).bind(...classIds)
      : db.prepare(`SELECT id, class_id, title, due_day FROM assignments WHERE 1 = 0`),
  ])

  for (const row of bookRows.results as { owner_sub: string; day: string }[]) {
    const up = out.get(row.owner_sub)
    if (!up) continue
    up.booksDays += 1
    if (!up.booksLast || row.day > up.booksLast) up.booksLast = row.day
  }

  for (const row of mockRows.results as { owner_sub: string; correct: number; total: number }[]) {
    const up = out.get(row.owner_sub)
    if (!up) continue
    const total = Number(row.total)
    const pct = total > 0 ? Math.round((Number(row.correct) / total) * 100) : 0 // linhas já vêm da mais recente
    if (up.mockLast === null) up.mockLast = pct
    up.mockAttempts += 1
    if (up.mockBest === null || pct > up.mockBest) up.mockBest = pct
  }

  const assignments = assignRows.results as { id: string; class_id: string; title: string; due_day: string | null }[]
  const assignIds = assignments.map((a) => a.id)
  const doneRows =
    assignIds.length > 0
      ? (
          await db
            .prepare(`SELECT assignment_id, owner_sub FROM assignment_done WHERE assignment_id IN (${placeholders(assignIds.length)}) AND owner_sub IN (${ph})`)
            .bind(...assignIds, ...subs)
            .all<{ assignment_id: string; owner_sub: string }>()
        ).results
      : []
  const doneSet = new Set(doneRows.map((r) => `${r.assignment_id}:${r.owner_sub}`))
  for (const sub of subs) {
    const classId = classOf.get(sub)!.id
    out.get(sub)!.tasks = assignments
      .filter((a) => a.class_id === classId)
      .map((a) => ({ id: a.id, title: a.title, dueDay: a.due_day ?? null, status: assignmentStatus(doneSet.has(`${a.id}:${sub}`), a.due_day ?? null, today) }))
  }
  return out
}

/** Feitas / total / atrasadas de uma lista de tarefas acompanhadas. */
function taskCounts(tasks: FollowUp['tasks']) {
  return {
    done: tasks.filter((t) => t.status === 'concluida').length,
    total: tasks.length,
    late: tasks.filter((t) => t.status === 'atrasada').length,
  }
}

/** Todos os dias com atividade do aluno (régua única do app: desafio,
 *  sessão, extras, simulado e redação), por aluno. Sem janela serve para a
 *  sequência; com janela, é o que o acompanhamento mostra (7 dias, igual à
 *  família — assim as duas telas contam o mesmo). */
function activityDayRows(db: D1Database, subs: string[], range?: StudyDaysRange) {
  const { sql, params } = studyDaysSql(subs, range)
  return db.prepare(`SELECT owner_sub, day FROM (${sql})`).bind(...params)
}

/** Janela dos últimos 7 dias — mesma régua do boletim da família. */
function last7(): StudyDaysRange {
  const ms = now() - 7 * 86_400_000
  return { since: { day: new Date(ms).toISOString().slice(0, 10), ms } }
}

/** Primeiro dia da janela de 7 dias (para filtrar coluna `day` direto). */
function weekAgoDay(): string {
  return new Date(now() - 7 * 86_400_000).toISOString().slice(0, 10)
}

/** Tabelas que contam como "último acesso": sessão, desafio, jogo, extra,
 *  simulado e redação. */
const SEEN_SOURCES = ['sessions', 'activity_scores', 'play_logs', 'extra_scores', 'mock_scores', 'essays'] as const

/** Último acesso (sessão, desafio, jogo, extra, simulado ou redação), por
 *  aluno — UMA consulta simples por fonte, para o batch.
 *
 *  O D1 recusa mais de 5 blocos num mesmo compound SELECT (SQLITE_ERROR
 *  "too many terms in compound SELECT"), então não dá para juntar as seis
 *  fontes com UNION ALL: quem chama espalha estas frases no batch e junta com
 *  `seenFrom`. */
function lastSeenRows(db: D1Database, subs: string[]) {
  const ph = placeholders(subs.length)
  return SEEN_SOURCES.map((table) =>
    db.prepare(`SELECT owner_sub, MAX(created_at) AS t FROM ${table} WHERE owner_sub IN (${ph}) GROUP BY owner_sub`).bind(...subs),
  )
}

/** Junta os resultados de `lastSeenRows` em dono → maior timestamp. */
function seenFrom(results: { results: unknown[] }[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const result of results) {
    for (const raw of result.results) {
      const row = raw as { owner_sub: string; t: number | null }
      const t = Number(row.t ?? 0)
      if (Number.isFinite(t) && t > (out.get(row.owner_sub) ?? 0)) out.set(row.owner_sub, t)
    }
  }
  return out
}

/** As turmas do professor, com o código e quantos alunos já entraram. */
teacher.get('/classes', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const rows = await db
    .prepare(`SELECT id, school_name, class_name, code, created_at FROM classes WHERE owner_sub = ? ORDER BY created_at DESC`)
    .bind(owner)
    .all<ClassRow>()
  const list = rows.results

  // Alunos de cada turma: quem entrou pelo código + pareamento automático
  // (mesma escola e turma na identificação), cada aluno contado uma vez —
  // o mesmo critério do Painel, para os dois números baterem.
  const countByClass = new Map<string, Set<string>>()
  const track = (classId: string, sub: string) => {
    if (sub === owner) return
    if (!countByClass.has(classId)) countByClass.set(classId, new Set())
    countByClass.get(classId)!.add(sub)
  }
  if (list.length > 0) {
    const ph = placeholders(list.length)
    const ids = list.map((r) => r.id)
    const [byCode, byMatch] = await db.batch([
      db
        .prepare(
          `SELECT m.class_id, m.owner_sub FROM class_members m JOIN profile p ON p.owner_sub = m.owner_sub AND p.role = 'student'
           WHERE m.class_id IN (${ph})`,
        )
        .bind(...ids),
      db
        .prepare(
          `SELECT c.id AS class_id, sp.owner_sub FROM classes c
           JOIN student_profile sp ON LOWER(TRIM(sp.school_name)) = LOWER(c.school_name) AND LOWER(TRIM(sp.class_name)) = LOWER(c.class_name)
           JOIN profile p ON p.owner_sub = sp.owner_sub AND p.role = 'student'
           WHERE c.id IN (${ph})`,
        )
        .bind(...ids),
    ])
    for (const r of byCode.results as { class_id: string; owner_sub: string }[]) track(r.class_id, r.owner_sub)
    for (const r of byMatch.results as { class_id: string; owner_sub: string }[]) track(r.class_id, r.owner_sub)
  }

  const items: TeacherClass[] = list.map((r) => ({
    id: r.id,
    school: r.school_name,
    className: r.class_name,
    code: r.code ?? '',
    members: countByClass.get(r.id)?.size ?? 0,
    createdAt: Number(r.created_at ?? 0),
  }))
  return privateJson(c, { items })
})

/** Cria uma turma e gera o código de 6 caracteres para os alunos digitarem. */
teacher.post('/classes', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ school?: unknown; className?: unknown }>().catch(() => ({}) as { school?: unknown; className?: unknown })
  const school = typeof input.school === 'string' ? input.school.trim().slice(0, 80) : ''
  const className = typeof input.className === 'string' ? input.className.trim().slice(0, 40) : ''
  if (!school || !className) return c.json({ error: 'bad_request', message: 'Escolha a escola e informe a turma (ex.: 9º ano B).' }, 400)

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode()
    try {
      await db
        .prepare(`INSERT INTO classes (id, owner_sub, school_name, class_name, code, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
        .bind(id(), owner, school, className, code, now())
        .run()
      return privateJson(c, { ok: true })
    } catch (error) {
      if (/unique/i.test(String((error as Error).message))) continue // código repetido: sorteia outro
      throw error
    }
  }
  return c.json({ error: 'bad_request', message: 'Não consegui gerar um código único. Tente de novo.' }, 500)
})

/* ---------------- Baralhos da turma: publicar para os alunos ---------------- */

/** Snapshot de um baralho publicado na turma (o que o aluno vai importar). */
type ClassDeckRow = { id: string; title: string; description: string | null; interest: string | null; cards: string; created_at: number }

const mapClassDeck = (row: ClassDeckRow) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  interest: row.interest,
  cardCount: (JSON.parse(row.cards) as unknown[]).length,
  createdAt: Number(row.created_at),
})

/** Baralhos já publicados numa turma (título, interesse e nº de cartões). */
teacher.get('/classes/:id/decks', async (c) => {
  const db = c.get('db')
  const classId = c.req.param('id')
  const owned = await db.prepare(`SELECT id FROM classes WHERE id = ? AND owner_sub = ?`).bind(classId, c.get('user').sub).first()
  if (!owned) return c.json({ error: 'not_found', message: 'Turma não encontrada.' }, 404)
  const rows = await db
    .prepare(`SELECT id, title, description, interest, cards, created_at FROM class_decks WHERE class_id = ? ORDER BY created_at DESC`)
    .bind(classId)
    .all<ClassDeckRow>()
  return privateJson(c, { items: rows.results.map(mapClassDeck) })
})

/** Publica um baralho seu para a turma. É um snapshot: mudanças depois no
 *  baralho original não alteram o que já foi publicado (e republicar o mesmo
 *  baralho devolve o que já existe, sem duplicar). */
teacher.post('/classes/:id/decks', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const classId = c.req.param('id')
  const input = await c.req.json<{ deckId?: unknown }>().catch(() => ({}) as { deckId?: unknown })
  const deckId = typeof input.deckId === 'string' ? input.deckId.slice(0, 64) : ''
  if (!deckId) return c.json({ error: 'bad_request', message: 'Escolha o baralho que quer publicar.' }, 400)
  const owned = await db.prepare(`SELECT id FROM classes WHERE id = ? AND owner_sub = ?`).bind(classId, owner).first()
  if (!owned) return c.json({ error: 'not_found', message: 'Turma não encontrada.' }, 404)

  const existing = await db
    .prepare(`SELECT id, title, description, interest, cards, created_at FROM class_decks WHERE class_id = ? AND source_deck_id = ?`)
    .bind(classId, deckId)
    .first<ClassDeckRow>()
  if (existing) return privateJson(c, { ok: true, deck: mapClassDeck(existing), already: true })

  const [deck, cards, interestRow] = await db.batch([
    db.prepare(`SELECT title, description FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId),
    db.prepare(`SELECT term, definition FROM cards WHERE owner_sub = ? AND deck_id = ? ORDER BY position ASC, created_at ASC`).bind(owner, deckId),
    db.prepare(`SELECT interest FROM deck_interests WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId),
  ])
  const row = deck.results[0] as { title: string; description: string | null } | undefined
  if (!row) return c.json({ error: 'not_found', message: 'Baralho não encontrado.' }, 404)
  // Teto defensivo: um baralho publicado é para estudo, não para copiar base inteira.
  const snapshot = (cards.results as { term: string; definition: string }[]).slice(0, 500)
  const interest = (interestRow.results[0] as { interest: string } | undefined)?.interest ?? null
  const publishedId = id()
  const t = now()
  await db
    .prepare(
      `INSERT INTO class_decks (id, class_id, teacher_sub, source_deck_id, title, description, interest, cards, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(publishedId, classId, owner, deckId, row.title, row.description, interest, JSON.stringify(snapshot), t)
    .run()
  return privateJson(c, { ok: true, deck: { id: publishedId, title: row.title, description: row.description, interest, cardCount: snapshot.length, createdAt: t }, already: false }, 201)
})

/** Retira o baralho da turma (os alunos que já importaram ficam com a cópia). */
teacher.delete('/classes/:id/decks/:deckId', async (c) => {
  const db = c.get('db')
  const classId = c.req.param('id')
  const deckId = c.req.param('deckId')
  const owned = await db.prepare(`SELECT id FROM classes WHERE id = ? AND owner_sub = ?`).bind(classId, c.get('user').sub).first()
  if (!owned) return c.json({ error: 'not_found', message: 'Turma não encontrada.' }, 404)
  await db.prepare(`DELETE FROM class_decks WHERE id = ? AND class_id = ?`).bind(deckId, classId).run()
  return privateJson(c, { ok: true })
})

/** Remove a turma (e o vínculo dos alunos com ela — os dados dos alunos ficam). */
teacher.delete('/classes/:id', async (c) => {
  const db = c.get('db')
  const classId = c.req.param('id')
  const owned = await db.prepare(`SELECT id FROM classes WHERE id = ? AND owner_sub = ?`).bind(classId, c.get('user').sub).first()
  if (!owned) return c.json({ error: 'not_found', message: 'Turma não encontrada.' }, 404)
  await db.prepare(`DELETE FROM class_members WHERE class_id = ?`).bind(classId).run()
  await db.prepare(`DELETE FROM class_decks WHERE class_id = ?`).bind(classId).run()
  await db.prepare(`DELETE FROM classes WHERE id = ?`).bind(classId).run()
  return privateJson(c, { ok: true })
})

/** Lista dos alunos vinculados: nome, turma, sequência, sessões e último acesso. */
teacher.get('/students', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const { subs, classOf } = await linkedStudents(db, owner)
  if (subs.length === 0) return privateJson(c, { items: [] as ClassStudentSummary[] })

  const ph = placeholders(subs.length)
  const [users, sessionCounts, dayRows, weekRows, ...seenResults] = await db.batch([
    db.prepare(`SELECT owner_sub, display_name FROM users WHERE owner_sub IN (${ph})`).bind(...subs),
    db.prepare(`SELECT owner_sub, COUNT(*) AS n FROM sessions WHERE owner_sub IN (${ph}) GROUP BY owner_sub`).bind(...subs),
    activityDayRows(db, subs),
    activityDayRows(db, subs, last7()),
    ...lastSeenRows(db, subs),
  ])

  const sessionsBy = new Map((sessionCounts.results as { owner_sub: string; n: number }[]).map((r) => [r.owner_sub, Number(r.n)]))
  const daysBy = new Map<string, Set<string>>()
  for (const row of dayRows.results as { owner_sub: string; day: string }[]) {
    if (!daysBy.has(row.owner_sub)) daysBy.set(row.owner_sub, new Set())
    daysBy.get(row.owner_sub)!.add(row.day)
  }
  const seenBy = seenFrom(seenResults)

  // Acompanhamento diário: dias de estudo, leituras, simulados e tarefas.
  const tracked = await followUp(db, classOf, weekRows.results as { owner_sub: string; day: string }[], todayKey())

  const items: ClassStudentSummary[] = []
  for (const row of users.results as { owner_sub: string; display_name: string | null }[]) {
    const track = tracked.get(row.owner_sub)
    items.push({
      sub: row.owner_sub,
      name: row.display_name?.trim() || 'Aluno',
      className: classOf.get(row.owner_sub)?.name ?? '',
      streak: (await streakWithShield(db, row.owner_sub, daysBy.get(row.owner_sub) ?? new Set())).current,
      sessions: sessionsBy.get(row.owner_sub) ?? 0,
      lastSeenAt: seenBy.get(row.owner_sub) ?? null,
      days: track?.days ?? 0,
      booksDays: track?.booksDays ?? 0,
      mock: track && track.mockAttempts > 0 ? { best: track.mockBest ?? 0, last: track.mockLast ?? 0 } : null,
      assignments: taskCounts(track?.tasks ?? []),
    })
  }
  items.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  return privateJson(c, { items })
})

// --- Relatório mensal da turma: um mês por vez, para a coordenação. ---

/** Relatório de um mês (YYYY-MM): por aluno e no total da turma — dias de
 *  estudo, minutos, desafios, leituras, melhor simulado e tarefas. Tudo
 *  agregado das tabelas que já existem, sem gravar nada novo. */
teacher.get('/report', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const query = (c.req.query('month') ?? '').trim()
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(query) ? query : new Date().toISOString().slice(0, 7)
  const start = `${month}-01`
  const [year, monthNum] = month.split('-').map(Number)
  const end = monthNum === 12 ? `${year + 1}-01-01` : `${year}-${String(monthNum + 1).padStart(2, '0')}-01`
  const startMs = Date.parse(`${start}T00:00:00Z`)
  const endMs = Date.parse(`${end}T00:00:00Z`)

  const { subs, classOf } = await linkedStudents(db, owner)
  const emptyTotals: MonthlyReportTotals = {
    students: 0,
    days: 0,
    minutes: 0,
    challenges: 0,
    correct: 0,
    total: 0,
    books: 0,
    mockBest: null,
    done: 0,
    late: 0,
  }
  if (subs.length === 0) return privateJson(c, { month, items: [] as MonthlyReportItem[], totals: emptyTotals } satisfies MonthlyReport)

  const ph = placeholders(subs.length)
  const classIds = [...new Set([...classOf.values()].map((k) => k.id))]
  const monthDays = studyDaysSql(subs, { since: { day: start, ms: startMs }, until: { day: end, ms: endMs } })
  const [names, dayRows, minuteRows, challengeRows, bookRows, mockRows, dueRows, doneRows] = await db.batch([
    db.prepare(`SELECT owner_sub, display_name FROM users WHERE owner_sub IN (${ph})`).bind(...subs),
    db.prepare(`SELECT owner_sub, COUNT(DISTINCT day) AS n FROM (${monthDays.sql}) GROUP BY owner_sub`).bind(...monthDays.params),
    db
      .prepare(`SELECT owner_sub, COALESCE(SUM(duration_ms), 0) AS ms FROM sessions WHERE owner_sub IN (${ph}) AND created_at >= ? AND created_at < ? GROUP BY owner_sub`)
      .bind(...subs, startMs, endMs),
    db
      .prepare(
        `SELECT owner_sub, COUNT(*) AS n, COALESCE(SUM(correct), 0) AS c, COALESCE(SUM(total), 0) AS t
         FROM activity_scores WHERE owner_sub IN (${ph}) AND day >= ? AND day < ? GROUP BY owner_sub`,
      )
      .bind(...subs, start, end),
    db.prepare(`SELECT owner_sub, COUNT(*) AS n FROM book_picks WHERE owner_sub IN (${ph}) AND day >= ? AND day < ? GROUP BY owner_sub`).bind(...subs, start, end),
    db.prepare(`SELECT owner_sub, correct, total FROM mock_scores WHERE owner_sub IN (${ph}) AND day >= ? AND day < ?`).bind(...subs, start, end),
    classIds.length > 0
      ? db.prepare(`SELECT id, class_id, due_day FROM assignments WHERE class_id IN (${placeholders(classIds.length)}) AND due_day >= ? AND due_day < ?`).bind(...classIds, start, end)
      : db.prepare(`SELECT id, class_id, due_day FROM assignments WHERE 1 = 0`),
    classIds.length > 0
      ? db
          .prepare(
            `SELECT d.owner_sub, COUNT(*) AS n FROM assignment_done d JOIN assignments a ON a.id = d.assignment_id
             WHERE a.class_id IN (${placeholders(classIds.length)}) AND d.owner_sub IN (${ph}) AND d.done_at >= ? AND d.done_at < ? GROUP BY d.owner_sub`,
          )
          .bind(...classIds, ...subs, startMs, endMs)
      : db.prepare(`SELECT owner_sub, COUNT(*) AS n FROM assignment_done WHERE 1 = 0`),
  ])

  const bySub = new Map<string, MonthlyReportItem>()
  for (const sub of subs) {
    bySub.set(sub, {
      sub,
      name: 'Aluno',
      className: classOf.get(sub)?.name ?? '',
      days: 0,
      minutes: 0,
      challenges: 0,
      correct: 0,
      total: 0,
      books: 0,
      mockBest: null,
      done: 0,
      late: 0,
    })
  }
  for (const row of names.results as { owner_sub: string; display_name: string | null }[]) {
    const item = bySub.get(row.owner_sub)
    if (item && row.display_name?.trim()) item.name = row.display_name.trim()
  }
  const apply = (rows: unknown[], key: (row: Record<string, unknown>) => string, fn: (item: MonthlyReportItem, row: Record<string, unknown>) => void) => {
    for (const raw of rows) {
      const row = raw as Record<string, unknown>
      const item = bySub.get(key(row))
      if (item) fn(item, row)
    }
  }
  apply(dayRows.results, (r) => String(r.owner_sub), (i, r) => (i.days = Number(r.n)))
  apply(minuteRows.results, (r) => String(r.owner_sub), (i, r) => (i.minutes = Math.round(Number(r.ms) / 60_000)))
  apply(challengeRows.results, (r) => String(r.owner_sub), (i, r) => {
    i.challenges = Number(r.n)
    i.correct = Number(r.c)
    i.total = Number(r.t)
  })
  apply(bookRows.results, (r) => String(r.owner_sub), (i, r) => (i.books = Number(r.n)))
  apply(mockRows.results, (r) => String(r.owner_sub), (i, r) => {
    const total = Number(r.total)
    const pct = total > 0 ? Math.round((Number(r.correct) / total) * 100) : 0
    i.mockBest = i.mockBest === null ? pct : Math.max(i.mockBest, pct)
  })
  apply(doneRows.results, (r) => String(r.owner_sub), (i, r) => (i.done = Number(r.n)))

  // Atrasadas: com prazo vencido (antes de hoje) e não marcadas como feitas —
  // só de turmas do professor e só de quem é da turma daquele aluno.
  const today = todayKey()
  const dueList = dueRows.results as { id: string; class_id: string; due_day: string }[]
  const donePairs = new Set(
    (await db
      .prepare(`SELECT d.assignment_id, d.owner_sub FROM assignment_done d WHERE d.assignment_id IN (${placeholders(Math.max(dueList.length, 1))})`)
      .bind(...(dueList.length > 0 ? dueList.map((d) => d.id) : ['__none__']))
      .all<{ assignment_id: string; owner_sub: string }>()).results.map((r) => `${r.owner_sub}:${r.assignment_id}`),
  )
  for (const task of dueList) {
    if (task.due_day >= today) continue // ainda não venceu
    for (const [sub, item] of bySub) {
      if (classOf.get(sub)?.id !== task.class_id) continue
      if (!donePairs.has(`${sub}:${task.id}`)) item.late += 1
    }
  }

  const items = [...bySub.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  const totals: MonthlyReportTotals = { students: items.length, days: 0, minutes: 0, challenges: 0, correct: 0, total: 0, books: 0, mockBest: null, done: 0, late: 0 }
  for (const item of items) {
    totals.days += item.days
    totals.minutes += item.minutes
    totals.challenges += item.challenges
    totals.correct += item.correct
    totals.total += item.total
    totals.books += item.books
    totals.done += item.done
    totals.late += item.late
    if (item.mockBest !== null) totals.mockBest = totals.mockBest === null ? item.mockBest : Math.max(totals.mockBest, item.mockBest)
  }
  return privateJson(c, { month, items, totals } satisfies MonthlyReport)
})

// --- Tarefas: o professor atribui uma atividade a uma turma (com prazo). ---

/** Relatório agregado da escola para a coordenação: só NÚMEROS (nunca nome
 *  de aluno) de todas as turmas com o mesmo nome de escola — turmas, alunos,
 *  quem estudou nos últimos 7 dias, tarefas criadas/concluídas e domínio
 *  médio de cartões. É o que a reunião da coordenação pergunta. */
teacher.get('/school', async (c) => {
  const db = c.get('db')
  const school = (c.req.query('school') ?? '').trim().slice(0, 120)
  if (!school) return c.json({ error: 'bad_request', message: 'Escolha uma escola.' }, 400)

  const classes = await db
    .prepare(`SELECT id, class_name FROM classes WHERE school_name = ? ORDER BY class_name`)
    .bind(school)
    .all<{ id: string; class_name: string }>()
  if (classes.results.length === 0) return c.json({ error: 'not_found', message: 'Nenhuma turma cadastrada com esta escola.' }, 404)

  const classIds = classes.results.map((row) => row.id)
  const cph = placeholders(classIds.length)
  const since = now() - 7 * 86_400_000
  const [membersRes, tasksRes, doneRes] = await db.batch([
    db.prepare(`SELECT class_id, owner_sub FROM class_members WHERE class_id IN (${cph})`).bind(...classIds),
    db.prepare(`SELECT id, class_id FROM assignments WHERE class_id IN (${cph})`).bind(...classIds),
    db
      .prepare(
        `SELECT a.class_id AS class_id, d.owner_sub AS owner_sub, d.assignment_id AS assignment_id
           FROM assignment_done d JOIN assignments a ON a.id = d.assignment_id
          WHERE a.class_id IN (${cph})`,
      )
      .bind(...classIds),
  ])

  const subsByClass = new Map<string, Set<string>>()
  for (const row of classes.results) subsByClass.set(row.id, new Set())
  for (const row of membersRes.results as { class_id: string; owner_sub: string }[]) {
    subsByClass.get(row.class_id)?.add(row.owner_sub)
  }
  const subs = [...new Set([...subsByClass.values()].flatMap((set) => [...set]))]

  // Atividade da semana + domínio: uma consulta por métrica, só quando tem aluno.
  const active = new Set<string>()
  let mastery = 0
  if (subs.length > 0) {
    const sph = placeholders(subs.length)
    const [activeRes, masteryRes] = await db.batch([
      db
        .prepare(
          `SELECT owner_sub FROM (
             SELECT owner_sub, created_at AS t FROM sessions WHERE owner_sub IN (${sph}) AND created_at >= ?
             UNION ALL SELECT owner_sub, created_at FROM activity_scores WHERE owner_sub IN (${sph}) AND created_at >= ?
             UNION ALL SELECT owner_sub, created_at FROM play_logs WHERE owner_sub IN (${sph}) AND created_at >= ?
             UNION ALL SELECT owner_sub, created_at FROM mock_scores WHERE owner_sub IN (${sph}) AND created_at >= ?
             UNION ALL SELECT owner_sub, created_at FROM essays WHERE owner_sub IN (${sph}) AND created_at >= ?
           ) GROUP BY owner_sub`,
        )
        .bind(...subs, since, ...subs, since, ...subs, since, ...subs, since, ...subs, since),
      db.prepare(`SELECT COALESCE(AVG(mastery), 0) AS m FROM card_progress WHERE owner_sub IN (${sph})`).bind(...subs),
    ])
    for (const row of activeRes.results as { owner_sub: string }[]) active.add(row.owner_sub)
    mastery = Math.round(Number((masteryRes.results[0] as { m: number } | undefined)?.m ?? 0))
  }

  const assignments = tasksRes.results as { id: string; class_id: string }[]
  const doneRows = doneRes.results as { class_id: string; owner_sub: string; assignment_id: string }[]
  const items = classes.results.map((row) => {
    const classSubs = subsByClass.get(row.id) ?? new Set<string>()
    const classAssignments = assignments.filter((a) => a.class_id === row.id)
    const doneIds = new Set(doneRows.filter((d) => d.class_id === row.id).map((d) => `${d.assignment_id}:${d.owner_sub}`))
    return {
      id: row.id,
      name: row.class_name,
      students: classSubs.size,
      activeWeek: [...classSubs].filter((sub) => active.has(sub)).length,
      assignments: classAssignments.length,
      // Concluídas no máximo uma por aluno por tarefa.
      assignmentsDone: doneIds.size,
    }
  })
  const totals = {
    classes: items.length,
    students: subs.length,
    activeWeek: active.size,
    assignments: assignments.length,
    assignmentsDone: new Set(doneRows.map((d) => `${d.assignment_id}:${d.owner_sub}`)).size,
    mastery,
  }
  return privateJson(c, { school, items, totals, generatedAt: now() })
})

teacher.get('/assignments', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const classes = await db.prepare(`SELECT id, class_name FROM classes WHERE owner_sub = ?`).bind(owner).all<{ id: string; class_name: string }>()
  if (classes.results.length === 0) return privateJson(c, { items: [] as Assignment[] })
  const ph = placeholders(classes.results.length)
  const ids = classes.results.map((r) => r.id)
  const [rows, memberRows, doneRows] = await db.batch([
    db.prepare(`SELECT a.*, c.class_name FROM assignments a JOIN classes c ON c.id = a.class_id WHERE a.class_id IN (${ph}) ORDER BY a.created_at DESC LIMIT 30`).bind(...ids),
    db.prepare(`SELECT class_id, owner_sub FROM class_members WHERE class_id IN (${ph})`).bind(...ids),
    db.prepare(`SELECT d.assignment_id, d.owner_sub FROM assignment_done d JOIN assignments a ON a.id = d.assignment_id WHERE a.class_id IN (${ph})`).bind(...ids),
  ])
  const membersBy = new Map<string, Set<string>>()
  for (const r of memberRows.results as { class_id: string; owner_sub: string }[]) {
    if (!membersBy.has(r.class_id)) membersBy.set(r.class_id, new Set())
    membersBy.get(r.class_id)!.add(r.owner_sub)
  }
  const doneSet = new Set((doneRows.results as { assignment_id: string; owner_sub: string }[]).map((r) => `${r.assignment_id}:${r.owner_sub}`))
  const today = todayKey()
  const items: Assignment[] = (rows.results as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    className: (r.class_name as string) ?? '',
    title: r.title as string,
    note: (r.note as string) ?? '',
    dueDay: (r.due_day as string | null) ?? null,
    createdAt: Number(r.created_at),
    done: false,
    // O professor vê o prazo da turma: vencida ou ainda aberta.
    status: assignmentStatus(false, (r.due_day as string | null) ?? null, today),
    doneCount: [...(membersBy.get(r.class_id as string) ?? [])].filter((sub) => doneSet.has(`${r.id}:${sub}`)).length,
    memberCount: membersBy.get(r.class_id as string)?.size ?? 0,
  }))
  return privateJson(c, { items })
})

teacher.post('/assignments', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ classId?: unknown; title?: unknown; note?: unknown; dueDay?: unknown }>().catch(() => ({}) as Record<string, unknown>)
  const classId = typeof input.classId === 'string' ? input.classId : ''
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 120) : ''
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 400) : ''
  const dueDay = typeof input.dueDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.dueDay) ? input.dueDay : null
  if (!title) return c.json({ error: 'bad_request', message: 'Dê um título à tarefa.' }, 400)
  const klass = await db.prepare(`SELECT id FROM classes WHERE id = ? AND owner_sub = ?`).bind(classId, owner).first()
  if (!klass) return c.json({ error: 'not_found', message: 'Turma não encontrada.' }, 404)
  await db
    .prepare(`INSERT INTO assignments (id, teacher_sub, class_id, title, note, due_day, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(id(), owner, classId, title, note, dueDay, now())
    .run()
  return privateJson(c, { ok: true }, 201)
})

teacher.delete('/assignments/:id', async (c) => {
  const db = c.get('db')
  const assignmentId = c.req.param('id')
  const owned = await db.prepare(`SELECT id FROM assignments WHERE id = ? AND teacher_sub = ?`).bind(assignmentId, c.get('user').sub).first()
  if (!owned) return c.json({ error: 'not_found', message: 'Tarefa não encontrada.' }, 404)
  await db.batch([
    db.prepare(`DELETE FROM assignment_done WHERE assignment_id = ?`).bind(assignmentId),
    db.prepare(`DELETE FROM assignments WHERE id = ?`).bind(assignmentId),
  ])
  return privateJson(c, { ok: true })
})

/** Detalhe de um aluno: progresso + perfil de estudo. Nada de e-mail,
 *  matrícula, chat, pontos ou configurações — só o que orienta a aula. */
teacher.get('/students/:sub', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const sub = c.req.param('sub')
  const { subs, classOf } = await linkedStudents(db, owner)
  if (!subs.includes(sub)) return c.json({ error: 'not_found', message: 'Aluno não vinculado à sua turma.' }, 404)

  const [userRow, profileRow, interestRows, difficultyRows, totals, mastered, cards, challenges, extras, goals, dayRows, weekRows, noteRow, ...seenResults] = await db.batch([
    db.prepare(`SELECT display_name FROM users WHERE owner_sub = ?`).bind(sub),
    db.prepare(`SELECT schoolYear FROM profile WHERE owner_sub = ?`).bind(sub),
    db.prepare(`SELECT interest FROM interests WHERE owner_sub = ? ORDER BY created_at`).bind(sub),
    db.prepare(`SELECT subject FROM difficulties WHERE owner_sub = ? ORDER BY created_at`).bind(sub),
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(duration_ms), 0) AS ms FROM sessions WHERE owner_sub = ?`).bind(sub),
    db.prepare(`SELECT COUNT(*) AS n FROM card_progress WHERE owner_sub = ? AND mastery >= 80`).bind(sub),
    db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE owner_sub = ?`).bind(sub),
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(correct), 0) AS c, COALESCE(SUM(total), 0) AS t FROM activity_scores WHERE owner_sub = ?`).bind(sub),
    db.prepare(`SELECT COUNT(*) AS n FROM extra_scores WHERE owner_sub = ?`).bind(sub),
    db.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN completed THEN 1 ELSE 0 END), 0) AS done FROM goals WHERE owner_sub = ?`).bind(sub),
    activityDayRows(db, [sub]),
    activityDayRows(db, [sub], last7()),
    db.prepare(`SELECT note FROM student_notes WHERE teacher_sub = ? AND owner_sub = ?`).bind(owner, sub),
    ...lastSeenRows(db, [sub]),
  ])

  // A tela segue a mesma janela de 7 dias da lista; `dayRows` (sem janela)
  // continua alimentando a sequência, que é de todo o tempo.
  const track = (await followUp(db, new Map([[sub, classOf.get(sub)!]]), weekRows.results as { owner_sub: string; day: string }[], todayKey())).get(sub)!
  const schoolYearRaw = (profileRow.results[0] as { schoolYear: string | null } | undefined)?.schoolYear ?? null
  const schoolYear = ((SCHOOL_YEARS as readonly { id: string }[]).some((y) => y.id === schoolYearRaw) ? schoolYearRaw : null) as SchoolYear | null
  const challengeRow = (challenges.results[0] as { n: number; c: number; t: number } | undefined) ?? { n: 0, c: 0, t: 0 }
  const goalRow = (goals.results[0] as { total: number; done: number } | undefined) ?? { total: 0, done: 0 }
  const days = new Set((dayRows.results as { day: string }[]).map((r) => r.day))

  const body: ClassStudentDetail = {
    sub,
    name: (userRow.results[0] as { display_name: string | null } | undefined)?.display_name?.trim() || 'Aluno',
    streak: (await streakWithShield(db, sub, days)).current,
    sessions: Number((totals.results[0] as { n: number } | undefined)?.n ?? 0),
    minutes: Math.round(Number((totals.results[0] as { ms: number } | undefined)?.ms ?? 0) / 60_000),
    activities: {
      challenges: Number(challengeRow.n),
      correct: Number(challengeRow.c),
      total: Number(challengeRow.t),
      extras: Number((extras.results[0] as { n: number } | undefined)?.n ?? 0),
    },
    cardsMastered: Number((mastered.results[0] as { n: number } | undefined)?.n ?? 0),
    cardsTotal: Number((cards.results[0] as { n: number } | undefined)?.n ?? 0),
    goals: { done: Number(goalRow.done), total: Number(goalRow.total) },
    schoolYear,
    interests: (interestRows.results as { interest: string }[]).map((r) => r.interest),
    difficulties: (difficultyRows.results as { subject: string }[]).map((r) => r.subject),
    lastSeenAt: seenFrom(seenResults).get(sub) ?? null,
    days: track.days,
    books: { days: track.booksDays, last: track.booksLast },
    mock: track.mockAttempts > 0 ? { best: track.mockBest ?? 0, last: track.mockLast ?? 0, attempts: track.mockAttempts } : null,
    assignments: { ...taskCounts(track.tasks), list: track.tasks },
    note: (noteRow.results[0] as { note: string } | undefined)?.note ?? '',
  }
  return privateJson(c, { student: body })
})

/** Anotação particular do professor sobre o aluno — some quando apagada. */
teacher.put('/students/:sub/note', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const sub = c.req.param('sub')
  const { subs } = await linkedStudents(db, owner)
  if (!subs.includes(sub)) return c.json({ error: 'not_found', message: 'Aluno não vinculado à sua turma.' }, 404)
  const body = await c.req.json<{ note?: unknown }>().catch(() => ({ note: undefined }))
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : ''
  if (note) {
    await db
      .prepare(
        `INSERT INTO student_notes (teacher_sub, owner_sub, note, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(teacher_sub, owner_sub) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at`,
      )
      .bind(owner, sub, note, now())
      .run()
  } else {
    await db.prepare(`DELETE FROM student_notes WHERE teacher_sub = ? AND owner_sub = ?`).bind(owner, sub).run()
  }
  return privateJson(c, { ok: true, note })
})
