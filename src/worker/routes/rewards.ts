import { Hono } from 'hono'

import { privateJson } from '../auth'
import { now, streakWithShield } from '../db'
import type { AppContext } from '../env'
import { ACHIEVEMENTS, AVATARS, THEMES, type RewardsState } from '../../shared/types'

export const rewards = new Hono<AppContext>()

/** Store items are the priced themes and every avatar; free themes are never sold. */
const premiumThemes = THEMES.filter((t) => (t.price ?? 0) > 0)

type Aggregates = {
  sessions: number
  minutes: number
  mastered: number
  decks: number
  challenges: number
  perfect: number
  rounds: number
  extras: number
  goals: number
  longest: number
  mocks: number
  essays: number
  missions: number
}

/** Everything the achievements measure, in a single batch (streak = longest run). */
async function aggregates(db: D1Database, owner: string): Promise<Aggregates> {
  const [sessions, mastered, decks, challenge, play, extras, goals, days, mocks, essays, missions] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(duration_ms), 0) AS ms FROM sessions WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT COUNT(*) AS n FROM card_progress WHERE owner_sub = ? AND mastery >= 80`).bind(owner),
    db.prepare(`SELECT COUNT(*) AS n FROM decks WHERE owner_sub = ?`).bind(owner),
    db
      .prepare(
        `SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN correct = total THEN 1 ELSE 0 END), 0) AS perfect FROM activity_scores WHERE owner_sub = ?`,
      )
      .bind(owner),
    db.prepare(`SELECT COALESCE(SUM(plays), 0) AS n FROM play_logs WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT COUNT(DISTINCT kind) AS n FROM extra_scores WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT COUNT(*) AS n FROM goals WHERE owner_sub = ? AND completed = 1`).bind(owner),
    db
      .prepare(
        `SELECT DISTINCT date(created_at / 1000, 'unixepoch') AS day FROM sessions WHERE owner_sub = ?
         UNION SELECT day FROM activity_scores WHERE owner_sub = ?`,
      )
      .bind(owner, owner),
    db.prepare(`SELECT COUNT(*) AS n FROM mock_scores WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT COUNT(*) AS n FROM essays WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT COUNT(*) AS n FROM reward_awards WHERE owner_sub = ? AND achievement_id LIKE 'mission-%'`).bind(owner),
  ])
  const streak = await streakWithShield(db, owner, new Set((days.results as { day: string }[]).map((r) => r.day)))
  return {
    sessions: Number((sessions.results[0] as { n: number }).n),
    minutes: Math.round(Number((sessions.results[0] as { ms: number }).ms) / 60_000),
    mastered: Number((mastered.results[0] as { n: number }).n),
    decks: Number((decks.results[0] as { n: number }).n),
    challenges: Number((challenge.results[0] as { n: number }).n),
    perfect: Number((challenge.results[0] as { perfect: number }).perfect),
    rounds: Number((play.results[0] as { n: number }).n),
    extras: Number((extras.results[0] as { n: number }).n),
    goals: Number((goals.results[0] as { n: number }).n),
    longest: streak.longest,
    mocks: Number((mocks.results[0] as { n: number }).n),
    essays: Number((essays.results[0] as { n: number }).n),
    missions: Number((missions.results[0] as { n: number }).n),
  }
}

/** Progress of one achievement as value/target, never past the target. */
function progress(id: string, a: Aggregates): { value: number; target: number } {
  const capped = (value: number, target: number) => ({ value: Math.min(value, target), target })
  switch (id) {
    case 'first-study':
      return capped(a.sessions, 1)
    case 'streak-3':
      return capped(a.longest, 3)
    case 'streak-7':
      return capped(a.longest, 7)
    case 'streak-30':
      return capped(a.longest, 30)
    case 'challenges-10':
      return capped(a.challenges, 10)
    case 'perfect':
      return capped(a.perfect, 1)
    case 'mastered-50':
      return capped(a.mastered, 50)
    case 'play-10':
      return capped(a.rounds, 10)
    case 'extras-3':
      return capped(a.extras, 3)
    case 'goals-5':
      return capped(a.goals, 5)
    case 'decks-5':
      return capped(a.decks, 5)
    case 'minutes-60':
      return capped(a.minutes, 60)
    case 'mock-3':
      return capped(a.mocks, 3)
    case 'essay-1':
      return capped(a.essays, 1)
    case 'missions-7':
      return capped(a.missions, 7)
    default:
      return { value: 0, target: 1 }
  }
}

/** The streak shield sold in the store (one-time, permanent effect). */
export const STREAK_SHIELD = { id: 'streak-shield', name: 'Escudo da sequência', price: 40 }

/** Catalog lookup for a buyable item id (null = unknown or not for sale). */
function shopItem(id: string): { kind: 'theme' | 'avatar' | 'shield'; price: number; name: string } | null {
  const theme = THEMES.find((t) => t.id === id)
  if (theme) return { kind: 'theme', price: theme.price ?? 0, name: theme.name }
  const avatar = AVATARS.find((a) => a.id === id)
  if (avatar) return { kind: 'avatar', price: avatar.price, name: avatar.name }
  if (id === STREAK_SHIELD.id) return { kind: 'shield', price: STREAK_SHIELD.price, name: STREAK_SHIELD.name }
  return null
}

/** Awards every achievement already reached — each one pays exactly once, so
 *  the balance is always current (also called before a purchase). */
async function grantPending(db: D1Database, owner: string): Promise<void> {
  const agg = await aggregates(db, owner)
  const rows = await db.prepare(`SELECT achievement_id FROM reward_awards WHERE owner_sub = ?`).bind(owner).all<{ achievement_id: string }>()
  const have = new Set(rows.results.map((r) => r.achievement_id))
  const fresh = ACHIEVEMENTS.filter((meta) => {
    const { value, target } = progress(meta.id, agg)
    return value >= target && !have.has(meta.id)
  })
  if (fresh.length === 0) return
  await db.batch(
    fresh.map((meta) =>
      db.prepare(`INSERT OR IGNORE INTO reward_awards (owner_sub, achievement_id, points, created_at) VALUES (?, ?, ?, ?)`).bind(owner, meta.id, meta.points, now()),
    ),
  )
}

// Conquistas + loja: saldo, progresso de cada conquista e catálogo de itens.
rewards.get('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  // Concede o que já foi conquistado antes de mostrar o saldo.
  await grantPending(db, owner)
  const agg = await aggregates(db, owner)
  const [awardRows, itemRows, sumRow] = await db.batch([
    db.prepare(`SELECT achievement_id, created_at FROM reward_awards WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT item_id, price, equipped FROM reward_items WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT COALESCE(SUM(points), 0) AS earned FROM reward_awards WHERE owner_sub = ?`).bind(owner),
  ])
  const awards = new Map((awardRows.results as { achievement_id: string; created_at: number }[]).map((r) => [r.achievement_id, r]))
  const ownedRows = itemRows.results as { item_id: string; price: number; equipped: number }[]

  const achievements: RewardsState['achievements'] = ACHIEVEMENTS.map((meta) => {
    const { value, target } = progress(meta.id, agg)
    const award = awards.get(meta.id)
    return { ...meta, value, target, done: value >= target, claimedAt: award ? Number(award.created_at) : null }
  })

  const purchased = new Set(ownedRows.map((r) => r.item_id))
  const avatar = ownedRows.find((r) => r.equipped)?.item_id ?? null
  const items: RewardsState['items'] = [
    ...premiumThemes.map((t) => ({
      id: t.id,
      kind: 'theme' as const,
      name: t.name,
      price: t.price ?? 0,
      owned: purchased.has(t.id),
      equipped: false,
    })),
    ...AVATARS.map((a) => ({
      id: a.id,
      kind: 'avatar' as const,
      name: a.name,
      price: a.price,
      owned: a.price === 0 || purchased.has(a.id),
      equipped: avatar === a.id,
    })),
    {
      id: STREAK_SHIELD.id,
      kind: 'shield' as const,
      name: STREAK_SHIELD.name,
      price: STREAK_SHIELD.price,
      owned: purchased.has(STREAK_SHIELD.id),
      equipped: false,
    },
  ]
  const spent = ownedRows.reduce((sum, r) => sum + Number(r.price ?? 0), 0)
  const earned = Number((sumRow.results[0] as { earned: number }).earned)
  return privateJson(c, {
    points: Math.max(0, earned - spent),
    earned,
    spent,
    avatar,
    achievements,
    items,
  } satisfies RewardsState)
})

// Buy an item: costs its price once, in points the student has.
rewards.post('/buy', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ itemId?: unknown }>().catch(() => ({}) as { itemId?: unknown })
  const id = typeof input.itemId === 'string' ? input.itemId : null
  const item = id ? shopItem(id) : null
  if (!id || !item || item.price <= 0) return c.json({ error: 'bad_request', message: 'Item inválido.' }, 400)
  // O saldo considera também as conquistas recém-atingidas.
  await grantPending(db, owner)
  const [ownedRow, sumRow] = await db.batch([
    db.prepare(`SELECT 1 AS ok FROM reward_items WHERE owner_sub = ? AND item_id = ?`).bind(owner, id),
    db
      .prepare(
        `SELECT COALESCE((SELECT SUM(points) FROM reward_awards WHERE owner_sub = ?), 0) AS earned,
                COALESCE((SELECT SUM(price) FROM reward_items WHERE owner_sub = ?), 0) AS spent`,
      )
      .bind(owner, owner),
  ])
  if (ownedRow.results.length > 0) return c.json({ error: 'already_owned', message: `${item.name} já é seu.` }, 400)
  const earned = Number((sumRow.results[0] as { earned: number }).earned)
  const spent = Number((sumRow.results[0] as { spent: number }).spent)
  const balance = earned - spent
  if (balance < item.price) {
    return c.json({ error: 'not_enough_points', message: `Faltam ${item.price - balance} pontos para comprar ${item.name}.` }, 403)
  }
  await db
    .prepare(`INSERT OR IGNORE INTO reward_items (owner_sub, item_id, kind, price, equipped, created_at) VALUES (?, ?, ?, ?, 0, ?)`)
    .bind(owner, id, item.kind, item.price, now())
    .run()
  return privateJson(c, { ok: true, itemId: id, points: balance - item.price })
})

// Equip an avatar: must be free or bought; only one at a time.
rewards.post('/equip', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ itemId?: unknown }>().catch(() => ({}) as { itemId?: unknown })
  const id = typeof input.itemId === 'string' ? input.itemId : null
  const avatar = id ? AVATARS.find((a) => a.id === id) : null
  if (!avatar) return c.json({ error: 'bad_request', message: 'Avatar inválido.' }, 400)
  let owned = avatar.price === 0
  if (!owned) {
    const row = await db.prepare(`SELECT 1 AS ok FROM reward_items WHERE owner_sub = ? AND item_id = ?`).bind(owner, avatar.id).first()
    owned = Boolean(row)
  }
  if (!owned) return c.json({ error: 'locked', message: 'Avatar bloqueado — compre com pontos na loja de Conquistas.' }, 403)
  await db.batch([
    db
      .prepare(`INSERT OR IGNORE INTO reward_items (owner_sub, item_id, kind, price, equipped, created_at) VALUES (?, ?, 'avatar', ?, 0, ?)`)
      .bind(owner, avatar.id, avatar.price, now()),
    db
      .prepare(`UPDATE reward_items SET equipped = CASE WHEN item_id = ? THEN 1 ELSE 0 END WHERE owner_sub = ? AND kind = 'avatar'`)
      .bind(avatar.id, owner),
  ])
  return privateJson(c, { ok: true, avatar: avatar.id })
})

// Doação manual de pontos (brinde da escola/titular): o chamador ganha para o
// PRÓPRIO perfil, e somente se o e-mail dele estiver em GIFT_ALLOW (variável
// em Sites → Segredos, vírgulas entre e-mails). De 1 a 1000 por chamada.
rewards.post('/gift', async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const allow = (c.env.GIFT_ALLOW ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
  const email = (user.email ?? '').toLowerCase()
  if (!email || !allow.includes(email)) {
    return c.json({ error: 'forbidden', message: 'Doação de pontos disponível apenas para contas autorizadas.' }, 403)
  }
  const input = await c.req.json<{ points?: unknown }>().catch(() => ({}) as { points?: unknown })
  const points = Number(input.points)
  if (!Number.isInteger(points) || points < 1 || points > 1000) {
    return c.json({ error: 'bad_request', message: 'Quantidade inválida: use de 1 a 1000 pontos.' }, 400)
  }
  const giftId = `gift-${now()}-${Math.random().toString(36).slice(2, 8)}`
  await db
    .prepare(`INSERT INTO reward_awards (owner_sub, achievement_id, points, created_at) VALUES (?, ?, ?, ?)`)
    .bind(user.sub, giftId, points, now())
    .run()
  const sum = await db
    .prepare(
      `SELECT COALESCE((SELECT SUM(points) FROM reward_awards WHERE owner_sub = ?), 0) AS earned,
              COALESCE((SELECT SUM(price) FROM reward_items WHERE owner_sub = ?), 0) AS spent`,
    )
    .bind(user.sub, user.sub)
    .first<{ earned: number; spent: number }>()
  return privateJson(c, { ok: true, gifted: points, balance: Math.max(0, Number(sum?.earned ?? 0) - Number(sum?.spent ?? 0)) })
})
