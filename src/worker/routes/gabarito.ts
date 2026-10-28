import { Hono } from 'hono'

import { AI_NOT_CONFIGURED, callVision, hasAi } from '../aiClient'
import { privateJson } from '../auth'
import type { AppContext } from '../env'
import { providerMessage } from './ai'

export const gabarito = new Hono<AppContext>()

/** Correção de prova de papel: o aluno fotografe o cartão de resposta e cola
 *  o gabarito oficial — a IA lê as marcações e devolve certo/errado por
 *  questão. Nada é gravado: é uma conferência do momento. */

const SYSTEM = [
  'Você corrige cartões de resposta (mark sheets) de provas escolares fotografados por estudantes brasileiros.',
  'Para cada questão identifique a alternativa marcada (A até E).',
  'Formato: SOMENTE JSON {"answers":[{"n":1,"mark":"A"}]} — n de 1 até N, mark a letra marcada, "" quando não houver marcação legível.',
  'Regras: exatamente uma linha por questão, em ordem; não invente marcação ilegível; só letras de A a E; sem markdown nem comentários.',
].join('\n')

/** "1A 2C 3D" → ['A','C','D']; também aceita "A, C, D" e "ACBD". */
export function parseAnswerKey(raw: string): string[] {
  const compact = raw.toUpperCase().trim().replace(/\s+/g, ' ')
  if (!compact) return []
  const numbered = [...compact.matchAll(/(\d+)\s*([A-E])/g)]
  if (numbered.length > 0) {
    const byNumber = new Map<number, string>()
    for (const [, n, letter] of numbered) byNumber.set(Number(n), letter)
    const size = Math.max(...byNumber.keys())
    if (!Number.isFinite(size) || size < 1 || size > 100) return []
    return Array.from({ length: size }, (_, i) => byNumber.get(i + 1) ?? '')
  }
  const letters = compact.replace(/[^A-E]/g, '')
  return letters ? letters.split('') : []
}

/** JSON defensivo do provedor: fences, prosa em volta e resposta truncada. */
function parseAnswers(content: string, size: number): Map<number, string> | null {
  const stripped = content.replace(/```(?:json)?/gi, '').trim()
  const start = stripped.indexOf('{')
  if (start === -1) return null
  const from = stripped.slice(start)
  const lastBrace = from.lastIndexOf('}')
  const candidates = lastBrace > 0 ? [from, from.slice(0, lastBrace + 1)] : [from]
  let parsed: unknown
  for (const candidate of candidates) {
    try {
      parsed = JSON.parse(candidate)
      break
    } catch {
      /* tenta o próximo recorte */
    }
  }
  if (!parsed || typeof parsed !== 'object') return null
  const raw = (parsed as { answers?: unknown }).answers
  if (!Array.isArray(raw)) return null
  const out = new Map<number, string>()
  for (const item of raw) {
    const row = item as Record<string, unknown> | null
    if (!row || typeof row !== 'object') continue
    const n = Number(row.n ?? row.questao ?? row.number)
    const mark = String(row.mark ?? row.alternativa ?? row.answer ?? '').trim().toUpperCase().slice(0, 1)
    if (Number.isInteger(n) && n >= 1 && n <= size) out.set(n, /^[A-E]$/.test(mark) ? mark : '')
  }
  return out.size > 0 ? out : null
}

gabarito.post('/', async (c) => {
  const input = await c.req.json<{ key?: unknown; image?: unknown }>().catch(() => null)
  if (!input) return c.json({ error: 'bad_request', message: 'Envie o gabarito e a foto do cartão.' }, 400)

  const key = typeof input.key === 'string' ? parseAnswerKey(input.key) : []
  if (key.length < 1) {
    return c.json({ error: 'bad_request', message: 'Gabarito inválido. Escreva as respostas oficiais, ex.: 1A 2C 3D 4B.' }, 400)
  }
  if (key.length > 100) return c.json({ error: 'bad_request', message: 'Gabarito com mais de 100 questões.' }, 400)

  const image = typeof input.image === 'string' ? input.image : ''
  if (!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) {
    return c.json({ error: 'bad_request', message: 'Foto inválida: envie uma imagem JPG, PNG ou WEBP.' }, 400)
  }
  // ~6 MB de base64: além disso a foto não vale a cota do provedor.
  if (image.length > 8_000_000) {
    return c.json({ error: 'payload_too_large', message: 'Foto grande demais. Tire uma mais de perto ou reduza a qualidade.' }, 413)
  }
  if (!hasAi(c.env)) return c.json({ error: 'ai_not_configured', message: AI_NOT_CONFIGURED }, 503)

  const prompt = [
    `A foto é um cartão de resposta com ${key.length} questões, numeradas de 1 a ${key.length}.`,
    `Responda SOMENTE JSON {"answers":[{"n":1,"mark":"A"}]} com exatamente ${key.length} itens — n de 1 a ${key.length}, mark a letra marcada ou "" se a questão estiver em branco/ilegível.`,
  ].join('\n')

  const result = await callVision(
    c.env,
    c.env.AI_API_KEY ?? c.env.BRAINUP,
    {
      temperature: 0,
      max_tokens: 2000,
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: image } }] },
      ],
    },
    45_000,
  )
  if (!result.ok) return c.json({ error: 'ai_failed', message: providerMessage(result) }, 502)

  const answers = parseAnswers(result.data?.choices?.[0]?.message?.content ?? '', key.length)
  if (!answers) {
    console.error('gabarito: parse falhou', JSON.stringify((result.data?.choices?.[0]?.message?.content ?? '').slice(0, 300)))
    return c.json(
      { error: 'ai_failed', message: 'Não consegui ler as marcações da foto. Tente mais de perto, com boa luz e sem sombra.' },
      502,
    )
  }

  const results = key.map((letter, i) => {
    const n = i + 1
    const mark = answers.get(n) ?? ''
    return { n, mark, key: letter, ok: Boolean(mark) && mark === letter }
  })
  const hits = results.filter((row) => row.ok).length
  return privateJson(c, { total: key.length, hits, results })
})
