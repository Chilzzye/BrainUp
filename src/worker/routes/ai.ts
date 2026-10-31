import { Hono } from 'hono'

import { SCHOOL_YEARS, SUBJECTS } from '../../shared/types'
import { privateJson } from '../auth'
import { AI_NOT_CONFIGURED, callModel, callProvider, groqKeyOf, hasAi, providerInfo, RETRYABLE, type ProviderResult } from '../aiClient'
import { id, now } from '../db'
import { topicsFor } from '../curriculum'
import type { AppContext } from '../env'
import { profileLines } from '../profile'

export const ai = new Hono<AppContext>()

const MAX_TEXT = 12_000
const SYSTEM = [
  'Você extrai cartões de estudo (flashcards) em português a partir de um texto didático.',
  'Regras:',
  '- Cada cartão tem um "term" curto (palavra-chave, pergunta ou conceito) e uma "definition" objetiva e autocontida de uma ou duas frases.',
  '- Gere entre 5 e 25 cartões com os conceitos mais importantes; não gere cartões triviais.',
  '- Reformule com suas palavras; não copie frases longas do texto.',
  '- Quando os interesses do aluno forem informados, use o universo dele (esporte, games, arte etc.) para tornar a explicação mais próxima quando isso ajudar, sem inventar fatos.',
  '- Nada de markdown, títulos ou comentários.',
  '- Responda SOMENTE com JSON no formato: {"cards":[{"term":"...","definition":"..."}]}',
].join('\n')

type RawCard = { term?: unknown; definition?: unknown }

/** The study assistant on the dashboard: company pitch + the student's profile. */
function assistantSystem(db: D1Database, owner: string): Promise<string> {
  return Promise.all([
    db.prepare(`SELECT interest FROM interests WHERE owner_sub = ? ORDER BY created_at`).bind(owner).all<{ interest: string }>(),
    db.prepare(`SELECT subject FROM difficulties WHERE owner_sub = ? ORDER BY created_at`).bind(owner).all<{ subject: string }>(),
    db.prepare(`SELECT schoolLevel, schoolYear FROM profile WHERE owner_sub = ?`).bind(owner).first<{ schoolLevel: string | null; schoolYear: string | null }>(),
  ]).then(([interests, difficulties, profile]) => {
    const levelLabels: Record<string, string> = { fundamental1: 'Ensino Fundamental 1 (1º ao 5º ano)', fundamental2: 'Ensino Fundamental 2 (6º ao 9º ano)', medio: 'Ensino Médio (1ª a 3ª série)' }
    const yearInfo = SCHOOL_YEARS.find((y) => y.id === profile?.schoolYear)
    const profileLines = [
      interests.results.length ? `Interesses: ${interests.results.map((r) => r.interest).join(', ')}.` : '',
      difficulties.results.length ? `Tem dificuldade em: ${difficulties.results.map((r) => r.subject).join(', ')}.` : '',
      yearInfo ? `Ano escolar: ${yearInfo.label} do ${yearInfo.stage}.` : profile?.schoolLevel ? `Etapa escolar: ${levelLabels[profile.schoolLevel] ?? profile.schoolLevel}.` : '',
    ].filter(Boolean)
    return [
      'Você é o assistente de estudos da BrainUp.',
      'A BrainUp oferece tablets educacionais personalizados, com a plataforma já instalada e configurada para o perfil de cada aluno; adapta a lógica da matéria para o universo do estudante (esporte, games, artes), oferece apoio para crianças atípicas e combina tecnologia com suporte presencial aos educadores.',
      'Slogan: "Aprender do seu jeito, evoluir de verdade."',
      'Responda em português do Brasil, de forma curta e acolhedora (no máximo 4-5 frases), com exemplos do universo do aluno quando ajudar.',
      'Se ele pedir para gerar cartões, explique que a geração acontece na tela do baralho.',
      profileLines.length ? `Perfil do aluno:\n- ${profileLines.join('\n- ')}` : 'Perfil do aluno: ainda não informado.',
    ].join('\n')
  })
}

type ChatMessage = { role?: unknown; content?: unknown }
const CHAT_HISTORY = 12

/** The Portuguese message the UI shows, carrying the provider's real reason. */
/** Texto que o ALUNO vê quando a IA falha: sem status HTTP, sem o que o
 *  provedor devolveu e sem o caminho do painel — nada disso ajuda quem está
 *  estudando. O detalhe técnico continua no log do Worker, para quem cuida do
 *  app achar a causa (o diagnóstico por provedor é GET /ai/providers). */
export function providerMessage(result: Extract<ProviderResult, { ok: false }>): string {
  console.error(`ai: provedor falhou (status ${result.status}) ${result.detail}`.trim())
  if (result.status === 0) return 'A IA não respondeu agora. Tente de novo em instantes.'
  if (RETRYABLE.has(result.status)) return 'A IA está com muita gente usando agora. Tente de novo em instantes.'
  if (result.status === 401 || result.status === 403) return 'A IA não está disponível neste app por enquanto. Tente mais tarde.'
  if (result.status === 404) return 'A IA não está disponível neste app por enquanto. Tente mais tarde.'
  return 'Não consegui usar a IA agora. Tente de novo em instantes.'
}

/** How many saved questions each account keeps: the rows are tiny (question
 *  + answer excerpt), and older ones are dropped on every save. */
const HISTORY_KEEP = 30

/** The student's saved questions, newest first. */
ai.get('/history', async (c) => {
  const rows = await c
    .get('db')
    .prepare(`SELECT id, prompt, reply, created_at FROM ai_history WHERE owner_sub = ? ORDER BY created_at DESC, id DESC LIMIT ?`)
    .bind(c.get('user').sub, HISTORY_KEEP)
    .all<{ id: string; prompt: string; reply: string; created_at: number }>()
  return privateJson(c, {
    items: rows.results.map((r) => ({ id: r.id, prompt: r.prompt, reply: r.reply, createdAt: Number(r.created_at) })),
  })
})

/** Diagnóstico: testa cada provedor com um prompt minúsculo (4 tokens) e diz
 *  qual IA responde agora — nunca expõe as chaves, só status/modelo/tempo. */
ai.get('/providers', async (c) => {
  const env = c.env
  const payload = { temperature: 0, max_tokens: 4, messages: [{ role: 'user', content: 'Responda somente: ok' }] }
  const probe = async (which: 'primary' | 'groq') => {
    const info = providerInfo(env, which)
    if (!info.configured) return { id: which, configured: false, ok: false, status: 0, ms: 0, model: info.model, detail: 'sem chave configurada' }
    const started = Date.now()
    const result = await callProvider(env, which, payload, 20_000)
    const ms = Date.now() - started
    return result.ok
      ? { id: which, configured: true, ok: true, status: 200, ms, model: info.model, detail: '' }
      : {
          id: which,
          configured: true,
          ok: false,
          status: result.status,
          ms,
          model: info.model,
          detail: (result.status === 0 ? 'sem resposta (rede ou tempo esgotado)' : result.detail || 'erro sem detalhe').slice(0, 200),
        }
  }
  const [primary, groq] = await Promise.all([probe('primary'), probe('groq')])
  // Which models this Groq key can actually see (ids only, never the key):
  // model access varies by plan, so a 404 above is answered right here.
  let groqModels: string[] = []
  const groqKey = groqKeyOf(env)
  if (groqKey) {
    const info = providerInfo(env, 'groq')
    const res = await fetch(`${info.endpoint}/models`, {
      headers: { authorization: `Bearer ${groqKey}` },
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null)
    if (res?.ok) {
      const body = (await res.json().catch(() => null)) as { data?: { id?: unknown }[] } | null
      groqModels = (body?.data ?? []).map((m) => (typeof m.id === 'string' ? m.id : '')).filter(Boolean).slice(0, 80)
    }
  }
  // Qual ordem o caminho real (callModel) segue hoje: Groq na frente.
  return privateJson(c, { providers: [primary, groq], failover: groqKeyOf(env) ? 'groq → primary' : 'sem secundária', groqModels })
})

/** Contexto do tutor de dúvidas: a matéria escolhida na Trilha, o conteúdo
 *  escolhido e os tópicos do ano letivo do aluno — é o que mantém a resposta
 *  no nível da escola e no foco pedido. Sem matéria, não acrescenta nada (o
 *  assistente do painel segue sem restrição de assunto). */
async function tutorContext(db: D1Database, owner: string, subject: string | null, topic: string | null): Promise<string> {
  if (!subject) return ''
  const profile = await db.prepare(`SELECT schoolYear FROM profile WHERE owner_sub = ?`).bind(owner).first<{ schoolYear: string | null }>()
  const topics = profile?.schoolYear ? topicsFor(profile.schoolYear, subject) : []
  return [
    `Tutor de dúvidas — o aluno está com o foco na matéria "${subject}"${topic ? ` e no conteúdo "${topic}"` : ''}.`,
    topics.length ? `Conteúdos do ano letivo desta matéria: ${topics.join('; ')}.` : '',
    'Responda em português do Brasil, curto (no máximo 120 palavras), claro para a idade, com um exemplo prático quando ajudar. '
      + 'Se a pergunta fugir da matéria escolhida, diga em uma frase e traga de volta ao foco. Se for sobre a vida pessoal, segurança ou algo fora da escola, recuse com gentileza e oriente falar com um adulto de confiança.',
  ]
    .filter(Boolean)
    .join('\n')
}

ai.post('/chat', async (c) => {
  const key = c.env.AI_API_KEY ?? c.env.BRAINUP
  if (!hasAi(c.env)) {
    return c.json({ error: 'ai_not_configured', message: AI_NOT_CONFIGURED }, 503)
  }
  const input = await c.req.json<{ messages?: unknown; subject?: unknown; topic?: unknown }>()
  // Tutor de dúvidas: matéria/conteúdo escolhidos na Trilha dão o foco da
  // resposta. A matéria é validada na lista do app; o conteúdo, cortado.
  const subject = typeof input.subject === 'string' && (SUBJECTS as readonly string[]).includes(input.subject) ? input.subject : null
  const topic = typeof input.topic === 'string' ? input.topic.trim().replace(/\s+/g, ' ').slice(0, 60) || null : null
  const history = Array.isArray(input.messages)
    ? (input.messages as ChatMessage[])
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
        .slice(-CHAT_HISTORY)
        .map((m) => ({ role: m.role as 'user' | 'assistant', content: String(m.content).slice(0, 2000) }))
    : []
  if (history.length === 0 || history[history.length - 1]?.role !== 'user') return c.json({ error: 'bad_request', message: 'Envie uma mensagem.' }, 400)

  const system = [await assistantSystem(c.get('db'), c.get('user').sub), await tutorContext(c.get('db'), c.get('user').sub, subject, topic)].filter(Boolean).join('\n\n')
  // 500 tokens cortava a resposta no meio da frase (finish_reason length).
  // O tamanho continua mandando pelo prompt de sistema (~4-5 frases / 120
  // palavras); aqui é só folga para a IA terminar o que começou a escrever.
  const result = await callModel(c.env, key, { temperature: 0.6, max_tokens: 1500, messages: [{ role: 'system', content: system }, ...history] })
  if (!result.ok) return c.json({ error: 'ai_failed', message: providerMessage(result) }, 502)
  const reply = result.data?.choices?.[0]?.message?.content?.trim()
  if (!reply) return c.json({ error: 'ai_failed', message: 'A IA não respondeu. Tente novamente em instantes.' }, 502)

  // Compact per-account history: the question (300 chars) plus an excerpt of
  // the answer (400), capped at HISTORY_KEEP rows — storage stays small no
  // matter how much the student chats. A failure never blocks the reply.
  try {
    const owner = c.get('user').sub
    const db = c.get('db')
    await db
      .prepare(`INSERT INTO ai_history (id, owner_sub, prompt, reply, created_at) VALUES (?, ?, ?, ?, ?)`)
      .bind(id(), owner, String(history[history.length - 1].content).slice(0, 300), reply.slice(0, 400), now())
      .run()
    await db
      .prepare(
        `DELETE FROM ai_history WHERE owner_sub = ? AND id NOT IN (SELECT id FROM ai_history WHERE owner_sub = ? ORDER BY created_at DESC, id DESC LIMIT ?)`,
      )
      .bind(owner, owner, HISTORY_KEEP)
      .run()
  } catch (error) {
    console.error('ai_history: falha ao salvar', error)
  }
  return privateJson(c, { reply })
})

/** How many term/meaning pairs the memory game gets: one set per day, held
 *  in a single small row per account (memory_sets), so re-opening costs
 *  nothing extra. */
const MEMORY_PAIRS = 6

const MEMORY_SYSTEM = [
  'Você cria pares de um jogo de memória (termo e significado) em português do Brasil para o app BrainUp.',
  'Regras:',
  `- Gere exatamente ${MEMORY_PAIRS} pares no formato: {"pairs":[{"term":"...","meaning":"..."}]}.`,
  '- "term": de 1 a 3 palavras — um conteúdo estudado na escola.',
  '- "meaning": uma frase clara de no máximo 12 palavras que explique o termo sem repetir a palavra.',
  '- Priorize as matérias em que o aluno tem dificuldade, no conteúdo do ano dele.',
  '- Use os interesses do aluno (esporte, games, arte...) para exemplificar quando ajudar, sem inventar fatos.',
  '- Responda SOMENTE com o JSON, sem markdown nem comentários.',
].join('\n')

/** Extract {"pairs":[...]} (or {"recusa":"…"}) defensively: fences, prose
 *  and pt-BR keys are all tolerated. */
function parseTopicJson(content: string): { pairs: { term: string; meaning: string }[]; recusa: string | null } {
  const stripped = content.replace(/```(?:json)?/gi, '').trim()
  const start = stripped.indexOf('{')
  const end = stripped.lastIndexOf('}')
  if (start === -1 || end <= start) return { pairs: [], recusa: null }
  let parsed: unknown
  try {
    parsed = JSON.parse(stripped.slice(start, end + 1))
  } catch {
    return { pairs: [], recusa: null }
  }
  const obj = (Array.isArray(parsed) ? {} : parsed) as Record<string, unknown>
  if (typeof obj.recusa === 'string' && obj.recusa.trim()) return { pairs: [], recusa: obj.recusa.trim().slice(0, 160) }
  const raw: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(obj.pairs)
      ? (obj.pairs as unknown[])
      : []
  const pairs = raw
    .map((item) => {
      const pair = item as { term?: unknown; meaning?: unknown } | null
      const term = typeof pair?.term === 'string' ? pair.term.trim().slice(0, 80) : ''
      const meaning = typeof pair?.meaning === 'string' ? pair.meaning.trim().slice(0, 160) : ''
      return { term, meaning }
    })
    .filter((pair) => pair.term && pair.meaning)
    .slice(0, MEMORY_PAIRS)
  return { pairs, recusa: null }
}

function parsePairs(content: string): { term: string; meaning: string }[] {
  return parseTopicJson(content).pairs
}

/** Today's term/meaning pairs for the memory game, generated once per day. */
ai.get('/memory', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
  const cached = await db.prepare(`SELECT day, pairs FROM memory_sets WHERE owner_sub = ?`).bind(owner).first<{ day: string; pairs: string }>()
  if (cached?.day === day) return privateJson(c, { day, pairs: JSON.parse(cached.pairs) as { term: string; meaning: string }[] })

  const key = c.env.AI_API_KEY ?? c.env.BRAINUP
  if (!hasAi(c.env)) {
    return c.json({ error: 'ai_not_configured', message: AI_NOT_CONFIGURED }, 503)
  }
  const lines = await profileLines(db, owner)
  const result = await callModel(c.env, key, { temperature: 0.5, max_tokens: 1200, messages: [{ role: 'system', content: MEMORY_SYSTEM }, { role: 'user', content: lines.join('\n') }] }, 35_000)
  if (!result.ok) return c.json({ error: 'ai_failed', message: providerMessage(result) }, 502)
  const pairs = parsePairs(result.data?.choices?.[0]?.message?.content ?? '')
  if (pairs.length < 4) {
    // Keep a snippet for the Worker logs so a future format change is visible.
    console.error('memory: parse falhou', JSON.stringify((result.data?.choices?.[0]?.message?.content ?? '').slice(0, 400)))
    return c.json({ error: 'ai_failed', message: 'A IA não conseguiu montar as cartas. Tente de novo em instantes.' }, 502)
  }
  await db
    .prepare(
      `INSERT INTO memory_sets (owner_sub, day, pairs, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET day = excluded.day, pairs = excluded.pairs, created_at = excluded.created_at`,
    )
    .bind(owner, day, JSON.stringify(pairs), now())
    .run()
  return privateJson(c, { day, pairs })
})

/** Rules for a student-chosen topic: same shape as the daily set, plus the
 *  Brazilian legal/safeguarding guardrails the app must respect (CF/88, ECA
 *  Lei 8.069/1990) — school-appropriate, safe and neutral content only. */
const TOPIC_SYSTEM = [
  'Você cria pares de um jogo de memória (termo e significado) em português do Brasil para o app BrainUp, usado por crianças e adolescentes.',
  'Regras:',
  `- Gere exatamente ${MEMORY_PAIRS} pares no formato: {"pairs":[{"term":"...","meaning":"..."}]}.`,
  '- "term": de 1 a 3 palavras — um conteúdo estudado na escola; "meaning": frase clara de no máximo 12 palavras que explique o termo sem repetir a palavra.',
  '- Conteúdo escolar, verdadeiro e adequado a menores de 18 anos, conforme a Constituição Federal e o ECA (Lei 8.069/1990).',
  '- Nada de conteúdo proibido ou perigoso pela lei brasileira: drogas, armas, violência gráfica, apologia ao crime, conteúdo sexual, ódio ou discriminação.',
  '- Neutro em política partidária e religião; sem propaganda de marcas.',
  '- Fatos no padrão brasileiro (moeda em reais, datas e nomes como no Brasil).',
  '- Se o assunto não puder ser tratado de forma adequada ao público, responda SOMENTE: {"recusa":"motivo curto em pt-BR"}.',
  '- Responda SOMENTE com o JSON, sem markdown nem comentários.',
].join('\n')

/** The student's chosen topic: one small row per account (last topic wins),
 *  same day-cache as the profile set. */
ai.get('/memory/topic', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const topic = (c.req.query('topic') ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)
  if (topic.length < 2) return c.json({ error: 'topic_invalid', message: 'Escreva um assunto com pelo menos 2 letras.' }, 400)
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
  const cached = await db.prepare(`SELECT topic, day, pairs FROM memory_topic_sets WHERE owner_sub = ?`).bind(owner).first<{ topic: string; day: string; pairs: string }>()
  if (cached && cached.day === day && cached.topic.toLowerCase() === topic.toLowerCase()) {
    return privateJson(c, { day, topic: cached.topic, pairs: JSON.parse(cached.pairs) as { term: string; meaning: string }[] })
  }

  const key = c.env.AI_API_KEY ?? c.env.BRAINUP
  if (!hasAi(c.env)) {
    return c.json({ error: 'ai_not_configured', message: AI_NOT_CONFIGURED }, 503)
  }
  const lines = await profileLines(db, owner)
  const result = await callModel(
    c.env,
    key,
    { temperature: 0.5, max_tokens: 1200, messages: [{ role: 'system', content: TOPIC_SYSTEM }, { role: 'user', content: [`Assunto pedido pelo aluno: ${topic}`, ...lines].join('\n') }] },
    35_000,
  )
  if (!result.ok) return c.json({ error: 'ai_failed', message: providerMessage(result) }, 502)
  const content = result.data?.choices?.[0]?.message?.content ?? ''
  const { pairs, recusa } = parseTopicJson(content)
  if (recusa) return c.json({ error: 'topic_refused', message: recusa }, 400)
  if (pairs.length < 4) {
    console.error('memory/topic: parse falhou', JSON.stringify(content.slice(0, 400)))
    return c.json({ error: 'ai_failed', message: 'A IA não conseguiu montar as cartas. Tente outro assunto ou de novo em instantes.' }, 502)
  }
  await db
    .prepare(
      `INSERT INTO memory_topic_sets (owner_sub, topic, day, pairs, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET topic = excluded.topic, day = excluded.day, pairs = excluded.pairs, created_at = excluded.created_at`,
    )
    .bind(owner, topic, day, JSON.stringify(pairs), now())
    .run()
  return privateJson(c, { day, topic, pairs })
})

/** The model may still wrap JSON in fences or prose; extract the array defensively. */
function parseCards(content: string): { term: string; definition: string }[] {
  const stripped = content.replace(/```(?:json)?/gi, '').trim()
  const start = stripped.indexOf('{')
  const end = stripped.lastIndexOf('}')
  if (start === -1 || end <= start) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(stripped.slice(start, end + 1))
  } catch {
    return []
  }
  const raw = Array.isArray(parsed) ? parsed : Array.isArray((parsed as { cards?: unknown }).cards) ? (parsed as { cards: RawCard[] }).cards : []
  return raw
    .map((card) => ({
      term: typeof card?.term === 'string' ? card.term.trim().slice(0, 160) : '',
      definition: typeof card?.definition === 'string' ? card.definition.trim().slice(0, 400) : '',
    }))
    .filter((card) => card.term && card.definition)
    .slice(0, 40)
}

ai.post('/cards', async (c) => {
  const key = c.env.AI_API_KEY ?? c.env.BRAINUP
  if (!hasAi(c.env)) {
    return c.json({ error: 'ai_not_configured', message: AI_NOT_CONFIGURED }, 503)
  }
  const input = await c.req.json<{ text?: string }>()
  const text = input.text?.trim().slice(0, MAX_TEXT) ?? ''
  if (text.length < 40) return c.json({ error: 'Texto curto demais.', message: 'Cole pelo menos um parágrafo do conteúdo para a IA extrair os cartões.' }, 400)

  // The student's saved interests adapt the explanations to their universe.
  const rows = await c.get('db').prepare(`SELECT interest FROM interests WHERE owner_sub = ? ORDER BY created_at`).bind(c.get('user').sub).all<{ interest: string }>()
  const interests = rows.results.map((r) => r.interest)

  const user = [
    interests.length ? `Interesses do aluno: ${interests.join(', ')}.` : '',
    'Texto:',
    '"""',
    text,
    '"""',
  ]
    .filter(Boolean)
    .join('\n')

  const result = await callModel(c.env, key, { temperature: 0.4, max_tokens: 2400, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }] })
  if (!result.ok) return c.json({ error: 'ai_failed', message: providerMessage(result) }, 502)
  const cards = parseCards(result.data?.choices?.[0]?.message?.content ?? '')
  if (cards.length === 0) return c.json({ error: 'ai_no_cards', message: 'Não consegui extrair cartões deste texto. Tente com um pouco mais de conteúdo.' }, 502)
  return privateJson(c, { cards })
})
