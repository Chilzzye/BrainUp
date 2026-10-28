import { Hono } from 'hono'

import { privateJson } from '../auth'
import { AI_NOT_CONFIGURED, callModel, hasAi } from '../aiClient'
import { id, now, streakWithShield } from '../db'
import type { AppContext } from '../env'
import { profileLines } from '../profile'
import { parseQuestions } from './activities'
import { providerMessage } from './ai'
import { assignmentStatus, SUBJECTS, type Assignment, type EssayFeedback, type FamilyWeek, type MissionsDay, type MockAttempt, type RankingBoard } from '../../shared/types'

export const study = new Hono<AppContext>()

/** Day key in Brazil time — same midnight as the daily challenge. */
const dayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

/** Start of the current week (Monday, America/Sao_Paulo) as a YYYY-MM-DD key. */
function weekStart(): string {
  const nowDate = new Date()
  const day = (nowDate.getDay() + 6) % 7 // Mon = 0
  const monday = new Date(nowDate)
  monday.setDate(monday.getDate() - day)
  return monday.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
}

/* ------------------------------- Missões diárias ------------------------------- */

/**
 * Missões do dia: progresso calculado no servidor a partir da atividade real
 * (desafio, sessão e revisão de cartões) + uma missão semanal. Os pontos são
 * resgatados UMA vez, via reward_awards (achievement_id = mission-<id>).
 */
async function missionState(db: D1Database, owner: string): Promise<MissionsDay> {
  const day = dayKey()
  const week = weekStart()
  const [challenge, sessions, reviewed, weekDays, claimed] = await db.batch([
    db.prepare(`SELECT 1 AS ok FROM activity_scores WHERE owner_sub = ? AND day = ?`).bind(owner, day),
    db.prepare(`SELECT COUNT(*) AS n FROM sessions WHERE owner_sub = ? AND date(created_at / 1000, 'unixepoch') = ?`).bind(owner, day),
    db.prepare(`SELECT COUNT(DISTINCT card_id) AS n FROM card_progress WHERE owner_sub = ? AND last_seen IS NOT NULL AND date(last_seen / 1000, 'unixepoch') = ?`).bind(owner, day),
    db.prepare(
      `SELECT COUNT(DISTINCT day) AS n FROM (
         SELECT day FROM activity_scores WHERE owner_sub = ? AND day >= ?
         UNION SELECT date(created_at / 1000, 'unixepoch') AS day FROM sessions WHERE owner_sub = ? AND created_at >= ?
       )`,
    ).bind(owner, week, owner, Date.parse(`${week}T00:00:00-03:00`) || now()),
    db.prepare(`SELECT achievement_id FROM reward_awards WHERE owner_sub = ? AND achievement_id LIKE 'mission-%'`).bind(owner),
  ])
  const claimedSet = new Set((claimed.results as { achievement_id: string }[]).map((r) => r.achievement_id))
  const defs = [
    { id: 'challenge', title: 'Complete o desafio do dia', emoji: '🎯', points: 5, target: 1, value: challenge.results.length ? 1 : 0, weekly: false },
    { id: 'session', title: 'Faça uma sessão de estudo', emoji: '📚', points: 5, target: 1, value: Math.min(1, Number((sessions.results[0] as { n: number }).n)), weekly: false },
    { id: 'review', title: 'Revise 5 cartões hoje', emoji: '🃏', points: 5, target: 5, value: Math.min(5, Number((reviewed.results[0] as { n: number }).n)), weekly: false },
    { id: 'week', title: 'Estude 4 dias nesta semana', emoji: '📅', points: 15, target: 4, value: Math.min(4, Number((weekDays.results[0] as { n: number }).n)), weekly: true },
  ]
  return {
    day,
    missions: defs.map((def) => {
      const key = `mission-${def.weekly ? week : day}-${def.id}`
      return { id: key, title: def.title, emoji: def.emoji, points: def.points, value: def.value, target: def.target, done: def.value >= def.target, claimed: claimedSet.has(key), weekly: def.weekly }
    }),
  }
}

/** Today's missions (daily + weekly), with progress and claim state. */
study.get('/missions', async (c) => privateJson(c, await missionState(c.get('db'), c.get('user').sub)))

/** Claim a finished mission's points exactly once (server rechecks progress). */
study.post('/missions/claim', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ missionId?: unknown }>().catch(() => ({}) as { missionId?: unknown })
  const missionId = typeof input.missionId === 'string' ? input.missionId : ''
  if (!/^mission-\d{4}-\d{2}-\d{2}-(challenge|session|review|week)$/.test(missionId)) {
    return c.json({ error: 'bad_request', message: 'Missão inválida.' }, 400)
  }
  const state = await missionState(db, owner)
  const mission = state.missions.find((m) => m.id === missionId)
  if (!mission) return c.json({ error: 'not_found', message: 'Missão não encontrada.' }, 404)
  if (!mission.done) return c.json({ error: 'not_done', message: 'Conclua a missão antes de resgatar.' }, 403)
  if (mission.claimed) return c.json({ error: 'already_claimed', message: 'Pontos já resgatados.' }, 400)
  await db
    .prepare(`INSERT OR IGNORE INTO reward_awards (owner_sub, achievement_id, points, created_at) VALUES (?, ?, ?, ?)`)
    .bind(owner, missionId, mission.points, now())
    .run()
  return privateJson(c, { ok: true, points: mission.points })
})

/* --------------------------------- Simulado --------------------------------- */

const MOCK_SYSTEM = [
  'Você monta um SIMULADO no estilo Enem (múltipla escolha, 4 alternativas) para estudantes da escola brasileira (BNCC).',
  'Formato: SOMENTE JSON no formato {"questions":[{"kind":"mc","subject":"...","prompt":"...","options":["a","b","c","d"],"answer":0,"explanation":"..."}]}',
  'Regras das 10 perguntas:',
  '- Todas kind "mc", exatamente 4 alternativas curtas (uma correta); "answer" é o índice (0-based).',
  '- Enunciados que exigem interpretação (dados, textos, cenários) como no Enem.',
  '- "explanation" obrigatória, no máximo 15 palavras; alternativas de no máximo 12 palavras.',
  '- "subject" é uma das matérias permitidas no perfil; priorize as de dificuldade e o ano do aluno.',
  '- Dificuldade adequada ao ano escolar; português do Brasil; nada de markdown ou comentários.',
].join('\n')

/** Teto diário de simulados montados pela IA (o do dia já entra na conta). */
const MOCK_DAILY_LIMIT = 6

/** Chave de cache estável de um foco de simulado (assunto/conteúdo). */
const mockSlug = (value: string) => {
  const slug = value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return slug || 'foco'
}

/** Today's mock exam (10 questions, cached per day) + recent attempts.
 *  Aceita ?subject=&topic= para o aluno escolher matéria e conteúdo: cada
 *  combinação é guardada por dia, então repetir não custa chamada de IA. */
study.get('/mock', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const day = dayKey()

  const subjectRaw = c.req.query('subject') ?? ''
  const topicRaw = (c.req.query('topic') ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)
  const subject = (SUBJECTS as readonly string[]).includes(subjectRaw) ? subjectRaw : null
  const topic = topicRaw.length >= 2 ? topicRaw : null
  const focus = { subject, topic }
  const cacheDay =
    subject || topic ? `mock-${day}-${[subject ?? '', topic ?? ''].filter(Boolean).map(mockSlug).join('-')}` : `mock-${day}`

  const [cached, attempts, generated] = await db.batch([
    db.prepare(`SELECT questions FROM activities WHERE owner_sub = ? AND day = ?`).bind(owner, cacheDay),
    db.prepare(`SELECT day, correct, total, subject, topic, created_at FROM mock_scores WHERE owner_sub = ? ORDER BY created_at DESC LIMIT 10`).bind(owner),
    db.prepare(`SELECT COUNT(*) AS n FROM activities WHERE owner_sub = ? AND day LIKE ?`).bind(owner, `mock-${day}%`),
  ])
  const list: MockAttempt[] = (
    attempts.results as { day: string; correct: number; total: number; subject: string | null; topic: string | null; created_at: number }[]
  ).map((r) => ({
    day: r.day,
    correct: Number(r.correct),
    total: Number(r.total),
    subject: r.subject ?? null,
    topic: r.topic ?? null,
    createdAt: Number(r.created_at),
  }))
  const row = cached.results[0] as { questions: string } | undefined
  if (row) return privateJson(c, { day, questions: JSON.parse(row.questions) as unknown, attempts: list, focus })

  const key = c.env.AI_API_KEY ?? c.env.BRAINUP
  if (!hasAi(c.env)) return c.json({ error: 'ai_not_configured', message: AI_NOT_CONFIGURED }, 503)

  // Monte outro foco hoje = outra chamada de IA; um teto evita esgotar a cota.
  const made = Number((generated.results[0] as { n: number } | undefined)?.n ?? 0)
  if (made >= MOCK_DAILY_LIMIT) {
    return c.json(
      { error: 'mock_limit', message: `Você já montou ${MOCK_DAILY_LIMIT} simulados hoje. Amanhã tem um novo — dá para revisar as tentativas abaixo.` },
      429,
    )
  }

  const lines = await profileLines(db, owner)
  const focusLine =
    subject || topic
      ? `Foco pedido pelo aluno: ${subject ? `somente a matéria ${subject}` : 'qualquer matéria'}${topic ? `, conteúdo específico "${topic}"` : ''}. As 10 perguntas devem ser todas desse foco, no nível do ano dele.`
      : ''
  const result = await callModel(
    c.env,
    key,
    { temperature: 0.6, max_tokens: 5000, messages: [{ role: 'system', content: MOCK_SYSTEM }, { role: 'user', content: [...lines, focusLine].filter(Boolean).join('\n') }] },
    35_000,
  )
  if (!result.ok) return c.json({ error: 'ai_failed', message: providerMessage(result) }, 502)
  const questions = parseQuestions(result.data?.choices?.[0]?.message?.content ?? '')
  if (questions.length < 6) {
    console.error('mock: parse falhou', JSON.stringify((result.data?.choices?.[0]?.message?.content ?? '').slice(0, 400)))
    return c.json({ error: 'ai_failed', message: 'A IA não conseguiu montar o simulado. Tente de novo em instantes.' }, 502)
  }
  await db.prepare(`INSERT OR IGNORE INTO activities (owner_sub, day, questions, created_at) VALUES (?, ?, ?, ?)`).bind(owner, cacheDay, JSON.stringify(questions), now()).run()
  return privateJson(c, { day, questions, attempts: list, focus })
})

/** Record a finished mock attempt (practice log — never lowers anything). */
study.post('/mock/score', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req
    .json<{ correct?: unknown; total?: unknown; subject?: unknown; topic?: unknown }>()
    .catch(() => ({}) as { correct?: unknown; total?: unknown; subject?: unknown; topic?: unknown })
  const total = Number(input.total)
  const correct = Number(input.correct)
  if (!Number.isInteger(total) || total < 1 || total > 60 || !Number.isInteger(correct) || correct < 0 || correct > total) {
    return c.json({ error: 'bad_request', message: 'Placar inválido.' }, 400)
  }
  // Foco do simulado montado: mesma validação do GET, para o histórico não
  // registrar matéria/conteúdo que o servidor nunca aceitaria.
  const subject = typeof input.subject === 'string' && (SUBJECTS as readonly string[]).includes(input.subject) ? input.subject : null
  const topicRaw = typeof input.topic === 'string' ? input.topic.trim().replace(/\s+/g, ' ').slice(0, 60) : ''
  const topic = topicRaw.length >= 2 ? topicRaw : null
  await db
    .prepare(`INSERT INTO mock_scores (id, owner_sub, day, correct, total, subject, topic, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id(), owner, dayKey(), correct, total, subject, topic, now())
    .run()
  return privateJson(c, { ok: true }, 201)
})

/* --------------------------------- Redação --------------------------------- */

const ESSAY_SYSTEM = [
  'Você corrige redações de estudantes da escola brasileira no padrão Enem: 5 competências, cada uma de 0 a 200 pontos (total 0–1000).',
  'Competências: 1 domínio da norma culta; 2 compreensão do tema e estrutura; 3 seleção e organização de argumentos; 4 coesão; 5 proposta de intervenção (apenas dissertativo-argumentativo).',
  'Para séries do Fundamental, avalie no nível da idade (não exija proposta de intervenção formal se o gênero for outro) e explique com clareza.',
  'Responda SOMENTE com JSON: {"competences":[{"name":"...","score":0,"comment":"..."}],"overall":"frase curta com o desempenho","improvement":["dica 1","dica 2"]}',
  'Scores inteiros de 0 a 200; comments de no máximo 25 palavras, em pt-BR, acolhedores e concretos; exatamente 5 competências.',
].join('\n')

/** Correct one essay: ENEM-style scoring + concrete improvement tips. */
study.post('/essay', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  if (!hasAi(c.env)) return c.json({ error: 'ai_not_configured', message: AI_NOT_CONFIGURED }, 503)
  const input = await c.req.json<{ theme?: unknown; text?: unknown }>().catch(() => ({}) as { theme?: unknown; text?: unknown })
  const theme = typeof input.theme === 'string' ? input.theme.trim().slice(0, 160) : ''
  const text = typeof input.text === 'string' ? input.text.trim().slice(0, 8000) : ''
  if (text.length < 120) return c.json({ error: 'bad_request', message: 'Escreva pelo menos um parágrafo (mínimo 120 letras) para a correção.' }, 400)

  const lines = await profileLines(db, owner)
  const result = await callModel(
    c.env,
    c.env.AI_API_KEY ?? c.env.BRAINUP,
    {
      temperature: 0.3,
      max_tokens: 2200,
      messages: [
        { role: 'system', content: ESSAY_SYSTEM },
        { role: 'user', content: [`Tema: ${theme || '(livre)'}`, ...lines, 'Redação:', '"""', text, '"""'].join('\n') },
      ],
    },
    35_000,
  )
  if (!result.ok) return c.json({ error: 'ai_failed', message: providerMessage(result) }, 502)
  const content = result.data?.choices?.[0]?.message?.content ?? ''
  const stripped = content.replace(/```(?:json)?/gi, '').trim()
  const start = stripped.indexOf('{')
  const end = stripped.lastIndexOf('}')
  let parsed: unknown = null
  if (start !== -1 && end > start) {
    try {
      parsed = JSON.parse(stripped.slice(start, end + 1))
    } catch {
      parsed = null
    }
  }
  const raw = (parsed ?? {}) as { competences?: unknown; overall?: unknown; improvement?: unknown }
  const competences = (Array.isArray(raw.competences) ? raw.competences : [])
    .map((item) => {
      const entry = (item ?? {}) as { name?: unknown; score?: unknown; comment?: unknown }
      const score = Number(entry.score)
      return {
        name: typeof entry.name === 'string' ? entry.name.trim().slice(0, 60) : '',
        score: Number.isFinite(score) ? Math.max(0, Math.min(200, Math.round(score))) : 0,
        comment: typeof entry.comment === 'string' ? entry.comment.trim().slice(0, 300) : '',
      }
    })
    .filter((entry) => entry.name)
    .slice(0, 5)
  if (competences.length < 3) {
    console.error('essay: parse falhou', JSON.stringify(content.slice(0, 400)))
    return c.json({ error: 'ai_failed', message: 'A IA não conseguiu corrigir esta redação. Tente de novo em instantes.' }, 502)
  }
  const feedback: EssayFeedback = {
    competences,
    total: competences.reduce((sum, entry) => sum + entry.score, 0),
    overall: typeof raw.overall === 'string' ? raw.overall.trim().slice(0, 400) : '',
    improvement: Array.isArray(raw.improvement)
      ? raw.improvement.filter((t): t is string => typeof t === 'string' && Boolean(t.trim())).map((t) => t.trim().slice(0, 200)).slice(0, 5)
      : [],
  }
  await db.prepare(`INSERT INTO essays (id, owner_sub, theme, score, created_at) VALUES (?, ?, ?, ?, ?)`).bind(id(), owner, theme || 'Tema livre', feedback.total, now()).run()
  return privateJson(c, { feedback })
})

/** Past corrections, newest first (theme + total score only). */
study.get('/essay/history', async (c) => {
  const rows = await c
    .get('db')
    .prepare(`SELECT id, theme, score, created_at FROM essays WHERE owner_sub = ? ORDER BY created_at DESC LIMIT 10`)
    .bind(c.get('user').sub)
    .all<{ id: string; theme: string; score: number; created_at: number }>()
  return privateJson(c, { items: rows.results.map((r) => ({ id: r.id, theme: r.theme, score: Number(r.score), createdAt: Number(r.created_at) })) })
})

/* --------------------------------- Ranking --------------------------------- */

/** Sessions + streak of the last 7 days for a set of owners (one query each). */
async function weekActivity(db: D1Database, subs: string[]): Promise<Map<string, { sessions: number; minutes: number; streak: number }>> {
  const out = new Map<string, { sessions: number; minutes: number; streak: number }>()
  if (subs.length === 0) return out
  const ph = subs.map(() => '?').join(',')
  const since = now() - 7 * 86_400_000
  const [weekRows, dayRows] = await db.batch([
    db.prepare(`SELECT owner_sub, COUNT(*) AS n, COALESCE(SUM(duration_ms), 0) AS ms FROM sessions WHERE owner_sub IN (${ph}) AND created_at >= ? GROUP BY owner_sub`).bind(...subs, since),
    db.prepare(
      `SELECT owner_sub, day FROM activity_scores WHERE owner_sub IN (${ph})
       UNION SELECT owner_sub, date(created_at / 1000, 'unixepoch') AS day FROM sessions WHERE owner_sub IN (${ph})`,
    ).bind(...subs, ...subs),
  ])
  const daysBy = new Map<string, Set<string>>()
  for (const row of dayRows.results as { owner_sub: string; day: string }[]) {
    if (!daysBy.has(row.owner_sub)) daysBy.set(row.owner_sub, new Set())
    daysBy.get(row.owner_sub)!.add(row.day)
  }
  for (const row of weekRows.results as { owner_sub: string; n: number; ms: number }[]) {
    out.set(row.owner_sub, { sessions: Number(row.n), minutes: Math.round(Number(row.ms) / 60_000), streak: 0 })
  }
  for (const sub of subs) {
    const base = out.get(sub) ?? { sessions: 0, minutes: 0, streak: 0 }
    base.streak = (await streakWithShield(db, sub, daysBy.get(sub) ?? new Set())).current
    out.set(sub, base)
  }
  return out
}

/** Class or global ranking over the last 7 days. Class shows real names
 *  (members only); the global board is anonymized — no identity crosses. */
study.get('/ranking', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const scope = c.req.query('scope') === 'global' ? 'global' : 'class'

  if (scope === 'class') {
    const mine = await db.prepare(`SELECT class_id FROM class_members WHERE owner_sub = ?`).bind(owner).all<{ class_id: string }>()
    const classIds = mine.results.map((r) => r.class_id)
    if (classIds.length === 0) return privateJson(c, { scope, entries: [], total: 0 } satisfies RankingBoard)
    const ph = classIds.map(() => '?').join(',')
    const memberRows = await db.prepare(`SELECT DISTINCT owner_sub FROM class_members WHERE class_id IN (${ph})`).bind(...classIds).all<{ owner_sub: string }>()
    const subs = memberRows.results.map((r) => r.owner_sub).slice(0, 200)
    const names = await db.prepare(`SELECT owner_sub, display_name FROM users WHERE owner_sub IN (${subs.map(() => '?').join(',')})`).bind(...subs).all<{ owner_sub: string; display_name: string | null }>()
    const nameBy = new Map(names.results.map((r) => [r.owner_sub, r.display_name?.trim() || 'Aluno']))
    const activity = await weekActivity(db, subs)
    const entries = subs
      .map((sub) => ({
        key: sub,
        name: sub === owner ? 'Você' : nameBy.get(sub) ?? 'Aluno',
        sessions: activity.get(sub)?.sessions ?? 0,
        streak: activity.get(sub)?.streak ?? 0,
        minutes: activity.get(sub)?.minutes ?? 0,
        you: sub === owner,
      }))
      .sort((a, b) => b.sessions - a.sessions || b.streak - a.streak || a.name.localeCompare(b.name, 'pt-BR'))
      .slice(0, 30)
    return privateJson(c, { scope, entries, total: subs.length } satisfies RankingBoard)
  }

  // Global: everyone with activity this week, identity hidden behind a stable
  // anonymous label; the viewer only ever sees "Você" for themselves.
  const studentRows = await db.prepare(`SELECT owner_sub FROM profile WHERE role = 'student' LIMIT 2000`).all<{ owner_sub: string }>()
  const all = studentRows.results.map((r) => r.owner_sub)
  const activity = await weekActivity(db, all)
  const label = (sub: string) => {
    if (sub === owner) return 'Você'
    let h = 0
    for (const ch of sub) h = (h * 31 + ch.charCodeAt(0)) % 10000
    return `Estudante #${String(h).padStart(4, '0')}`
  }
  const entries = all
    .map((sub) => ({
      key: sub,
      name: label(sub),
      sessions: activity.get(sub)?.sessions ?? 0,
      streak: activity.get(sub)?.streak ?? 0,
      minutes: activity.get(sub)?.minutes ?? 0,
      you: sub === owner,
    }))
    .filter((entry) => entry.sessions > 0)
    .sort((a, b) => b.sessions - a.sessions || b.streak - a.streak)
    .slice(0, 30)
  return privateJson(c, { scope, entries, total: all.length } satisfies RankingBoard)
})

/* --------------------------- Tarefas (lado do aluno) --------------------------- */

/** Tarefas das turmas do aluno, com estado de feito — o mesmo que a área do
 *  responsável mostra por lá (extraído para reuso). */
export async function assignmentsFor(db: D1Database, owner: string): Promise<Assignment[]> {
  const rows = await db
    .prepare(
      `SELECT a.id, a.title, a.note, a.due_day, a.created_at, c.class_name,
              (SELECT COUNT(*) FROM class_members m WHERE m.class_id = a.class_id) AS members,
              (SELECT COUNT(*) FROM assignment_done d WHERE d.assignment_id = a.id) AS dones,
              (SELECT 1 FROM assignment_done d WHERE d.assignment_id = a.id AND d.owner_sub = ?) AS mine
       FROM assignments a JOIN class_members m ON m.class_id = a.class_id JOIN classes c ON c.id = a.class_id
       WHERE m.owner_sub = ? ORDER BY a.created_at DESC LIMIT 20`,
    )
    .bind(owner, owner)
    .all<Record<string, unknown>>()
  return rows.results.map((r) => ({
    id: r.id as string,
    className: (r.class_name as string) ?? '',
    title: r.title as string,
    note: (r.note as string) ?? '',
    dueDay: (r.due_day as string | null) ?? null,
    createdAt: Number(r.created_at),
    done: Boolean(r.mine),
    doneCount: Number(r.dones ?? 0),
    memberCount: Number(r.members ?? 0),
    status: assignmentStatus(Boolean(r.mine), (r.due_day as string | null) ?? null, dayKey()),
  }))
}

/** Assignments for the classes this student joined, with done state. */
study.get('/assignments', async (c) => privateJson(c, { items: await assignmentsFor(c.get('db'), c.get('user').sub) }))

/** Mark an assignment as done (idempotent). */
study.post('/assignments/:id/done', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const assignmentId = c.req.param('id')
  const exists = await db.prepare(`SELECT 1 AS ok FROM assignments a JOIN class_members m ON m.class_id = a.class_id WHERE a.id = ? AND m.owner_sub = ?`).bind(assignmentId, owner).first()
  if (!exists) return c.json({ error: 'not_found', message: 'Tarefa não encontrada.' }, 404)
  await db.prepare(`INSERT OR IGNORE INTO assignment_done (assignment_id, owner_sub, done_at) VALUES (?, ?, ?)`).bind(assignmentId, owner, now()).run()
  return privateJson(c, { ok: true })
})

/* ---------------------- Resumo semanal para a família ---------------------- */

const WEEKLY_SYSTEM = [
  'Você escreve um resumo semanal de estudos para a FAMÍLIA de um aluno da escola brasileira (pais, avós ou responsáveis).',
  'Tom: acolhedor, claro, sem jargão pedagógico; 4 a 6 frases no máximo.',
  'Cite os números fornecidos (dias estudados, minutos, acertos, sequência) e termine com um incentivo concreto para a próxima semana.',
  'Português do Brasil; nada de markdown; apenas o texto corrido.',
].join('\n')

/** Números dos últimos 7 dias + texto corrido já montado (sem IA).
 *  É o que o GET devolve na leitura; o POST usa os mesmos fatos por cima. */
export async function weeklyDigest(db: D1Database, owner: string): Promise<{ facts: string; template: string; stats: FamilyWeek }> {
  const since = now() - 7 * 86_400_000
  const sinceDay = new Date(since).toISOString().slice(0, 10)
  const [sessions, challenges, mastered, days, books] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(duration_ms), 0) AS ms FROM sessions WHERE owner_sub = ? AND created_at >= ?`).bind(owner, since),
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(correct), 0) AS c, COALESCE(SUM(total), 0) AS t FROM activity_scores WHERE owner_sub = ? AND day >= ?`).bind(owner, sinceDay),
    db.prepare(`SELECT COUNT(*) AS n FROM card_progress WHERE owner_sub = ? AND mastery >= 80`).bind(owner),
    db.prepare(
      `SELECT DISTINCT date(created_at / 1000, 'unixepoch') AS day FROM sessions WHERE owner_sub = ? AND created_at >= ?
       UNION SELECT day FROM activity_scores WHERE owner_sub = ? AND day >= ?`,
    ).bind(owner, since, owner, sinceDay),
    db.prepare(`SELECT COUNT(*) AS n FROM book_picks WHERE owner_sub = ? AND day >= ?`).bind(owner, sinceDay),
  ])
  const minutes = Math.round(Number((sessions.results[0] as { ms: number }).ms) / 60_000)
  const weekDays = (days.results as { day: string }[]).length
  const challengeRow = (challenges.results[0] as { n: number; c: number; t: number }) ?? { n: 0, c: 0, t: 0 }
  const masteredCount = Number((mastered.results[0] as { n: number }).n)
  const bookDays = Number((books.results[0] as { n: number } | undefined)?.n ?? 0)
  const facts = `Semana: ${weekDays} dia(s) de estudo, ${minutes} minutos, ${challengeRow.n} desafio(s) (${challengeRow.c} de ${challengeRow.t} acertos), ${masteredCount} cartões dominados no total, ${bookDays} lista(s) de livros.`

  const template =
    `Nesta semana o(a) estudante estudou em ${weekDays} dia(s), dedicou ${minutes} minutos, ` +
    `concluiu ${challengeRow.n} desafio(s) com ${challengeRow.c} de ${challengeRow.t} acertos, já domina ${masteredCount} cartões ` +
    `e deixou ${bookDays} lista(s) de leitura na aba Livros. ` +
    `Manter pelo menos 15 minutos por dia é o suficiente para segurar a sequência na próxima semana.`
  const stats: FamilyWeek = {
    days: weekDays,
    minutes,
    challenges: Number(challengeRow.n),
    correct: Number(challengeRow.c),
    total: Number(challengeRow.t),
    books: bookDays,
    mastered: masteredCount,
  }
  return { facts, template, stats }
}

/** Resumo da semana já pronto na abertura — a família consulta sem clicar. */
study.get('/weekly', async (c) => {
  const { template, stats } = await weeklyDigest(c.get('db'), c.get('user').sub)
  return privateJson(c, { summary: template, generated: false, stats })
})

/** Weekly digest for the family: AI-written when a key exists, templated otherwise. */
study.post('/weekly', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const { facts, template, stats } = await weeklyDigest(db, owner)

  if (!hasAi(c.env)) return privateJson(c, { summary: template, generated: false, stats })
  const lines = await profileLines(db, owner)
  const result = await callModel(
    c.env,
    c.env.AI_API_KEY ?? c.env.BRAINUP,
    { temperature: 0.5, max_tokens: 500, messages: [{ role: 'system', content: WEEKLY_SYSTEM }, { role: 'user', content: [facts, ...lines].join('\n') }] },
    25_000,
  )
  const reply = result.ok ? result.data?.choices?.[0]?.message?.content?.trim() : null
  return privateJson(c, { summary: reply || template, generated: Boolean(reply), stats })
})
