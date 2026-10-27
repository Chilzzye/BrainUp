import { INTERESTS, SCHOOL_YEARS, stageYearsUpTo, subjectsForYear, type SchoolYear } from '../shared/types'
import { callModel, hasAi, type ProviderEnv } from './aiClient'
import { hueFor, id, now } from './db'
import { FALLBACK_MARK, fallbackCards, topicsFor, type FlatCard } from './curriculum'

// How a subject maps into the student's interest tags, when it maps at all —
// used so the base deck shows up in the personalised library groups.
const INTEREST_FOR_SUBJECT: Record<string, string> = {
  Ciências: 'Ciências',
  Matemática: 'Matemática',
  História: 'História',
  Arte: 'Arte',
  Inglês: 'Idiomas',
  'Educação Física': 'Esporte',
}

interface BaseDeckInput {
  schoolYear: SchoolYear | null
  interests: string[]
  difficulties: string[]
}

type RawCard = { term?: unknown; definition?: unknown }
type RawDeck = { subject?: unknown; cards?: unknown }

/** The topics of one school year, ready for the prompt or the fallback. */
interface YearTopics {
  yearLabel: string
  topics: string[]
}

/** Extracts {"decks":[{"subject","cards":[{term,definition}]}]} defensively. */
function parseGenerated(content: string, validSubjects: Set<string>): Map<string, FlatCard[]> {
  const out = new Map<string, FlatCard[]>()
  const stripped = content.replace(/```(?:json)?/gi, '').trim()
  const start = stripped.indexOf('{')
  const end = stripped.lastIndexOf('}')
  if (start === -1 || end <= start) return out
  let parsed: unknown
  try {
    parsed = JSON.parse(stripped.slice(start, end + 1))
  } catch {
    return out
  }
  const decks = Array.isArray((parsed as { decks?: unknown }).decks) ? ((parsed as { decks: RawDeck[] }).decks) : []
  for (const deck of decks) {
    const subject = typeof deck.subject === 'string' ? deck.subject.trim() : ''
    if (!validSubjects.has(subject) || !Array.isArray(deck.cards)) continue
    const cards = (deck.cards as RawCard[])
      .map((card) => ({
        term: typeof card?.term === 'string' ? card.term.trim().slice(0, 160) : '',
        definition: typeof card?.definition === 'string' ? card.definition.trim().slice(0, 400) : '',
      }))
      .filter((card) => card.term && card.definition)
      .slice(0, 30)
    if (cards.length > 0) out.set(subject, cards)
  }
  return out
}

/**
 * Generates the cards for every base deck in one Gemini call (with the shared
 * retry/fallback client): the student's year, the topics of that year AND the
 * earlier years of the stage, and their interests go in — decks of ready
 * definitions come out. Returns null (caller falls back to static cards) when
 * there is no key, the provider fails or the payload doesn't parse.
 */
async function generateCards(
  env: ProviderEnv,
  currentLabel: string,
  stage: string,
  subjects: string[],
  topicsByYear: Record<string, YearTopics[]>,
  interests: string[],
): Promise<Map<string, FlatCard[]> | null> {
  const key = env.AI_API_KEY ?? env.BRAINUP
  if (!hasAi(env)) return null
  const system = [
    'Você cria cartões de estudo (flashcards) em português do Brasil para o app BrainUp.',
    'Regras:',
    `- O aluno está no ${currentLabel} do ${stage}; os baralhos cobrem o conteúdo desse ano e dos anos anteriores da mesma etapa (reforço).`,
    '- Escreva a DEFINIÇÃO PRONTA de cada conteúdo: o que é e para que serve, em 1 ou 2 frases autocontidas. É proibido texto pedindo que o aluno preencha, relembre a aula ou registre algo.',
    '- Cartões de anos anteriores terminam o "term" com "(reforço do Xº ano)" (ou "(reforço da Xª série)"). Conteúdos do ano atual ficam sem sufixo.',
    '- Gere de 3 a 5 cartões por ano, priorizando o ano atual; no máximo 30 cartões por matéria.',
    '- "term" curto (palavra-chave, conceito ou pergunta).',
    interests.length
      ? `- Use o universo do aluno (${interests.join(', ')}) em exemplos e analogias quando ajudar, sem inventar fatos.`
      : '- Reformule com suas palavras; não copie frases longas.',
    '- Nada de markdown, títulos ou comentários.',
    '- Responda SOMENTE com JSON no formato: {"decks":[{"subject":"...","cards":[{"term":"...","definition":"..."}]}]}',
  ].join('\n')
  const user = JSON.stringify({
    year: `${currentLabel} — ${stage}`,
    interests,
    subjects: subjects.map((subject) => ({ subject, years: topicsByYear[subject] })),
  })
  // Bigger payload than chat/cards: allow more time per attempt.
  const result = await callModel(
    env,
    key,
    { temperature: 0.4, max_tokens: 5000, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] },
    35_000,
  )
  if (!result.ok) return null
  const content = result.data?.choices?.[0]?.message?.content
  if (!content) return null
  return parseGenerated(content, new Set(subjects))
}

/**
 * Creates one base deck per subject the student has difficulty in. The deck
 * holds the content of their school year AND every earlier year of the stage
 * (9 → 8 → 7 → 6), each card with a ready-made definition — the AI fills them
 * (retried via the shared client); the static fallback marks earlier years.
 * Idempotent: an existing deck is refreshed only while every card is still the
 * untouched fallback text — once the student edits it, the deck is theirs.
 */
export async function buildBaseDecks(db: D1Database, env: ProviderEnv, owner: string, input: BaseDeckInput): Promise<{ created: number }> {
  const yearInfo = SCHOOL_YEARS.find((y) => y.id === input.schoolYear)
  if (!yearInfo) return { created: 0 }
  const subjects = subjectsForYear(yearInfo.id).filter((subject) => input.difficulties.includes(subject))
  if (subjects.length === 0) return { created: 0 }

  // Current year first, then earlier years descending (9 → 8 → 7 → 6): the
  // most relevant content leads, the rest reinforces the basics.
  const years = stageYearsUpTo(yearInfo.id).reverse()

  const existing = await db.prepare(`SELECT id, title FROM decks WHERE owner_sub = ?`).bind(owner).all<{ id: string; title: string }>()
  const deckIdByTitle = new Map(existing.results.map((r) => [r.title, r.id]))

  const plans: { subject: string; deckId: string; refresh: boolean }[] = []
  for (const subject of subjects) {
    const found = deckIdByTitle.get(titleFor(subject, yearInfo.label))
    if (!found) {
      plans.push({ subject, deckId: id(), refresh: false })
      continue
    }
    const cards = await db.prepare(`SELECT definition FROM cards WHERE owner_sub = ? AND deck_id = ?`).bind(owner, found).all<{ definition: string }>()
    if (cards.results.length > 0 && cards.results.every((card) => card.definition.includes(FALLBACK_MARK))) {
      plans.push({ subject, deckId: found, refresh: true })
    }
  }
  if (plans.length === 0) return { created: 0 }

  const topicsByYear: Record<string, YearTopics[]> = Object.fromEntries(
    plans.map(({ subject }) => [
      subject,
      years
        .map((year) => ({ yearLabel: year.label, topics: topicsFor(year.id, subject) }))
        .filter((entry) => entry.topics.length > 0),
    ]),
  )

  let generated: Map<string, FlatCard[]> | null = null
  try {
    generated = await generateCards(env, yearInfo.label, yearInfo.stage, plans.map((p) => p.subject), topicsByYear, input.interests)
  } catch {
    generated = null
  }

  const t = now()
  const earlierLabels = years.slice(1).map((year) => year.label)
  const interestsText = input.interests.length > 0 ? ` Exemplos conectados ao que você gosta: ${input.interests.join(', ')}.` : ''
  const statements: D1PreparedStatement[] = []
  for (const { subject, deckId, refresh } of plans) {
    const reforço = earlierLabels.length > 0 ? ` (inclui reforço de ${earlierLabels.join(', ')})` : ''
    const description = `Conteúdos de ${subject} do ${yearInfo.label}${reforço} para reforçar o que você tem dificuldade.${interestsText}`
    if (refresh) {
      statements.push(db.prepare(`DELETE FROM card_progress WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId))
      statements.push(db.prepare(`DELETE FROM cards WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId))
      statements.push(db.prepare(`UPDATE decks SET description = ?, updated_at = ? WHERE id = ? AND owner_sub = ?`).bind(description, t, deckId, owner))
    } else {
      statements.push(
        db
          .prepare(`INSERT INTO decks (id, owner_sub, title, description, hue, last_studied_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`)
          .bind(deckId, owner, titleFor(subject, yearInfo.label), description, hueFor(subject), t, t),
      )
      const interest = INTEREST_FOR_SUBJECT[subject] ?? input.interests[0] ?? null
      if (interest && (INTERESTS as readonly string[]).includes(interest)) {
        statements.push(db.prepare(`INSERT INTO deck_interests (deck_id, owner_sub, interest) VALUES (?, ?, ?)`).bind(deckId, owner, interest))
      }
    }
    const cards =
      generated?.get(subject) ??
      (topicsByYear[subject] ?? []).flatMap((entry) => fallbackCards(entry.yearLabel, yearInfo.stage, subject, entry.topics, entry.yearLabel !== yearInfo.label))
    cards.forEach((card, ci) => {
      statements.push(
        db
          .prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .bind(id(), owner, deckId, card.term, card.definition, ci, t),
      )
    })
  }
  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))
  return { created: plans.length }
}

function titleFor(subject: string, yearLabel: string): string {
  return `${subject} — ${yearLabel}`
}
