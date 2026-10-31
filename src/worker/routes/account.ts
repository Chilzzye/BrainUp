import { Hono } from 'hono'

import { authMode, privateJson } from '../auth'
import { approvalEnabled, approvalRateCheck, approvalRateRecord, approvalToken, sendApproval } from '../approval'
import { buildBaseDecks } from '../baseDecks'
import { id, mapSession, now, streakWithShield, studyDays, USER_TABLES, wipeUser } from '../db'
import type { AppContext } from '../env'
import { clearUser, freshStart, seedUser } from '../seed'
import { newCode } from './teacher'
import { INTERESTS, SCHOOL_LEVELS, SCHOOL_YEARS, SUBJECTS, THEMES, DEFAULT_THEME, subjectsForYear, type Appearance, type ExtraActivityKind, type Me, type SchoolLevel, type SchoolYear, type Stats, type TextSize } from '../../shared/types'

export const account = new Hono<AppContext>()

const cleanInterests = (value: unknown) =>
  [...new Set(Array.isArray(value) ? value.filter((i): i is string => typeof i === 'string' && (INTERESTS as readonly string[]).includes(i)) : [])].slice(0, INTERESTS.length)

const cleanSubjects = (value: unknown) =>
  [...new Set(Array.isArray(value) ? value.filter((s): s is string => typeof s === 'string' && (SUBJECTS as readonly string[]).includes(s)) : [])].slice(0, SUBJECTS.length)

const cleanLevel = (value: unknown): SchoolLevel | null =>
  typeof value === 'string' && (SCHOOL_LEVELS as readonly { id: string }[]).some((l) => l.id === value) ? (value as SchoolLevel) : null

const cleanYear = (value: unknown): SchoolYear | null =>
  typeof value === 'string' && (SCHOOL_YEARS as readonly { id: string }[]).some((y) => y.id === value) ? (value as SchoolYear) : null

// The stage is derived from the exact year when one was chosen.
const levelForYear = (year: SchoolYear): SchoolLevel => (SCHOOL_YEARS.find((y) => y.id === year)?.level ?? 'fundamental2') as SchoolLevel

/** Day key in Brazil time, matching the daily challenge's midnight. */
const dayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

const PLAY_GAMES = ['memory', 'sequence', 'shapes', 'columns']
const PLAY_SOURCES = ['emojis', 'terms', 'topic']

async function replaceList(db: D1Database, table: string, column: string, owner: string, valid: string[]) {
  const existing = await db.prepare(`SELECT ${column} AS value FROM ${table} WHERE owner_sub = ?`).bind(owner).all<{ value: string }>()
  const keep = new Set(valid)
  const statements = [
    ...existing.results.filter((r) => !keep.has(r.value)).map((r) => db.prepare(`DELETE FROM ${table} WHERE owner_sub = ? AND ${column} = ?`).bind(owner, r.value)),
    ...valid.filter((v) => !existing.results.some((r) => r.value === v)).map((v) => db.prepare(`INSERT INTO ${table} (owner_sub, ${column}, created_at) VALUES (?, ?, ?)`).bind(owner, v, now())),
  ]
  for (const statement of statements) await statement.run()
}

async function replaceInterests(db: D1Database, owner: string, valid: string[]) {
  await replaceList(db, 'interests', 'interest', owner, valid)
}

account.get('/me', async (c) => {
  const user = c.get('user')
  const db = c.get('db')
  let row = await db.prepare(`SELECT seeded_at FROM users WHERE owner_sub = ?`).bind(user.sub).first<{ seeded_at: number | null }>()
  if (!row) {
    await db.prepare(`INSERT INTO users (owner_sub, created_at) VALUES (?, ?)`).bind(user.sub, now()).run()
    // Fresh start: reset any old data then seed with new user's context.
    await freshStart(db, user.sub)
    row = { seeded_at: now() }
  }
  const [interestRows, difficultyRows, profile, idRow, extraRows] = await db.batch([
    db.prepare(`SELECT interest FROM interests WHERE owner_sub = ? ORDER BY created_at`).bind(user.sub),
    db.prepare(`SELECT subject FROM difficulties WHERE owner_sub = ? ORDER BY created_at`).bind(user.sub),
    db.prepare(`SELECT onboarded_at, themeHue, themeId, schoolLevel, schoolYear, appearance, calm, role, teacher_registry, teacher_pending, text_size, easy_read, high_contrast FROM profile WHERE owner_sub = ?`).bind(user.sub),
    db.prepare(`SELECT school_name, class_name, student_number FROM student_profile WHERE owner_sub = ?`).bind(user.sub),
    db.prepare(`SELECT label FROM extra_interests WHERE owner_sub = ? ORDER BY created_at`).bind(user.sub)
  ])
  // O nome vem da sessão de login; guardado aqui para o painel do professor
  // listar os alunos da turma (escrito só quando muda — sem custo por visita).
  const displayName = user.name?.trim().slice(0, 80) ?? ''
  const userRow = await db.prepare(`SELECT display_name FROM users WHERE owner_sub = ?`).bind(user.sub).first<{ display_name: string | null }>()
  if (displayName && userRow && (userRow.display_name ?? '') !== displayName) {
    await db.prepare(`UPDATE users SET display_name = ? WHERE owner_sub = ?`).bind(displayName, user.sub).run()
  }
  const goalsRows = await db.prepare(`SELECT id, title, completed FROM goals WHERE owner_sub = ? ORDER BY created_at DESC`).bind(user.sub).all<{ id: string; title: string; completed: boolean }>()
  const idProfile = idRow?.results[0] as { school_name?: string | null; class_name?: string | null; student_number?: string | null } | undefined
  const body: Me = {
    user: { sub: user.sub, name: user.name, email: user.email, picture: user.picture },
    streak: (await streakWithShield(db, user.sub, await studyDays(db, user.sub))).current,
    seeded: Boolean(row.seeded_at),
    onboarded: Boolean((profile.results[0] as { onboarded_at: number | null } | undefined)?.onboarded_at),
    role:
      (profile.results[0] as { role?: string | null } | undefined)?.role === 'teacher'
        ? 'teacher'
        : (profile.results[0] as { role?: string | null } | undefined)?.role === 'family'
          ? 'family'
          : 'student',
    registry: (profile.results[0] as { teacher_registry: string | null } | undefined)?.teacher_registry ?? null,
    // Conta de professor criada e ainda esperando o aceite do e-mail de
    // autorização — o app fica na tela de espera em vez do painel.
    teacherPending: Number((profile.results[0] as { teacher_pending?: number | null } | undefined)?.teacher_pending ?? 0) === 1,
    teacherApproval: approvalEnabled(c.env),
    interests: (interestRows.results as { interest: string }[]).map((r) => r.interest),
    extraInterests: (extraRows.results as { label: string }[]).map((r) => r.label),
    capabilities: { database: true, files: Boolean(c.env.FILES), auth: authMode(c.env, c.req.raw) === 'freebuff' ? 'freebuff' : 'development' },
    themeHue: (profile.results[0] as { themeHue: number | null } | undefined)?.themeHue ?? 250,
    themeId: (profile.results[0] as { themeId: string | null } | undefined)?.themeId ?? DEFAULT_THEME,
    appearance: (profile.results[0] as { appearance: string | null } | undefined)?.appearance === 'dark' ? 'dark' : 'light',
    calm: Number((profile.results[0] as { calm?: number | null } | undefined)?.calm ?? 0) === 1,
    textSize: (() => {
      const value = (profile.results[0] as { text_size?: string | null } | undefined)?.text_size
      return value === 'large' || value === 'xlarge' ? value : 'normal'
    })(),
    easyRead: Number((profile.results[0] as { easy_read?: number | null } | undefined)?.easy_read ?? 0) === 1,
    highContrast: Number((profile.results[0] as { high_contrast?: number | null } | undefined)?.high_contrast ?? 0) === 1,
    schoolLevel: cleanLevel((profile.results[0] as { schoolLevel: string | null } | undefined)?.schoolLevel),
    schoolYear: cleanYear((profile.results[0] as { schoolYear: string | null } | undefined)?.schoolYear),
    difficulties: (difficultyRows.results as { subject: string }[]).map((r) => r.subject),
    identification: {
      school: idProfile?.school_name ?? '',
      className: idProfile?.class_name ?? '',
      number: idProfile?.student_number ?? '',
    },
    goals: goalsRows.results.map((g) => ({ id: g.id, title: g.title, completed: g.completed }))
  }
  return privateJson(c, body)
})

// The student's chosen interests, replaced wholesale on each save.
account.put('/me/interests', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ interests?: unknown }>()
  const valid = cleanInterests(input.interests)
  await replaceInterests(db, owner, valid)
  return privateJson(c, { interests: valid })
})

// Free-text favourites (games, music, art, shows…): replaced wholesale,
// trimmed and capped so the row set stays small.
account.put('/me/extra-interests', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ interests?: unknown }>()
  const labels = [
    ...new Set(
      (Array.isArray(input.interests) ? input.interests : [])
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.trim().slice(0, 40))
        .filter(Boolean),
    ),
  ].slice(0, 24)
  await replaceList(db, 'extra_interests', 'label', owner, labels)
  return privateJson(c, { extraInterests: labels })
})

// Student's colour theme, from the ready-made palette in shared/types.
account.put('/me/theme', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ themeId?: unknown }>()
  const requested = typeof input.themeId === 'string' ? THEMES.find((t) => t.id === input.themeId) : undefined
  const theme = requested ?? THEMES.find((t) => t.id === DEFAULT_THEME) ?? THEMES[0]
  // Premium themes (priced) can only be worn after being bought with points.
  if (theme.price) {
    const owned = await db.prepare(`SELECT 1 AS ok FROM reward_items WHERE owner_sub = ? AND item_id = ?`).bind(owner, theme.id).first()
    if (!owned) return c.json({ error: 'theme_locked', message: 'Tema bloqueado — compre com pontos na aba Conquistas.' }, 403)
  }
  const themeId = theme.id
  await db
    .prepare(
      `INSERT INTO profile (owner_sub, onboarded_at, themeHue, themeId, updated_at) VALUES (?, NULL, 250, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET themeId = excluded.themeId, updated_at = excluded.updated_at`,
    )
    .bind(owner, themeId, now())
    .run()
  return privateJson(c, { themeId })
})

// Student's school subjects with difficulty, replaced wholesale on each save.
account.put('/me/difficulties', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ difficulties?: unknown }>()
  const valid = cleanSubjects(input.difficulties)
  await replaceList(db, 'difficulties', 'subject', owner, valid)
  return privateJson(c, { difficulties: valid })
})

// The student's identification card: school, class and enrollment number.
account.put('/me/identification', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ school?: unknown; className?: unknown; number?: unknown }>()
  const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 80) : '')
  const identification = { school: text(input.school), className: text(input.className), number: text(input.number) }
  await db
    .prepare(
      `INSERT INTO student_profile (owner_sub, school_name, class_name, student_number, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET school_name = excluded.school_name, class_name = excluded.class_name, student_number = excluded.student_number, updated_at = excluded.updated_at`,
    )
    .bind(owner, identification.school, identification.className, identification.number, now())
    .run()
  return privateJson(c, { identification })
})

// Vínculo com a turma do professor pelo código de 6 caracteres. O professor
// mostra o código; aqui o aluno entra e passa a aparecer no painel dele.
/** Código de 6 letras que o aluno entrega ao responsável (área /família).
 *  Gerado na primeira leitura e guardado no perfil; mesma mecânica do código
 *  de turma do professor. */
account.get('/me/family-code', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const row = await db
    .prepare(`SELECT role, family_code FROM profile WHERE owner_sub = ?`)
    .bind(owner)
    .first<{ role: string | null; family_code: string | null }>()
  if (row?.role !== 'student') return c.json({ error: 'forbidden', message: 'Só conta de aluno tem código de responsável.' }, 403)
  if (row.family_code) return privateJson(c, { code: row.family_code })

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode()
    const taken = await db.prepare(`SELECT 1 AS ok FROM profile WHERE family_code = ?`).bind(code).first()
    if (taken) continue
    const res = await db
      .prepare(`UPDATE profile SET family_code = ?, updated_at = ? WHERE owner_sub = ? AND family_code IS NULL`)
      .bind(code, now(), owner)
      .run()
    if (res.meta.changes > 0) return privateJson(c, { code })
    // Outra escrita criou o código primeiro: vale o que já está salvo.
    const fresh = await db.prepare(`SELECT family_code FROM profile WHERE owner_sub = ?`).bind(owner).first<{ family_code: string | null }>()
    if (fresh?.family_code) return privateJson(c, { code: fresh.family_code })
  }
  return c.json({ error: 'server_error', message: 'Não deu para gerar o código agora. Tente de novo.' }, 500)
})

account.post('/me/class-join', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ code?: unknown }>().catch(() => ({}) as { code?: unknown })
  const code = typeof input.code === 'string' ? input.code.trim().toUpperCase().replace(/\s+/g, '') : ''
  if (code.length < 4) return c.json({ error: 'bad_request', message: 'Digite o código da turma (6 letras e números).' }, 400)
  const klass = await db.prepare(`SELECT id, school_name, class_name FROM classes WHERE code = ?`).bind(code).first<{ id: string; school_name: string; class_name: string }>()
  if (!klass) return c.json({ error: 'class_not_found', message: 'Código não encontrado. Confira com o professor.' }, 404)
  if (klass.school_name) {
    // A escola do aluno passa a ser a da turma — mantém a carteirinha coerente.
    await db
      .prepare(
        `INSERT INTO student_profile (owner_sub, school_name, class_name, student_number, updated_at) VALUES (?, ?, ?, '', ?)
         ON CONFLICT(owner_sub) DO UPDATE SET school_name = excluded.school_name, updated_at = excluded.updated_at`,
      )
      .bind(owner, klass.school_name, klass.class_name, now())
      .run()
  }
  await db
    .prepare(
      `INSERT INTO class_members (class_id, owner_sub, joined_at) VALUES (?, ?, ?)
       ON CONFLICT(class_id, owner_sub) DO UPDATE SET joined_at = class_members.joined_at`,
    )
    .bind(klass.id, owner, now())
    .run()
  return privateJson(c, { ok: true, school: klass.school_name, className: klass.class_name })
})

// The classes this student joined (for Settings: "Sua turma").
account.get('/me/classes', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const rows = await db
    .prepare(
      `SELECT c.id, c.school_name, c.class_name, c.code FROM class_members m JOIN classes c ON c.id = m.class_id
       WHERE m.owner_sub = ? ORDER BY m.joined_at DESC`,
    )
    .bind(owner)
    .all<{ id: string; school_name: string; class_name: string; code: string }>()
  return privateJson(c, {
    items: rows.results.map((r) => ({ id: r.id, school: r.school_name, className: r.class_name, code: r.code })),
  })
})

// Leave a class: unlinks this student from the teacher's panel. The
// identification card is left untouched.
account.delete('/me/classes/:id', async (c) => {
  const db = c.get('db')
  await db.prepare(`DELETE FROM class_members WHERE class_id = ? AND owner_sub = ?`).bind(c.req.param('id'), c.get('user').sub).run()
  return privateJson(c, { ok: true })
})

// Light or dark interface mode.
account.put('/me/appearance', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ appearance?: unknown }>()
  const appearance: Appearance = input.appearance === 'dark' ? 'dark' : 'light'
  await db
    .prepare(
      `INSERT INTO profile (owner_sub, onboarded_at, themeHue, appearance, updated_at) VALUES (?, NULL, 250, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET appearance = excluded.appearance, updated_at = excluded.updated_at`,
    )
    .bind(owner, appearance, now())
    .run()
  return privateJson(c, { appearance })
})

// Acessibilidade: tamanho do texto, leitura fácil e alto contraste —
// preferências da conta, aplicadas no <html> pelo cliente.
account.put('/me/accessibility', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ textSize?: unknown; easyRead?: unknown; highContrast?: unknown }>().catch(() => ({}) as { textSize?: unknown; easyRead?: unknown; highContrast?: unknown })
  const textSize: TextSize = input.textSize === 'large' || input.textSize === 'xlarge' ? input.textSize : 'normal'
  const easyRead = input.easyRead === true ? 1 : 0
  const highContrast = input.highContrast === true ? 1 : 0
  await db
    .prepare(
      `INSERT INTO profile (owner_sub, onboarded_at, themeHue, text_size, easy_read, high_contrast, updated_at) VALUES (?, NULL, 250, ?, ?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET text_size = excluded.text_size, easy_read = excluded.easy_read, high_contrast = excluded.high_contrast, updated_at = excluded.updated_at`,
    )
    .bind(owner, textSize, easyRead, highContrast, now())
    .run()
  return privateJson(c, { textSize, easyRead: easyRead === 1, highContrast: highContrast === 1 })
})

// Fewer animations and movements — the monitor's "modo calmo" for students
// who need less stimulation.
account.put('/me/calm', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ calm?: unknown }>()
  const calm = input.calm === true || input.calm === 'true' ? 1 : 0
  await db
    .prepare(
      `INSERT INTO profile (owner_sub, onboarded_at, themeHue, calm, updated_at) VALUES (?, NULL, 250, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET calm = excluded.calm, updated_at = excluded.updated_at`,
    )
    .bind(owner, calm, now())
    .run()
  return privateJson(c, { calm: calm === 1 })
})

// Finishes the welcome chat: saves the answers, creates the base decks for the
// student's school year and lets them in.
/** Consentimento de responsável (menores, LGPD): nome, contato e como o
 *  responsável fica sabendo. Guardado com data porque é prova registral (e o
 *  backup /account/export leva junto — é dado do titular). */
account.get('/me/consent', async (c) => {
  const row = await c
    .get('db')
    .prepare('SELECT guardian_name, guardian_email, guardian_link, consent_at FROM profile WHERE owner_sub = ?')
    .bind(c.get('user').sub)
    .first<{ guardian_name: string | null; guardian_email: string | null; guardian_link: string | null; consent_at: number | null }>()
  return privateJson(c, {
    guardian: row?.consent_at
      ? { name: row.guardian_name ?? '', email: row.guardian_email ?? '', link: row.guardian_link ?? 'other', at: row.consent_at }
      : null,
  })
})

account.put('/me/consent', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const body = await c.req.json<{ guardianName?: unknown; guardianEmail?: unknown; guardianLink?: unknown; confirm?: unknown }>()
  const name = typeof body.guardianName === 'string' ? body.guardianName.trim().replace(/\s+/g, ' ').slice(0, 80) : ''
  const email = typeof body.guardianEmail === 'string' ? body.guardianEmail.trim().toLowerCase().slice(0, 160) : ''
  const link = body.guardianLink === 'email' ? 'email' : body.guardianLink === 'other' ? 'other' : ''
  if (name.length < 2) return c.json({ error: 'bad_request', message: 'Informe o nome do responsável legal.' }, 400)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return c.json({ error: 'bad_request', message: 'Informe um e-mail válido do responsável.' }, 400)
  if (!link) return c.json({ error: 'bad_request', message: 'Diga como o responsável fica sabendo dos dados.' }, 400)
  if (body.confirm !== true) return c.json({ error: 'bad_request', message: 'É preciso confirmar a autorização do responsável.' }, 400)
  await db
    .prepare(
      `UPDATE profile SET guardian_name = ?, guardian_email = ?, guardian_link = ?, consent_at = ?, updated_at = ? WHERE owner_sub = ?`,
    )
    .bind(name, email, link, now(), now(), owner)
    .run()
  return privateJson(c, { ok: true, guardian: { name, email, link, at: now() } })
})

account.delete('/me/consent', async (c) => {
  await c
    .get('db')
    .prepare('UPDATE profile SET guardian_name = NULL, guardian_email = NULL, guardian_link = NULL, consent_at = NULL, updated_at = ? WHERE owner_sub = ?')
    .bind(now(), c.get('user').sub)
    .run()
  return privateJson(c, { ok: true })
})

account.post('/me/onboarding', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ interests?: unknown; schoolYear?: unknown; schoolLevel?: unknown; school?: unknown; difficulties?: unknown; role?: unknown; registry?: unknown; guardian?: unknown }>()

  // Conta de responsável: sem baralhos nem onboarding de aluno — cai na área
  // /família e conecta os filhos pelo código que cada aluno gera.
  if (input.role === 'family') {
    await db
      .prepare(
        `INSERT INTO profile (owner_sub, onboarded_at, themeHue, role, updated_at) VALUES (?, ?, ?, 'family', ?)
         ON CONFLICT(owner_sub) DO UPDATE SET onboarded_at = excluded.onboarded_at, role = 'family', teacher_registry = NULL,
           teacher_pending = 0, teacher_token = NULL, updated_at = excluded.updated_at`,
      )
      .bind(owner, now(), 250, now())
      .run()
    return privateJson(c, { ok: true, role: 'family' as const })
  }

  // Conta de professor: papel + comprovação (registro funcional) + escola onde
  // leciona. Sem baralhos nem onboarding de estudante — cai em /professor.
  if (input.role === 'teacher') {
    const registry = typeof input.registry === 'string' ? input.registry.trim().replace(/\s+/g, ' ').slice(0, 60) : ''
    const school = typeof input.school === 'string' ? input.school.trim().slice(0, 80) : ''
    if (registry.length < 4) return c.json({ error: 'bad_request', message: 'Informe seu registro funcional (mínimo de 4 caracteres) para comprovar que é professor.' }, 400)
    if (!school) return c.json({ error: 'bad_request', message: 'Informe a escola onde você leciona.' }, 400)

    // Autorização por e-mail (quando TEACHER_APPROVAL_EMAIL está configurado):
    // o pedido sai ANTES de gravar nada — se o envio falhar, a conta não é
    // criada e a pessoa pode tentar de novo na mesma tela.
    const session = c.get('user')
    const token = approvalToken()
    const pending = approvalEnabled(c.env)
    if (pending) {
      // Resfriamento: no máximo 1 pedido a cada 15 min e 5 por dia, por conta.
      const rate = await approvalRateCheck(db, owner)
      if (!rate.ok) {
        const minutes = Math.max(1, Math.ceil(rate.waitMs / 60_000))
        return c.json(
          {
            error: 'approval_rate_limited',
            message:
              rate.limit === 'cooldown'
                ? `Você pediu autorização há pouco. Tente de novo em ${minutes} minuto${minutes > 1 ? 's' : ''}.`
                : `O limite de 5 pedidos de autorização por dia foi atingido. Tente de novo ${minutes > 60 ? `em ${Math.ceil(minutes / 60)} h` : `em ${minutes} min`}.`,
          },
          429,
        )
      }
      const sent = await sendApproval(c.env, c.req.raw, token, {
        name: session.name ?? '',
        email: session.email ?? null,
        registry,
        school,
      })
      if (!sent.ok) {
        return c.json(
          {
            error: sent.mode === 'missing_key' ? 'approval_not_configured' : 'approval_failed',
            message:
              sent.mode === 'missing_key'
                ? 'A autorização por e-mail não está configurada no servidor (falta a chave do provedor). Avise o administrador do app.'
                : 'Não foi possível enviar o e-mail de autorização agora. Tente de novo em instantes.',
          },
          sent.mode === 'missing_key' ? 503 : 502,
        )
      }
      // Só depois de aceito: falha de envio não pode consumir o resfriamento.
      await approvalRateRecord(db, owner)
    }
    await db
      .prepare(
        `INSERT INTO profile (owner_sub, onboarded_at, themeHue, role, teacher_registry, teacher_pending, teacher_token, teacher_requested_at, updated_at)
           VALUES (?, ?, ?, 'teacher', ?, ?, ?, ?, ?)
         ON CONFLICT(owner_sub) DO UPDATE SET onboarded_at = excluded.onboarded_at, role = 'teacher', teacher_registry = excluded.teacher_registry,
           teacher_pending = excluded.teacher_pending, teacher_token = excluded.teacher_token,
           teacher_requested_at = excluded.teacher_requested_at, updated_at = excluded.updated_at`,
      )
      .bind(owner, now(), 250, registry, pending ? 1 : 0, pending ? token : null, pending ? now() : null, now())
      .run()
    await db
      .prepare(
        `INSERT INTO student_profile (owner_sub, school_name, class_name, student_number, updated_at) VALUES (?, ?, '', '', ?)
         ON CONFLICT(owner_sub) DO UPDATE SET school_name = excluded.school_name, updated_at = excluded.updated_at`,
      )
      .bind(owner, school, now())
      .run()
    return privateJson(c, { ok: true, role: 'teacher' as const, registry, school, pending })
  }

  const valid = cleanInterests(input.interests)
  const school = typeof input.school === 'string' ? input.school.trim().slice(0, 80) : ''
  const year = cleanYear(input.schoolYear)
  // Older clients still send the stage; the year wins when present.
  const level = year ? levelForYear(year) : cleanLevel(input.schoolLevel)
  const allowed = new Set(subjectsForYear(year))
  const subjects = cleanSubjects(input.difficulties).filter((s) => allowed.has(s))
  if (valid.length > 0) await replaceInterests(db, owner, valid)
  await replaceList(db, 'difficulties', 'subject', owner, subjects)
  await db
    .prepare(
      `INSERT INTO profile (owner_sub, onboarded_at, themeHue, schoolLevel, schoolYear, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET onboarded_at = excluded.onboarded_at, schoolLevel = excluded.schoolLevel, schoolYear = excluded.schoolYear, updated_at = excluded.updated_at, role = 'student', teacher_registry = NULL, teacher_pending = 0, teacher_token = NULL`,
    )
    .bind(owner, now(), 250, level, year, now())
    .run()
  // Consentimento de responsável: gravado quando o onboarding veio com ele
  // (menores de idade). Silencioso de propósito — nunca derruba a criação da
  // conta por um campo a mais; o PUT /me/consent corrige depois.
  const guardian = input.guardian as { name?: unknown; email?: unknown; link?: unknown } | undefined
  if (guardian && typeof guardian === 'object') {
    const gName = typeof guardian.name === 'string' ? guardian.name.trim().replace(/\s+/g, ' ').slice(0, 80) : ''
    const gEmail = typeof guardian.email === 'string' ? guardian.email.trim().toLowerCase().slice(0, 160) : ''
    const gLink = guardian.link === 'email' ? 'email' : guardian.link === 'other' ? 'other' : 'other'
    if (gName.length >= 2 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(gEmail)) {
      await db
        .prepare('UPDATE profile SET guardian_name = ?, guardian_email = ?, guardian_link = ?, consent_at = ?, updated_at = ? WHERE owner_sub = ?')
        .bind(gName, gEmail, gLink, now(), now(), owner)
        .run()
    }
  }
  // The student's school, when they told us in the welcome chat (the
  // identification card): keeps class and number already saved, if any.
  if (school) {
    await db
      .prepare(
        `INSERT INTO student_profile (owner_sub, school_name, class_name, student_number, updated_at) VALUES (?, ?, '', '', ?)
         ON CONFLICT(owner_sub) DO UPDATE SET school_name = excluded.school_name, updated_at = excluded.updated_at`,
      )
      .bind(owner, school, now())
      .run()
  }
  const { created } = await buildBaseDecks(db, c.env, owner, { schoolYear: year, interests: valid, difficulties: subjects })
  return privateJson(c, { ok: true, interests: valid, schoolYear: year, schoolLevel: level, school, difficulties: subjects, decksCreated: created })
})

// The exact school year (1º-5º, 6º-9º ou 1ª-3ª), editable from Settings.
account.put('/me/year', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ schoolYear?: unknown }>()
  const year = cleanYear(input.schoolYear)
  const level = year ? levelForYear(year) : null
  await db
    .prepare(
      `INSERT INTO profile (owner_sub, onboarded_at, themeHue, schoolLevel, schoolYear, updated_at) VALUES (?, NULL, 250, ?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET schoolLevel = excluded.schoolLevel, schoolYear = excluded.schoolYear, updated_at = excluded.updated_at`,
    )
    .bind(owner, level, year, now())
    .run()
  return privateJson(c, { schoolYear: year, schoolLevel: level })
})

// (Re)creates the base decks — one per difficulty subject, filled with the
// content of the saved year. Idempotent: existing titles are skipped.
account.post('/me/base-decks', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const [ints, diffs, profile] = await db.batch([
    db.prepare(`SELECT interest FROM interests WHERE owner_sub = ? ORDER BY created_at`).bind(owner),
    db.prepare(`SELECT subject FROM difficulties WHERE owner_sub = ? ORDER BY created_at`).bind(owner),
    db.prepare(`SELECT schoolYear FROM profile WHERE owner_sub = ?`).bind(owner),
  ])
  const result = await buildBaseDecks(db, c.env, owner, {
    schoolYear: cleanYear((profile.results[0] as { schoolYear: string | null } | undefined)?.schoolYear),
    interests: (ints.results as { interest: string }[]).map((r) => r.interest),
    difficulties: (diffs.results as { subject: string }[]).map((r) => r.subject),
  })
  return privateJson(c, result)
})

// Goal: create a new personal goal
account.post('/me/goals', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ title: string }>()
  const goalId = id()
  const t = now()
  await db.prepare(`INSERT INTO goals (id, owner_sub, title, created_at) VALUES (?, ?, ?, ?)`).bind(goalId, owner, input.title, t).run()
  return privateJson(c, { ok: true, goal: { id: goalId, title: input.title, completed: false }})
})

// Goal: mark a goal as completed (or back to pending via { completed: false })
account.patch('/me/goals/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const goalId = c.req.param('id')
  const input = await c.req.json<{ completed?: boolean }>().catch(() => ({ completed: true }))
  await db.prepare(`UPDATE goals SET completed = ? WHERE id = ? AND owner_sub = ?`).bind(input.completed !== false, goalId, owner).run()
  return privateJson(c, { ok: true })
})

// Goal: list goals for a user
account.get('/me/goals', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const rows = await db.prepare(`SELECT id, title, completed, created_at FROM goals WHERE owner_sub = ? ORDER BY created_at DESC`).bind(owner).all<{ id: string; title: string; completed: boolean; created_at: number }>()
  return privateJson(c, { goals: rows.results })
})

account.get('/stats', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const since = now() - 84 * 86_400_000
  const [totals, mastered, cards, days, recent, decks, challengeTotalRow, challengeRows, activityHistoryRows, activityQuestionRows, playGameRows, playContentRows, playBestRow, playRecentRows, extraTotalRow, extraHistoryRows] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(duration_ms), 0) AS ms FROM sessions WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT COUNT(*) AS n FROM card_progress WHERE owner_sub = ? AND mastery >= 80`).bind(owner),
    db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE owner_sub = ?`).bind(owner),
    db
      .prepare(
        `SELECT date(created_at / 1000, 'unixepoch') AS day, COUNT(*) AS n, SUM(score) AS s, SUM(total) AS t, SUM(duration_ms) AS ms FROM sessions WHERE owner_sub = ? AND created_at >= ? GROUP BY day ORDER BY day`,
      )
      .bind(owner, since),
    db.prepare(`SELECT s.*, d.title AS deck_title FROM sessions s LEFT JOIN decks d ON d.id = s.deck_id WHERE s.owner_sub = ? ORDER BY s.created_at DESC LIMIT 12`).bind(owner),
    db
      .prepare(
        `SELECT d.id, d.title, d.hue,
          (SELECT COUNT(*) FROM cards c WHERE c.deck_id = d.id) AS card_count,
          (SELECT COALESCE(AVG(COALESCE(p.mastery, 0)), 0) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.deck_id = d.id) AS mastery
         FROM decks d WHERE d.owner_sub = ? ORDER BY mastery DESC`,
      )
      .bind(owner),
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(correct), 0) AS c, COALESCE(SUM(total), 0) AS t FROM activity_scores WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT day, correct, total FROM activity_scores WHERE owner_sub = ?`).bind(owner),
    // Progresso: history of daily challenges (with their subjects)…
    db.prepare(`SELECT day, correct, total FROM activity_scores WHERE owner_sub = ? ORDER BY day DESC LIMIT 30`).bind(owner),
    // Só as linhas de dia puro (YYYY-MM-DD): as de foco (`2026-10-28-Matemática`)
    // e as de simulado (`mock-…`) são cache, não histórico do desafio.
    db.prepare(`SELECT day, questions FROM activities WHERE owner_sub = ? AND length(day) = 10 ORDER BY day DESC LIMIT 30`).bind(owner),
    // …and of the Brincar games, aggregated per day/content.
    db.prepare(`SELECT game, SUM(plays) AS n FROM play_logs WHERE owner_sub = ? GROUP BY game`).bind(owner),
    db.prepare(`SELECT source, topic, SUM(plays) AS n FROM play_logs WHERE owner_sub = ? AND game IN ('memory', 'columns') GROUP BY source, topic ORDER BY n DESC LIMIT 12`).bind(owner),
    db.prepare(`SELECT COALESCE(MAX(detail), 0) AS best FROM play_logs WHERE owner_sub = ? AND game = 'sequence'`).bind(owner),
    db.prepare(`SELECT day, game, source, topic, plays, detail, created_at FROM play_logs WHERE owner_sub = ? ORDER BY day DESC, created_at DESC LIMIT 8`).bind(owner),
    // …and of the extra activities (Associar/Ordenar/Classificar), best of each day.
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(correct), 0) AS c, COALESCE(SUM(total), 0) AS t FROM extra_scores WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT day, kind, subject, correct, total FROM extra_scores WHERE owner_sub = ? ORDER BY day DESC LIMIT 30`).bind(owner),
  ])

  const byDay = new Map((days.results as { day: string; n: number; s: number; t: number; ms: number }[]).map((r) => [r.day, r]))
  const challengeByDay = new Map(
    (challengeRows.results as { day: string; correct: number; total: number }[]).map((r) => [r.day, r]),
  )
  const series: Stats['days'] = []
  const cursor = new Date()
  cursor.setUTCHours(0, 0, 0, 0)
  cursor.setUTCDate(cursor.getUTCDate() - 83)
  for (let i = 0; i < 84; i++) {
    const key = cursor.toISOString().slice(0, 10)
    const row = byDay.get(key)
    const challenge = challengeByDay.get(key)
    const challengeTotal = Number(challenge?.total ?? 0)
    series.push({
      date: key,
      sessions: Number(row?.n ?? 0),
      // Minutos do dia — base da comparação "semana vs semana".
      minutes: Math.round(Number(row?.ms ?? 0) / 60_000),
      accuracy: row && Number(row.t) ? Math.round((Number(row.s) / Number(row.t)) * 100) : null,
      // A day without sessions can still be a study day: the daily challenge.
      activityAccuracy: challenge && challengeTotal > 0 ? Math.round((Number(challenge.correct) / challengeTotal) * 100) : null,
    })
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  const streak = await streakWithShield(db, owner, await studyDays(db, owner))
  const body: Stats = {
    streak: streak.current,
    longestStreak: streak.longest,
    sessions: Number((totals.results[0] as { n: number }).n),
    cardsMastered: Number((mastered.results[0] as { n: number }).n),
    cardsTotal: Number((cards.results[0] as { n: number }).n),
    minutes: Math.round(Number((totals.results[0] as { ms: number }).ms) / 60_000),
    activities: {
      challenges: Number((challengeTotalRow.results[0] as { n: number }).n),
      correct: Number((challengeTotalRow.results[0] as { c: number }).c),
      total: Number((challengeTotalRow.results[0] as { t: number }).t),
      // Days with a recorded extra activity (Associar/Ordenar/Classificar).
      extras: Number((extraTotalRow.results[0] as { n: number }).n),
    },
    days: series,
    recent: (recent.results as Record<string, unknown>[]).map(mapSession),
    decks: (decks.results as { id: string; title: string; hue: number; card_count: number; mastery: number }[]).map((d) => ({
      id: d.id,
      title: d.title,
      hue: Number(d.hue),
      cardCount: Number(d.card_count),
      mastery: Math.round(Number(d.mastery)),
    })),
    // Newest-first challenge history, each day tagged with its subjects.
    activityHistory: (() => {
      const subjectsByDay = new Map<string, string[]>()
      for (const row of activityQuestionRows.results as { day: string; questions: string }[]) {
        let subjects: string[] = []
        try {
          const parsed = JSON.parse(row.questions) as { subject?: unknown }[]
          subjects = [...new Set(parsed.map((q) => (typeof q.subject === 'string' ? q.subject.trim() : '')).filter(Boolean))].slice(0, 5)
        } catch {
          /* malformed history row: show the day without subject chips */
        }
        subjectsByDay.set(row.day, subjects)
      }
      return (activityHistoryRows.results as { day: string; correct: number; total: number }[]).map((r) => ({
        day: r.day,
        correct: Number(r.correct),
        total: Number(r.total),
        subjects: subjectsByDay.get(r.day) ?? [],
      }))
    })(),
    // Newest-first extra-activity history: which kind, how well, which subject.
    extraHistory: (extraHistoryRows.results as { day: string; kind: string; subject: string; correct: number; total: number }[]).map((r) => ({
      day: r.day,
      kind: r.kind as ExtraActivityKind,
      correct: Number(r.correct),
      total: Number(r.total),
      subject: r.subject || null,
    })),
    // Brincar: rounds by game, memory contents used, longest sequence, recents.
    play: (() => {
      const byGame = { memory: 0, sequence: 0, shapes: 0, columns: 0 }
      for (const row of playGameRows.results as { game: string; n: number }[]) {
        if (row.game in byGame) byGame[row.game as keyof typeof byGame] = Number(row.n)
      }
      return {
        rounds: Object.values(byGame).reduce((sum, n) => sum + n, 0),
        byGame,
        contents: (playContentRows.results as { source: string; topic: string; n: number }[]).map((r) => ({
          source: r.source,
          topic: r.topic,
          plays: Number(r.n),
        })),
        bestSequence: Number((playBestRow.results[0] as { best: number } | undefined)?.best ?? 0),
        recent: (playRecentRows.results as { day: string; game: string; source: string; topic: string; plays: number; detail: number; created_at: number }[]).map((r) => ({
          day: r.day,
          game: r.game,
          source: r.source,
          topic: r.topic,
          plays: Number(r.plays),
          detail: Number(r.detail),
          createdAt: Number(r.created_at),
        })),
      }
    })(),
  }
  return privateJson(c, body)
})

// One Brincar round finished. The server aggregates per day+content, so a
// long play session costs a single row and Progresso can show the history.
account.post('/play/log', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c
    .req.json<{ game?: unknown; source?: unknown; topic?: unknown; detail?: unknown }>()
    .catch(() => ({}) as { game?: unknown; source?: unknown; topic?: unknown; detail?: unknown })
  const game = typeof input.game === 'string' && PLAY_GAMES.includes(input.game) ? input.game : null
  if (!game) return c.json({ error: 'bad_request', message: 'Jogo inválido.' }, 400)
  const source = typeof input.source === 'string' && PLAY_SOURCES.includes(input.source) ? input.source : ''
  const topic = typeof input.topic === 'string' && input.topic.trim() ? input.topic.trim().slice(0, 60) : ''
  const detailRaw = Number(input.detail)
  const detail = Number.isFinite(detailRaw) ? Math.max(0, Math.min(99_999, Math.round(detailRaw))) : 0
  await db
    .prepare(
      `INSERT INTO play_logs (owner_sub, day, game, source, topic, plays, detail, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(owner_sub, day, game, source, topic) DO UPDATE SET plays = plays + 1, detail = MAX(detail, excluded.detail), created_at = excluded.created_at`,
    )
    .bind(owner, dayKey(), game, source, topic, detail, now())
    .run()
  return privateJson(c, { ok: true })
})

account.post('/account/reset', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await clearUser(db, owner)
  await seedUser(db, owner)
  return privateJson(c, { ok: true })
})

account.delete('/account/data', async (c) => {
  await clearUser(c.get('db'), c.get('user').sub)
  return privateJson(c, { ok: true })
})

/* --------------------------- Backup da conta ---------------------------
 * Exporta tudo o que pertence a esta conta em JSON (baralhos, cartões,
 * progresso, perfil, turmas, vínculos de família…) e restaura de volta.
 * As imagens dos cartões moram no R2 e NÃO entram no arquivo — só os
 * image_key, então um cartão com foto vira sem foto depois de restaurar
 * uma conta apagada. */

const BACKUP_FORMAT = 'brainup-backup-1'
// Tabelas do backup sem coluna owner_sub: o dono da tarefa é teacher_sub e o
// vínculo de família aponta para aluno E responsável — tratadas à parte.
const BACKUP_EXTRA_TABLES = ['assignments', 'family_links']

type BackupTables = Record<string, Record<string, unknown>[]>

account.get('/account/export', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const names = [...USER_TABLES, ...BACKUP_EXTRA_TABLES]
  const batches = await db.batch([
    ...USER_TABLES.map((table) => db.prepare(`SELECT * FROM ${table} WHERE owner_sub = ?`).bind(owner)),
    db.prepare(`SELECT * FROM assignments WHERE teacher_sub = ?`).bind(owner),
    db.prepare(`SELECT * FROM family_links WHERE family_sub = ? OR student_sub = ?`).bind(owner, owner),
  ])
  const tables: BackupTables = {}
  names.forEach((name, i) => {
    tables[name] = ((batches[i] as { results?: unknown[] }).results ?? []) as Record<string, unknown>[]
  })
  return privateJson(c, { format: BACKUP_FORMAT, exportedAt: now(), tables })
})

account.post('/account/import', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const payload = await c.req.json<{ format?: unknown; tables?: unknown }>().catch(() => null)
  const tables = payload?.tables
  if (!payload || payload.format !== BACKUP_FORMAT || typeof tables !== 'object' || tables === null || Array.isArray(tables)) {
    return c.json({ error: 'bad_request', message: 'Este arquivo não é um backup do BrainUp.' }, 400)
  }

  // Valida TUDO antes de apagar qualquer linha: colunas que existem, valores
  // que o D1 aceita (string/número/booleano/null) e obrigatorias preenchidas.
  const plan: BackupTables = {}
  for (const [name, rows] of Object.entries(tables as Record<string, unknown>)) {
    if (!USER_TABLES.includes(name) && !BACKUP_EXTRA_TABLES.includes(name)) {
      // O nome da tabela vai só para o log: quem restaura não precisa dele.
      console.error(`account: backup rejeitado (tabela desconhecida ${name})`)
      return c.json({ error: 'bad_request', message: 'Este arquivo não é um backup do BrainUp.' }, 400)
    }
    if (!Array.isArray(rows)) return c.json({ error: 'bad_request', message: 'Este arquivo está com um formato que não entendi.' }, 400)
    const info = await db.prepare(`PRAGMA table_info(${name})`).all<{ name: string; notnull: number; dflt_value: unknown }>()
    const columns = new Map(info.results.map((col) => [col.name, col]))
    const cleaned: Record<string, unknown>[] = []
    for (const row of rows) {
      if (typeof row !== 'object' || row === null || Array.isArray(row)) {
        return c.json({ error: 'bad_request', message: 'Este arquivo está com um formato que não entendi.' }, 400)
      }
      const out: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(row)) {
        const col = columns.get(key)
        if (!col) continue // coluna que não existe mais: ignorada
        const type = typeof value
        if (value !== null && type !== 'string' && type !== 'number' && type !== 'boolean') {
          console.error(`account: backup rejeitado (valor inesperado em ${name}.${key})`)
          return c.json({ error: 'bad_request', message: 'Este arquivo tem um dado em formato que não entendi.' }, 400)
        }
        out[key] = value
      }
      if (name === 'assignments') out.teacher_sub = owner
      else if (name === 'family_links') {
        // Vínculo é dos dois lados: só restaura os que envolvem ESTA conta.
        if (out.family_sub !== owner && out.student_sub !== owner) continue
      } else out.owner_sub = owner
      for (const col of columns.values()) {
        if (col.notnull && col.dflt_value === null && !(col.name in out)) {
          console.error(`account: backup rejeitado (${name}.${col.name} ausente)`)
          return c.json({ error: 'bad_request', message: 'Este backup está incompleto — não dá para restaurar.' }, 400)
        }
      }
      cleaned.push(out)
    }
    plan[name] = cleaned
  }

  // Um batch só: apagar e regravar acontece tudo (ou nada), sem ficar a meio.
  const statements = []
  let rows = 0
  for (const [name, list] of Object.entries(plan)) {
    if (name === 'family_links') statements.push(db.prepare(`DELETE FROM family_links WHERE family_sub = ? OR student_sub = ?`).bind(owner, owner))
    else if (name === 'assignments') statements.push(db.prepare(`DELETE FROM assignments WHERE teacher_sub = ?`).bind(owner))
    else statements.push(db.prepare(`DELETE FROM ${name} WHERE owner_sub = ?`).bind(owner))
    for (const row of list) {
      const keys = Object.keys(row)
      statements.push(
        db
          .prepare(`INSERT INTO ${name} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`)
          .bind(...keys.map((key) => row[key] as string | number | boolean | null)),
      )
      rows += 1
    }
  }
  if (statements.length > 5000) {
    return c.json({ error: 'bad_request', message: 'Backup grande demais para restaurar de uma vez.' }, 400)
  }
  try {
    await db.batch(statements)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`account: importação de backup falhou (${message})`)
    return c.json({ error: 'bad_request', message: 'Não foi possível restaurar este backup.' }, 400)
  }
  console.log(`account: backup importado (${rows} linhas em ${Object.keys(plan).length} tabelas)`)
  return privateJson(c, { ok: true, rows, tables: Object.keys(plan).length })
})

// Deletes the account itself: every row of this user (and their card images
// in R2). Signing in again starts the welcome flow from scratch.
account.delete('/account', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await wipeUser(db, c.env.FILES, owner)
  return privateJson(c, { ok: true })
})
