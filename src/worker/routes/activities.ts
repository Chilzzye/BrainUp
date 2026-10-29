import { Hono } from 'hono'

import { AI_NOT_CONFIGURED, callModel, hasAi } from '../aiClient'
import { privateJson } from '../auth'
import { addTopicScore, id, now } from '../db'
import type { AppContext } from '../env'
import { profileLines } from '../profile'
import type { ActivityDay, ActivityQuestion, ExtraActivity } from '../../shared/types'
import { SUBJECTS, subjectsForYear } from '../../shared/types'
import { topicsFor } from '../curriculum'
import { providerMessage } from './ai'

export const activities = new Hono<AppContext>()

/** The challenge turns over at midnight in Brazil, not UTC. */
const dayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

const SYSTEM = [
  'Você monta o desafio diário de estudos do BrainUp, no estilo Duolingo, para estudantes da escola pública brasileira (BNCC).',
  'Formato: SOMENTE JSON no formato {"questions":[{"kind":"mc|tf|fill","subject":"...","topic":"...","prompt":"...","options":["a","b","c","d"],"answer":0,"explanation":"..."}]}',
  'Regras das 8 perguntas:',
  '- Pelo menos 3 com kind "mc": 4 alternativas curtas (uma correta).',
  '- Pelo menos 2 com kind "tf": options exatamente ["Verdadeiro", "Falso"], answer 0 ou 1.',
  '- As demais kind "fill": frase com lacuna "____" e 4 alternativas.',
  '- "answer" é sempre o índice (0-based) da alternativa correta, como número.',
  '- "explanation" é obrigatória: no máximo 15 palavras explicando a resposta. Seja conciso em tudo: alternativas de no máximo 10 palavras.',
  '- "subject" deve ser uma das matérias permitidas no perfil do aluno.',
  '- "topic" deve ser um dos tópicos da matéria listados no pedido (copie tal e qual); se nenhum se encaixar, use "".',
  '- Priorize as matérias em que o aluno tem dificuldade; use os interesses dele (esporte, games, arte...) como contexto dos enunciados, sem inventar fatos.',
  '- Dificuldade adequada ao ano escolar informado; português do Brasil; nada de markdown ou comentários.',
].join('\n')

/** Balance open brackets/quotes so a truncated JSON response still parses. */
function closeBalanced(body: string): string {
  const stack: string[] = []
  let inString = false
  let escaped = false
  for (const ch of body) {
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === '\\' && inString) {
      escaped = true
      continue
    }
    if (ch === '"') inString = !inString
    else if (inString) continue
    else if (ch === '{') stack.push('}')
    else if (ch === '[') stack.push(']')
    else if (ch === '}' || ch === ']') stack.pop()
  }
  return body + (inString ? '"' : '') + stack.reverse().join('')
}

/** Extract and validate the JSON defensively: fences, prose, pt-BR keys,
 *  string answers and truncated output all get a chance before giving up.
 *  Exported: the Simulado reuses the same parser (same question shape). */
export function parseQuestions(content: string): ActivityQuestion[] {
  const stripped = content.replace(/```(?:json)?/gi, '').trim()
  const braceAt = stripped.indexOf('{')
  const bracketAt = stripped.indexOf('[')
  const start = braceAt === -1 ? bracketAt : bracketAt === -1 ? braceAt : Math.min(braceAt, bracketAt)
  if (start === -1) return []
  const from = stripped.slice(start)
  let parsed: unknown
  for (const candidate of [from, closeBalanced(from.replace(/[\s,]*$/, ''))]) {
    try {
      parsed = JSON.parse(candidate)
      break
    } catch {
      /* try the next repair */
    }
  }
  if (parsed === undefined) return []
  const raw: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as { questions?: unknown }).questions)
      ? ((parsed as { questions: unknown[] }).questions)
      : []
  const out: ActivityQuestion[] = []
  for (const item of raw) {
    if (out.length >= 8) break
    const q = item as Record<string, unknown> | null
    if (!q || typeof q !== 'object') continue
    const promptRaw = q.prompt ?? q.pergunta ?? q.question ?? q.enunciado
    const prompt = typeof promptRaw === 'string' ? promptRaw.trim().slice(0, 300) : ''
    if (prompt.length < 3) continue
    const optionsRaw = (q.options ?? q.opcoes ?? q.alternativas) as unknown
    const rawOptions = Array.isArray(optionsRaw)
      ? optionsRaw.filter((o) => o !== null && o !== undefined && String(o).trim()).map((o) => String(o).trim().slice(0, 200))
      : []
    const answerRaw = q.answer ?? q.resposta ?? q.indice
    const answerNumber = typeof answerRaw === 'number' ? answerRaw : typeof answerRaw === 'string' && /^\d+$/.test(answerRaw.trim()) ? Number(answerRaw.trim()) : NaN
    const kindRaw = (q.kind ?? q.tipo) as unknown
    const kindNamed = typeof kindRaw === 'string' && ['mc', 'tf', 'fill'].includes(kindRaw.toLowerCase()) ? (kindRaw.toLowerCase() as ActivityQuestion['kind']) : null
    const looksTf = rawOptions.length === 2 && rawOptions.some((o) => /^(verdadeiro|falso|true|false)$/i.test(o))
    const kind: ActivityQuestion['kind'] = kindNamed ?? (looksTf ? 'tf' : prompt.includes('____') ? 'fill' : 'mc')
    let options: string[]
    let answer: number
    if (kind === 'tf') {
      const text = (rawOptions[answerNumber] ?? '').toLowerCase()
      if (text.includes('falso')) answer = 1
      else if (text.includes('verdadeiro')) answer = 0
      else if (answerNumber === 0 || answerNumber === 1) answer = answerNumber
      else continue
      options = ['Verdadeiro', 'Falso']
    } else {
      options = [...new Set(rawOptions)]
      if (options.length < 2 || options.length > 4) continue
      if (!Number.isInteger(answerNumber) || answerNumber < 0 || answerNumber >= options.length) continue
      answer = answerNumber
    }
    const subjectRaw = q.subject ?? q.materia
    const topicRaw = q.topic ?? q.topico
    const explanationRaw = q.explanation ?? q.explicacao ?? q.porque
    out.push({
      kind,
      subject: typeof subjectRaw === 'string' && subjectRaw.trim() ? subjectRaw.trim().slice(0, 60) : null,
      topic: typeof topicRaw === 'string' && topicRaw.trim() ? topicRaw.trim().slice(0, 60) : null,
      prompt,
      options,
      answer,
      explanation: typeof explanationRaw === 'string' && explanationRaw.trim() ? explanationRaw.trim().slice(0, 300) : null,
    })
  }
  return out
}

// Today's challenge: generated once by AI, then served from D1 all day.
// `?subject=` troca o foco: cada matéria vira um conjunto próprio por dia, com
// teto de gerações para não esgotar a cota (mesma ideia do simulado).
const CHALLENGE_FOCUS_LIMIT = 4
activities.get('/today', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const day = dayKey()
  const subjectRaw = c.req.query('subject') ?? ''
  const subject = (SUBJECTS as readonly string[]).includes(subjectRaw) ? subjectRaw : null
  // Linha de cache: `2026-10-28` (padrão) ou `2026-10-28-Matemática` (foco).
  const cacheDay = subject ? `${day}-${subject}` : day
  const [cached, scoreRow, focusedRows] = await db.batch([
    db.prepare(`SELECT questions FROM activities WHERE owner_sub = ? AND day = ?`).bind(owner, cacheDay),
    db.prepare(`SELECT correct, total FROM activity_scores WHERE owner_sub = ? AND day = ?`).bind(owner, day),
    db.prepare(`SELECT COUNT(*) AS n FROM activities WHERE owner_sub = ? AND day LIKE ?`).bind(owner, `${day}-%`),
  ])
  const score =
    scoreRow.results[0] !== undefined
      ? { correct: Number((scoreRow.results[0] as { correct: number }).correct), total: Number((scoreRow.results[0] as { total: number }).total) }
      : null
  const focus = { subject }
  const row = cached.results[0] as { questions: string } | undefined
  if (row) return privateJson(c, { day, questions: JSON.parse(row.questions) as ActivityQuestion[], score, focus } satisfies ActivityDay)

  const key = c.env.AI_API_KEY ?? c.env.BRAINUP
  if (!hasAi(c.env)) {
    return c.json({ error: 'ai_not_configured', message: AI_NOT_CONFIGURED }, 503)
  }
  const made = Number((focusedRows.results[0] as { n: number } | undefined)?.n ?? 0)
  if (subject && made >= CHALLENGE_FOCUS_LIMIT) {
    return c.json(
      { error: 'challenge_limit', message: `Você já montou ${CHALLENGE_FOCUS_LIMIT} desafios com matéria escolhida hoje. O de amanhã já vem novo — dá para refazer o de hoje.` },
      429,
    )
  }
  const lines = await profileLines(db, owner)
  const focusLine = subject ? `Foco pedido pelo aluno: somente a matéria ${subject}. As 8 perguntas devem ser todas dessa matéria, no nível do ano dele.` : ''
  // Tópicos do ano: a IA aponta de qual tópico é cada pergunta — é o que a
  // Trilha usa para mostrar o que o aluno já domina e o que falta.
  const yearRow = await db.prepare(`SELECT schoolYear FROM profile WHERE owner_sub = ?`).bind(owner).first<{ schoolYear: string | null }>()
  const year = yearRow?.schoolYear ?? null
  const topicMap = Object.fromEntries(
    subjectsForYear(year)
      .map((name) => [name, topicsFor(year ?? '', name)] as const)
      .filter(([, list]) => list.length > 0),
  )
  const topicsLine =
    Object.keys(topicMap).length > 0
      ? `Tópicos por matéria do ano do aluno (copie no campo "topic" exatamente um deles, em minúsculas; se nenhum se encaixar, use ""): ${JSON.stringify(topicMap)}`
      : ''
  const result = await callModel(
    c.env,
    key,
    { temperature: 0.7, max_tokens: 4000, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: [...lines, focusLine, topicsLine].filter(Boolean).join('\n') }] },
    35_000,
  )
  if (!result.ok) return c.json({ error: 'ai_failed', message: providerMessage(result) }, 502)
  const questions = parseQuestions(result.data?.choices?.[0]?.message?.content ?? '')
  if (questions.length < 4) {
    // Keep a short snippet for the Worker logs so a future format change is visible.
    console.error('activities: parse falhou', JSON.stringify((result.data?.choices?.[0]?.message?.content ?? '').slice(0, 400)))
    return c.json({ error: 'ai_failed', message: 'A IA não conseguiu montar o desafio de hoje. Tente de novo em instantes.' }, 502)
  }
  await db
    .prepare(`INSERT OR IGNORE INTO activities (owner_sub, day, questions, created_at) VALUES (?, ?, ?, ?)`)
    .bind(owner, cacheDay, JSON.stringify(questions), now())
    .run()
  return privateJson(c, { day, questions, score, focus } satisfies ActivityDay)
})

// Best result of the day: a later attempt can raise it, never lower it.
activities.post('/score', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ correct?: unknown; total?: unknown; items?: unknown }>().catch(() => ({}) as { correct?: unknown; total?: unknown; items?: unknown })
  const total = Number(input.total)
  const correct = Number(input.correct)
  if (!Number.isInteger(total) || total < 1 || total > 50 || !Number.isInteger(correct) || correct < 0 || correct > total) {
    return c.json({ error: 'bad_request', message: 'Placar inválido.' }, 400)
  }
  // Por questão: de qual matéria/tópico era cada uma e se acertou — alimenta
  // o mapa de progresso (Trilha). Opcional: cliente antigo continua valendo.
  const rawItems = Array.isArray(input.items) ? input.items : []
  const items = rawItems
    .slice(0, 50)
    .flatMap((raw) => {
      const item = raw as Record<string, unknown> | null
      if (!item || typeof item !== 'object') return []
      const itemSubject = typeof item.subject === 'string' && (SUBJECTS as readonly string[]).includes(item.subject) ? item.subject : ''
      const itemTopic = typeof item.topic === 'string' && item.topic.trim() ? item.topic.trim().slice(0, 60) : 'geral'
      if (!itemSubject || typeof item.ok !== 'boolean') return []
      // Detalhes da questão: só vêm nas erradas — é o que guarda o caderno
      // de erros (enunciado, opções, o que ele marcou e a resposta certa).
      const prompt = typeof item.prompt === 'string' ? item.prompt.trim().slice(0, 600) : ''
      const options = Array.isArray(item.options) ? item.options.filter((o): o is string => typeof o === 'string').slice(0, 8) : []
      const chosen = typeof item.chosen === 'number' && Number.isInteger(item.chosen) ? item.chosen : -1
      const answer = typeof item.answer === 'number' && Number.isInteger(item.answer) ? item.answer : -1
      const explanation = typeof item.explanation === 'string' ? item.explanation.trim().slice(0, 400) : null
      return [{ subject: itemSubject, topic: itemTopic, ok: item.ok, prompt, options, chosen, answer, explanation }]
    })
  const day = dayKey()
  // Melhor do dia: fica a tentativa de MAIOR taxa de acerto (o par `correct`/
  // `total` tem de andar junto — gravar só o MAX do correct com o total da
  // última tentativa daria placares como 3/2). Empate de taxa: vence quem tem
  // mais acertos. Se a nova tentativa não é melhor, a linha fica como está.
  await db
    .prepare(
      `INSERT INTO activity_scores (owner_sub, day, correct, total, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(owner_sub, day) DO UPDATE SET correct = excluded.correct, total = excluded.total
       WHERE excluded.correct * activity_scores.total > activity_scores.correct * excluded.total
          OR (excluded.correct * activity_scores.total = activity_scores.correct * excluded.total AND excluded.correct > activity_scores.correct)`,
    )
    .bind(owner, day, correct, total, now())
    .run()
  const row = await db.prepare(`SELECT correct, total FROM activity_scores WHERE owner_sub = ? AND day = ?`).bind(owner, day).first<{ correct: number; total: number }>()
  for (const item of items) await addTopicScore(db, owner, item.subject, item.topic, item.ok ? 1 : 0, 1)

  // Caderno de erros: só as erradas, com a questão inteira. A mesma questão
  // reaparece = atualiza a linha (índice único dono+enunciado), não duplica.
  const wrong = items.filter((item) => !item.ok && item.prompt.length >= 8 && item.options.length >= 2 && item.answer >= 0 && item.answer < item.options.length)
  for (const item of wrong) {
    await db
      .prepare(
        `INSERT INTO mistakes (id, owner_sub, day, subject, topic, prompt, options, chosen, answer, explanation, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(owner_sub, prompt) DO UPDATE SET day = excluded.day, subject = excluded.subject, topic = excluded.topic,
           options = excluded.options, chosen = excluded.chosen, answer = excluded.answer, explanation = excluded.explanation,
           created_at = excluded.created_at`,
      )
      .bind(id(), owner, day, item.subject, item.topic, item.prompt, JSON.stringify(item.options), item.chosen, item.answer, item.explanation, now())
      .run()
  }
  if (wrong.length > 0) {
    // Teto do caderno: fica só as 60 questões erradas mais recentes.
    await db
      .prepare(
        `DELETE FROM mistakes WHERE owner_sub = ? AND id NOT IN (SELECT id FROM mistakes WHERE owner_sub = ? ORDER BY created_at DESC, id DESC LIMIT 60)`,
      )
      .bind(owner, owner)
      .run()
  }

  return privateJson(c, { score: { correct: Number(row?.correct ?? correct), total: Number(row?.total ?? total) }, mistakes: wrong.length })
})

// --- Extra activities: three tap-based formats next to the daily challenge. ---

const EXTRA_KINDS = ['match', 'order', 'classify'] as const
type ExtraKind = (typeof EXTRA_KINDS)[number]

const EXTRA_RULES = [
  'Conteúdo escolar, adequado para menores, dentro das leis brasileiras.',
  'português do Brasil; SOMENTE JSON, sem markdown e sem comentários.',
  'Dificuldade adequada ao ano escolar informado; priorize as matérias em que o aluno tem dificuldade;',
  'use os interesses dele (esporte, games, arte…) como contexto dos enunciados, sem inventar fatos.',
].join('\n')

const EXTRA_SYSTEM: Record<ExtraKind, string> = {
  match: [
    'Você monta a atividade "Associar pares" do BrainUp: parear termos com os seus significados, estilo Duolingo, para estudantes da escola brasileira (BNCC).',
    'Formato: {"subject":"...","prompt":"...","pairs":[{"left":"...","right":"..."}]}',
    'Regras:',
    '- Exatamente 4 pares.',
    '- "left" é um termo curto (2 a 4 palavras); "right" é o significado/descrição em no máximo 16 palavras.',
    '- O "right" não pode conter literalmente o termo do par.',
    '- "prompt" é a instrução em no máximo 12 palavras (ex.: "Pareie os termos com os significados").',
    '- "subject" é a matéria, uma das permitidas no perfil.',
    EXTRA_RULES,
  ].join('\n'),
  order: [
    'Você monta a atividade "Ordenar" do BrainUp: colocar itens na ordem certa (cronologia histórica, etapas de um processo, ciclo da água…), para estudantes da escola brasileira (BNCC).',
    'Formato: {"subject":"...","prompt":"...","items":["..."]}',
    'Regras:',
    '- Exatamente 5 itens, que JÁ VÊM na ordem correta (o app embaralha antes de mostrar).',
    '- Cada item no máximo 14 palavras e autocontido: dá para ordenar só lendo o item.',
    '- Um único assunto bem definido, com ordem inequívoca.',
    '- "prompt" é a instrução em no máximo 12 palavras (ex.: "Coloque os eventos na ordem cronológica").',
    '- "subject" é a matéria, uma das permitidas no perfil.',
    EXTRA_RULES,
  ].join('\n'),
  classify: [
    'Você monta a atividade "Classificar" do BrainUp: separar itens em categorias, para estudantes da escola brasileira (BNCC).',
    'Formato: {"subject":"...","prompt":"...","categories":["A","B"],"items":[{"text":"...","category":0}]}',
    'Regras:',
    '- Exatamente 2 categorias, com nomes curtos (até 3 palavras).',
    '- Exatamente 6 itens: 3 em cada categoria; "category" é o índice (0-based) da categoria do item.',
    '- Itens de no máximo 8 palavras, sem repetir.',
    '- "prompt" é a instrução em no máximo 12 palavras (ex.: "Separe os seres em vivos e não vivos").',
    '- "subject" é a matéria, uma das permitidas no perfil.',
    EXTRA_RULES,
  ].join('\n'),
}

type ExtraPayload = Omit<ExtraActivity, 'kind' | 'day'>

/** Extract and validate one activity defensively: fences, prose and pt-BR
 *  keys get a chance; anything that does not fit the format is rejected. */
function parseExtra(kind: ExtraKind, content: string): ExtraPayload | null {
  const stripped = content.replace(/```(?:json)?/gi, '').trim()
  const start = stripped.indexOf('{')
  if (start === -1) return null
  const from = stripped.slice(start)
  let parsed: unknown
  for (const candidate of [from, closeBalanced(from.replace(/[\s,]*$/, ''))]) {
    try {
      parsed = JSON.parse(candidate)
      break
    } catch {
      /* try the next repair */
    }
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const raw = parsed as Record<string, unknown>
  const text = (value: unknown, max: number): string => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : '')
  const subject = text(raw.subject ?? raw.materia, 60) || null
  const prompt = text(raw.prompt ?? raw.instrucao, 160)
  if (prompt.length < 3) return null
  const unique = (values: string[]) => new Set(values.map((v) => v.toLowerCase())).size === values.length

  if (kind === 'match') {
    const list = (raw.pairs ?? raw.pares) as unknown
    if (!Array.isArray(list)) return null
    const pairs: { left: string; right: string }[] = []
    for (const item of list) {
      const p = (item ?? {}) as Record<string, unknown>
      const left = text(p.left ?? p.termo ?? p.esquerda, 80)
      const right = text(p.right ?? p.direita ?? p.significado, 200)
      if (left && right) pairs.push({ left, right })
      if (pairs.length === 4) break
    }
    if (pairs.length !== 4 || !unique(pairs.map((p) => p.left))) return null
    return { subject, prompt, pairs }
  }

  if (kind === 'order') {
    const list = (raw.items ?? raw.itens) as unknown
    if (!Array.isArray(list)) return null
    const items = list.filter((i) => typeof i === 'string' && i.trim()).map((i) => String(i).trim().slice(0, 140))
    if (items.length < 4 || items.length > 6 || !unique(items)) return null
    return { subject, prompt, items }
  }

  const categoriesRaw = (raw.categories ?? raw.categorias) as unknown
  const list = (raw.items ?? raw.itens) as unknown
  if (!Array.isArray(categoriesRaw) || !Array.isArray(list)) return null
  const categories = categoriesRaw.filter((c) => typeof c === 'string' && c.trim()).map((c) => String(c).trim().slice(0, 60))
  if (categories.length < 2 || categories.length > 3) return null
  const entries: { text: string; category: number }[] = []
  for (const item of list) {
    const e = (item ?? {}) as Record<string, unknown>
    const value = text(e.text ?? e.item ?? e.nome, 100)
    const rawIndex = e.category ?? e.categoria
    const index = typeof rawIndex === 'number' ? rawIndex : typeof rawIndex === 'string' && /^\d+$/.test(rawIndex.trim()) ? Number(rawIndex.trim()) : -1
    if (value && Number.isInteger(index) && index >= 0 && index < categories.length) entries.push({ text: value, category: index })
    if (entries.length === 6) break
  }
  if (entries.length !== 6 || !unique(entries.map((e) => e.text))) return null
  if (new Set(entries.map((e) => e.category)).size !== categories.length) return null
  return { subject, prompt, categories, entries }
}

// One extra activity: generated once by AI per kind per day, then from D1.
activities.get('/extra/:kind', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const kind = c.req.param('kind') as ExtraKind
  if (!(EXTRA_KINDS as readonly string[]).includes(kind)) return c.json({ error: 'bad_request', message: 'Atividade inválida.' }, 400)
  const day = dayKey()
  const cached = await db.prepare(`SELECT payload FROM activity_extras WHERE owner_sub = ? AND day = ? AND kind = ?`).bind(owner, day, kind).first<{ payload: string }>()
  if (cached) return privateJson(c, { kind, day, ...(JSON.parse(cached.payload) as ExtraPayload) } satisfies ExtraActivity)

  const key = c.env.AI_API_KEY ?? c.env.BRAINUP
  if (!hasAi(c.env)) {
    return c.json({ error: 'ai_not_configured', message: AI_NOT_CONFIGURED }, 503)
  }
  const lines = await profileLines(db, owner)
  const result = await callModel(
    c.env,
    key,
    { temperature: 0.7, max_tokens: 2000, messages: [{ role: 'system', content: EXTRA_SYSTEM[kind] }, { role: 'user', content: lines.join('\n') }] },
    35_000,
  )
  if (!result.ok) return c.json({ error: 'ai_failed', message: providerMessage(result) }, 502)
  const content = result.data?.choices?.[0]?.message?.content ?? ''
  const payload = parseExtra(kind, content)
  if (!payload) {
    console.error(`activities/extra: parse falhou (${kind})`, content.slice(0, 300))
    return c.json({ error: 'ai_failed', message: 'A IA não conseguiu montar esta atividade. Tente de novo em instantes.' }, 502)
  }
  await db
    .prepare(`INSERT OR IGNORE INTO activity_extras (owner_sub, day, kind, payload, created_at) VALUES (?, ?, ?, ?, ?)`)
    .bind(owner, day, kind, JSON.stringify(payload), now())
    .run()
  return privateJson(c, { kind, day, ...payload } satisfies ExtraActivity)
})

// Best result of the day for an extra activity: a later attempt can raise it,
// never lower it (same rule as the daily challenge's /score). The subject is
// read from the day's cached activity — never from the client.
activities.post('/extra-score', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c
    .req.json<{ kind?: unknown; correct?: unknown; total?: unknown }>()
    .catch(() => ({}) as { kind?: unknown; correct?: unknown; total?: unknown })
  const kind = typeof input.kind === 'string' && (EXTRA_KINDS as readonly string[]).includes(input.kind) ? (input.kind as ExtraKind) : null
  const total = Number(input.total)
  const correct = Number(input.correct)
  if (!kind) return c.json({ error: 'bad_request', message: 'Atividade inválida.' }, 400)
  if (!Number.isInteger(total) || total < 1 || total > 50 || !Number.isInteger(correct) || correct < 0 || correct > total) {
    return c.json({ error: 'bad_request', message: 'Placar inválido.' }, 400)
  }
  const day = dayKey()
  const cached = await db.prepare(`SELECT payload FROM activity_extras WHERE owner_sub = ? AND day = ? AND kind = ?`).bind(owner, day, kind).first<{ payload: string }>()
  let subject = ''
  if (cached) {
    try {
      subject = (JSON.parse(cached.payload) as { subject?: string | null }).subject ?? ''
    } catch {
      /* payload ilegível: registra sem matéria */
    }
  }
  // Mesma régua do desafio do dia: melhor taxa do dia, com o par intacto.
  await db
    .prepare(
      `INSERT INTO extra_scores (owner_sub, day, kind, subject, correct, total, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(owner_sub, day, kind) DO UPDATE SET correct = excluded.correct, total = excluded.total, created_at = excluded.created_at
       WHERE excluded.correct * extra_scores.total > extra_scores.correct * excluded.total
          OR (excluded.correct * extra_scores.total = extra_scores.correct * excluded.total AND excluded.correct > extra_scores.correct)`,
    )
    .bind(owner, day, kind, subject.slice(0, 60), correct, total, now())
    .run()
  const row = await db.prepare(`SELECT correct, total FROM extra_scores WHERE owner_sub = ? AND day = ? AND kind = ?`).bind(owner, day, kind).first<{ correct: number; total: number }>()
  return privateJson(c, { score: { correct: Number(row?.correct ?? correct), total: Number(row?.total ?? total) } })
})
