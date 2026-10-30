import { Hono } from 'hono'

import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext, Env } from '../env'
import { escapeHtml, sendEmail } from '../email'
import type { FamilyStudent, FamilyWeek, FamilyWeekTrend, HouseholdWeek } from '../../shared/types'
import { assignmentsFor, weeklyDigest } from './study'

/** Área do responsável: espelho da área do professor — conta própria,
 *  conecta os alunos pelo código que cada um gera na aba Família e mostra o
 *  boletim da semana de cada um (leitura, sem nada de estudar por aqui). */
export const family = new Hono<AppContext>()

/** Só contas com papel de responsável entram; as demais levam 403. */
family.use('*', async (c, next) => {
  const row = await c.get('db').prepare(`SELECT role FROM profile WHERE owner_sub = ?`).bind(c.get('user').sub).first<{ role: string }>()
  if (row?.role !== 'family') return c.json({ error: 'forbidden', message: 'Área restrita a responsáveis.' }, 403)
  await next()
})

/** Alunos conectados a esta conta (pode ser mais de um). */
family.get('/students', async (c) => {
  const rows = await c
    .get('db')
    .prepare(
      `SELECT l.student_sub AS sub, l.created_at AS linked_at, u.display_name
         FROM family_links l LEFT JOIN users u ON u.owner_sub = l.student_sub
        WHERE l.family_sub = ? ORDER BY l.created_at`,
    )
    .bind(c.get('user').sub)
    .all<{ sub: string; linked_at: number; display_name: string | null }>()
  const items: FamilyStudent[] = rows.results.map((r) => ({
    sub: r.sub,
    name: r.display_name?.trim() || 'Aluno',
    linkedAt: Number(r.linked_at),
  }))
  return privateJson(c, { items })
})

/** Conecta um aluno pelo código que ele gerou. */
family.post('/link', async (c) => {
  const db = c.get('db')
  const familySub = c.get('user').sub
  const input = await c.req.json<{ code?: unknown }>().catch(() => ({}) as { code?: unknown })
  const code = typeof input.code === 'string' ? input.code.trim().toUpperCase().replace(/[\s-]+/g, '') : ''
  if (code.length < 4 || code.length > 8) {
    return c.json({ error: 'bad_request', message: 'Digite o código do aluno (6 letras e números).' }, 400)
  }
  const student = await db
    .prepare(`SELECT p.owner_sub AS sub, p.role, u.display_name FROM profile p LEFT JOIN users u ON u.owner_sub = p.owner_sub WHERE p.family_code = ?`)
    .bind(code)
    .first<{ sub: string; role: string | null; display_name: string | null }>()
  if (!student || student.role !== 'student') return c.json({ error: 'not_found', message: 'Código não encontrado. Peça de novo ao aluno.' }, 404)
  if (student.sub === familySub) return c.json({ error: 'bad_request', message: 'Este código é o seu.' }, 400)

  await db
    .prepare(
      `INSERT INTO family_links (id, family_sub, student_sub, code, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(family_sub, student_sub) DO UPDATE SET code = family_links.code, created_at = family_links.created_at`,
    )
    .bind(id(), familySub, student.sub, code, now())
    .run()
  const item: FamilyStudent = { sub: student.sub, name: student.display_name?.trim() || 'Aluno', linkedAt: now() }
  return privateJson(c, { ok: true, student: item }, 201)
})

/** Desconecta um aluno — o responsável sai do acompanhamento quando quiser. */
family.post('/unlink', async (c) => {
  const input = await c.req.json<{ sub?: unknown }>().catch(() => ({}) as { sub?: unknown })
  const studentSub = typeof input.sub === 'string' ? input.sub.slice(0, 64) : ''
  if (!studentSub) return c.json({ error: 'bad_request', message: 'Escolha o aluno.' }, 400)
  await c.get('db').prepare(`DELETE FROM family_links WHERE family_sub = ? AND student_sub = ?`).bind(c.get('user').sub, studentSub).run()
  return privateJson(c, { ok: true })
})

/** Digest semanal por e-mail: uma vez a cada 7 dias, quando o responsável
 *  abre a área. O cadência mora em family_digests (1 linha por conta); só
 *  grava o envio que deu certo, então uma falha tenta de novo na próxima
 *  abertura. Nenhuma falha propaga — a página do responsável nunca quebra por
 *  causa do e-mail. */
async function maybeWeeklyDigest(env: Env, db: D1Database, familySub: string, to: string | null, viewer: string, origin: string): Promise<void> {
  if (!env.RESEND_API_KEY?.trim() || !to) return
  const last = await db.prepare(`SELECT sent_at FROM family_digests WHERE family_sub = ?`).bind(familySub).first<{ sent_at: number }>()
  const t = now()
  if (last && t - Number(last.sent_at) < 7 * 86_400_000) return

  const students = await db
    .prepare(
      `SELECT l.student_sub AS sub, u.display_name
         FROM family_links l LEFT JOIN users u ON u.owner_sub = l.student_sub
        WHERE l.family_sub = ? ORDER BY l.created_at`,
    )
    .bind(familySub)
    .all<{ sub: string; display_name: string | null }>()
  if (students.results.length === 0) return

  const digests = await Promise.all(students.results.map((student) => weeklyDigest(db, student.sub)))
  const fmtDay = (ms: number) => new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  const weekLabel = `${fmtDay(t - 7 * 86_400_000)} a ${fmtDay(t)}`
  const nameOf = (display: string | null) => display?.trim() || 'Aluno'

  const blocks = students.results.map((student, index) => {
    const stats = digests[index].stats
    return {
      title: nameOf(student.display_name),
      sentence: digests[index].template,
      chips: `📅 ${stats.days} dia(s) · ⏱ ${stats.minutes} min · 🎯 ${stats.correct}/${stats.total} nos desafios · 🃏 ${stats.mastered} dominados · 📚 ${stats.books} lista(s) de leitura`,
    }
  })

  const html = `
  <div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.55;color:#1c1c22;max-width:520px">
    <p>Olá${viewer ? `, ${escapeHtml(viewer.split(' ')[0])}` : ''}!</p>
    <p>Este é o <strong>resumo da semana de ${weekLabel}</strong> da família na BrainUp:</p>
    ${blocks
      .map(
        (block) => `
      <div style="margin:14px 0;padding:14px 16px;border-radius:12px;background:#f6f7fb">
        <p style="margin:0 0 6px;font-weight:600">${escapeHtml(block.title)}</p>
        <p style="margin:0;font-size:14px;color:#3d4150">${escapeHtml(block.sentence)}</p>
        <p style="margin:8px 0 0;font-size:12.5px;color:#6b6b76">${escapeHtml(block.chips)}</p>
      </div>`,
      )
      .join('')}
    <p style="margin-top:18px">
      <a href="${origin}/familia" style="display:inline-block;background:#2b6cff;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Abrir o boletim</a>
    </p>
    <p style="color:#6b6b76;font-size:12.5px">Você recebe este resumo uma vez por semana. Para parar, desconecte o aluno na área da família.</p>
  </div>`
  const text = [
    `Resumo da semana ${weekLabel}:`,
    ...blocks.map((block) => `\n${block.title}\n${block.sentence}\n${block.chips.replace(/[·📅⏱🎯🃏📚]/g, ' ').replace(/\s+/g, ' ').trim()}`),
    `\nAbrir o boletim: ${origin}/familia`,
  ].join('\n')

  const result = await sendEmail(env, {
    to,
    subject: `BrainUp — resumo da semana da família (${weekLabel})`,
    html,
    text,
  })
  if (result.ok) {
    await db
      .prepare(
        `INSERT INTO family_digests (family_sub, sent_at) VALUES (?, ?)
         ON CONFLICT(family_sub) DO UPDATE SET sent_at = excluded.sent_at`,
      )
      .bind(familySub, t)
      .run()
  } else {
    console.error(`digest: não enviado (${result.detail})`)
  }
}

/** Semana da casa: a soma de todos os alunos conectados — a união dos dias
 *  (dois filhos no mesmo dia contam um), a soma do resto e a semana de cada. */
family.get('/household', async (c) => {
  const db = c.get('db')
  const familySub = c.get('user').sub
  const rows = await db
    .prepare(
      `SELECT l.student_sub AS sub, u.display_name
         FROM family_links l LEFT JOIN users u ON u.owner_sub = l.student_sub
        WHERE l.family_sub = ? ORDER BY l.created_at`,
    )
    .bind(familySub)
    .all<{ sub: string; display_name: string | null }>()
  const students = rows.results
  if (students.length === 0) return privateJson(c, { students: 0, stats: null, kids: [] } satisfies HouseholdWeek)

  const digests = await Promise.all(students.map((student) => weeklyDigest(db, student.sub)))
  const daySet = new Set<string>()
  const stats: FamilyWeek = { days: 0, minutes: 0, challenges: 0, correct: 0, total: 0, books: 0, mastered: 0 }
  for (const digest of digests) {
    for (const day of digest.days) daySet.add(day)
    stats.minutes += digest.stats.minutes
    stats.challenges += digest.stats.challenges
    stats.correct += digest.stats.correct
    stats.total += digest.stats.total
    stats.books += digest.stats.books
    stats.mastered += digest.stats.mastered
  }
  stats.days = daySet.size
  const body: HouseholdWeek = {
    students: students.length,
    stats,
    kids: students.map((student, index) => ({
      sub: student.sub,
      name: student.display_name?.trim() || 'Aluno',
      stats: digests[index].stats,
    })),
  }
  // Digest semanal por e-mail: dispara uma vez a cada 7 dias, nesta abertura.
  // Nunca derruba a página — erro de envio fica nos logs e tenta na próxima.
  try {
    const viewer = c.get('user')
    await maybeWeeklyDigest(c.env, db, familySub, viewer.email ?? null, viewer.name ?? '', c.env.APP_ORIGIN ?? new URL(c.req.url).origin)
  } catch (error) {
    console.error('digest: falha inesperada', error)
  }
  return privateJson(c, body)
})

/** Boletim de um aluno conectado: resumo da semana, números e tarefas. */
family.get('/report', async (c) => {
  const db = c.get('db')
  const familySub = c.get('user').sub
  const studentSub = (c.req.query('student') ?? '').slice(0, 64)
  const link = await db
    .prepare(`SELECT created_at FROM family_links WHERE family_sub = ? AND student_sub = ?`)
    .bind(familySub, studentSub)
    .first<{ created_at: number }>()
  if (!link) return c.json({ error: 'forbidden', message: 'Conecte este aluno pelo código antes.' }, 403)

  const userRow = await db.prepare(`SELECT display_name FROM users WHERE owner_sub = ?`).bind(studentSub).first<{ display_name: string | null }>()
  const [digest, tasks] = await Promise.all([weeklyDigest(db, studentSub), assignmentsFor(db, studentSub)])
  // Última atividade, mesma régua do painel do professor: sessões, desafios,
  // jogos, extras, simulados e redações — é o que alimenta o alerta
  // "há mais de 3 dias sem estudar", e quem só fez um simulado também estudou.
  const seen = await db.batch([
    db.prepare(`SELECT COALESCE(MAX(created_at), 0) AS t FROM sessions WHERE owner_sub = ?`).bind(studentSub),
    db.prepare(`SELECT COALESCE(MAX(created_at), 0) AS t FROM activity_scores WHERE owner_sub = ?`).bind(studentSub),
    db.prepare(`SELECT COALESCE(MAX(created_at), 0) AS t FROM play_logs WHERE owner_sub = ?`).bind(studentSub),
    db.prepare(`SELECT COALESCE(MAX(created_at), 0) AS t FROM extra_scores WHERE owner_sub = ?`).bind(studentSub),
    db.prepare(`SELECT COALESCE(MAX(created_at), 0) AS t FROM mock_scores WHERE owner_sub = ?`).bind(studentSub),
    db.prepare(`SELECT COALESCE(MAX(created_at), 0) AS t FROM essays WHERE owner_sub = ?`).bind(studentSub),
  ])
  const lastSeen = seen.reduce((max, result) => {
    const t = Number((result.results[0] as { t?: number } | undefined)?.t ?? 0)
    return Number.isFinite(t) ? Math.max(max, t) : max
  }, 0)
  return privateJson(c, {
    student: { sub: studentSub, name: userRow?.display_name?.trim() || 'Aluno', linkedAt: Number(link.created_at) },
    summary: digest.template,
    stats: digest.stats,
    tasks,
    lastSeenAt: lastSeen > 0 ? lastSeen : null,
  })
})

/** Quantas janelas de 7 dias o histórico devolve (a corrente + 7 anteriores). */
const HISTORY_WEEKS = 8

/** Evolução: as últimas 8 janelas de 7 dias com a MESMA régua do boletim.
 *  Calculado na hora em vez de guardar snapshot — nunca fica desatualizado e
 *  não precisa de migração — e só para aluno conectado, igual ao boletim. */
family.get('/history', async (c) => {
  const db = c.get('db')
  const familySub = c.get('user').sub
  const studentSub = (c.req.query('student') ?? '').slice(0, 64)
  const link = await db
    .prepare(`SELECT 1 AS ok FROM family_links WHERE family_sub = ? AND student_sub = ?`)
    .bind(familySub, studentSub)
    .first()
  if (!link) return c.json({ error: 'forbidden', message: 'Conecte este aluno pelo código antes.' }, 403)

  const span = 7 * 86_400_000
  const end = now()
  // Janelas encostadas: a fronteira do dia fica com a mais nova (o `until` da
  // corrente é amanhã para o dia de hoje contar — mesma régua do boletim).
  const ranges = Array.from({ length: HISTORY_WEEKS }, (_, index) => ({
    since: end - (index + 1) * span,
    until: index === 0 ? end + 86_400_000 : end - index * span,
  }))
  const digests = await Promise.all(ranges.map((range) => weeklyDigest(db, studentSub, range)))
  const fmt = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  const items: FamilyWeekTrend[] = digests.map((digest, index) => {
    const start = new Date(ranges[index].since).toISOString().slice(0, 10)
    const stop = new Date((index === 0 ? end : ranges[index].until - 1)).toISOString().slice(0, 10)
    return {
      week: start,
      label: `${fmt(start)} – ${fmt(stop)}`,
      current: index === 0,
      days: digest.stats.days,
      minutes: digest.stats.minutes,
      challenges: digest.stats.challenges,
      correct: digest.stats.correct,
      total: digest.stats.total,
      books: digest.stats.books,
    }
  })
  return privateJson(c, { items })
})
