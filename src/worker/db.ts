import type { MiddlewareHandler } from 'hono'

import type { AppContext } from './env'

// Schema lives with the Worker: D1 has no migration tool on Freebuff Sites, so
// tables are created on the first request of each isolate. Add new statements
// at the end; never edit existing ones in place once deployed.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    owner_sub TEXT PRIMARY KEY,
    seeded_at INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS decks (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    hue INTEGER NOT NULL DEFAULT 250,
    last_studied_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS decks_owner ON decks(owner_sub, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS cards (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    deck_id TEXT NOT NULL,
    term TEXT NOT NULL,
    definition TEXT NOT NULL,
    image_key TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS cards_deck ON cards(owner_sub, deck_id, position)`,
  `CREATE TABLE IF NOT EXISTS card_progress (
    card_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    deck_id TEXT NOT NULL,
    correct INTEGER NOT NULL DEFAULT 0,
    incorrect INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    mastery INTEGER NOT NULL DEFAULT 0,
    next_due INTEGER,
    last_seen INTEGER,
    stability REAL,
    difficulty REAL
  )`, 
  `CREATE INDEX IF NOT EXISTS progress_deck ON card_progress(owner_sub, deck_id)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    deck_id TEXT NOT NULL,
    mode TEXT NOT NULL,
    score INTEGER NOT NULL,
    total INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner_sub, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS interests (
    owner_sub TEXT NOT NULL,
    interest TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, interest)
  )`,
  `CREATE TABLE IF NOT EXISTS deck_interests (
    deck_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    interest TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS profile (
    owner_sub TEXT PRIMARY KEY,
    onboarded_at INTEGER,
    updated_at INTEGER NOT NULL,
    themeHue INTEGER NOT NULL DEFAULT 250
  )`,
  `CREATE TABLE IF NOT EXISTS goals (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    title TEXT NOT NULL,
    completed BOOLEAN NOT NULL DEFAULT false,
    created_at INTEGER NOT NULL
  )`,
  // Conquistas e loja de pontos: prêmios conquistados (um por conquista)…
  `CREATE TABLE IF NOT EXISTS reward_awards (
    owner_sub TEXT NOT NULL,
    achievement_id TEXT NOT NULL,
    points INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, achievement_id)
  )`,
  // …e itens comprados/equipados (temas premium e avatares).
  `CREATE TABLE IF NOT EXISTS reward_items (
    owner_sub TEXT NOT NULL,
    item_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    price INTEGER NOT NULL DEFAULT 0,
    equipped INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, item_id)
  )`,
  `CREATE TABLE IF NOT EXISTS difficulties (
    owner_sub TEXT NOT NULL,
    subject TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, subject)
  )`,
  `CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS activities (
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    questions TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, day)
  )`,
  `CREATE TABLE IF NOT EXISTS activity_scores (
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    correct INTEGER NOT NULL,
    total INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, day)
  )`,
  `CREATE TABLE IF NOT EXISTS book_states (
    owner_sub TEXT NOT NULL,
    book_key TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, book_key)
  )`,
  `CREATE TABLE IF NOT EXISTS book_picks (
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    books TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, day)
  )`,
  `CREATE TABLE IF NOT EXISTS student_profile (
    owner_sub TEXT PRIMARY KEY,
    school_name TEXT NOT NULL DEFAULT '',
    class_name TEXT NOT NULL DEFAULT '',
    student_number TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ai_history (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    prompt TEXT NOT NULL,
    reply TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS ai_history_owner ON ai_history(owner_sub, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS memory_sets (
    owner_sub TEXT PRIMARY KEY,
    day TEXT NOT NULL,
    pairs TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS extra_interests (
    owner_sub TEXT NOT NULL,
    label TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, label)
  )`,
  `CREATE TABLE IF NOT EXISTS memory_topic_sets (
    owner_sub TEXT PRIMARY KEY,
    topic TEXT NOT NULL,
    day TEXT NOT NULL,
    pairs TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  // Brincar telemetry for Progresso: one row per day and game/content, so a
  // long play session still costs a single row (plays counts the rounds).
  `CREATE TABLE IF NOT EXISTS play_logs (
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    game TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT '',
    topic TEXT NOT NULL DEFAULT '',
    plays INTEGER NOT NULL DEFAULT 1,
    detail INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, day, game, source, topic)
  )`,
  // Extra activities (Associar/Ordenar/Classificar): one AI-generated set per
  // kind per day, like the daily challenge.
  `CREATE TABLE IF NOT EXISTS activity_extras (
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    kind TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, day, kind)
  )`,
  // Best result per day for each extra activity: one row per day and kind,
  // like activity_scores is for the daily challenge.
  `CREATE TABLE IF NOT EXISTS extra_scores (
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    kind TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    correct INTEGER NOT NULL,
    total INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, day, kind)
  )`,
  // Turmas de professor: cada turma tem um código de 6 caracteres que os
  // alunos digitam para se vincular (além do pareamento automático por
  // escola + turma da identificação do aluno).
  `CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    school_name TEXT NOT NULL DEFAULT '',
    class_name TEXT NOT NULL DEFAULT '',
    code TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS classes_owner ON classes(owner_sub)`,
  `CREATE TABLE IF NOT EXISTS class_members (
    class_id TEXT NOT NULL,
    owner_sub TEXT NOT NULL,
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (class_id, owner_sub)
  )`,
  `CREATE INDEX IF NOT EXISTS class_members_owner ON class_members(owner_sub)`,
  // Baralho publicado pelo professor para a turma: um snapshot (título,
  // descrição, interesse e cartões) que cada aluno importa para os próprios
  // baralhos — assim quem entra na turma depois também recebe, e mudanças no
  // baralho original não mexem no que já foi publicado.
  `CREATE TABLE IF NOT EXISTS class_decks (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL,
    teacher_sub TEXT NOT NULL,
    source_deck_id TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    description TEXT,
    interest TEXT,
    cards TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS class_decks_class ON class_decks(class_id, created_at DESC)`,
  // Responsável conectado a um aluno pelo código de 6 caracteres que o aluno
  // gera na aba Família. Um responsável pode ter vários alunos.
  `CREATE TABLE IF NOT EXISTS family_links (
    id TEXT PRIMARY KEY,
    family_sub TEXT NOT NULL,
    student_sub TEXT NOT NULL,
    code TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE (family_sub, student_sub)
  )`,
  `CREATE INDEX IF NOT EXISTS family_links_family ON family_links(family_sub, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS family_links_student ON family_links(student_sub)`,
  // Simulados (modo prova): cada tentativa fica registrada (melhor não é
  // obrigatório — é prática de prova, não desafio do dia).
  `CREATE TABLE IF NOT EXISTS mock_scores (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    correct INTEGER NOT NULL,
    total INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    subject TEXT,
    topic TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS mock_scores_owner ON mock_scores(owner_sub, created_at DESC)`,
  // Caderno de erros: cada questão errada no desafio do dia, com enunciado,
  // opções, o que ele marcou e a resposta certa. Alimenta a revisão e o
  // simulado montado a partir dos próprios erros (últimas 60 questões).
  `CREATE TABLE IF NOT EXISTS mistakes (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    subject TEXT NOT NULL,
    topic TEXT NOT NULL DEFAULT 'geral',
    prompt TEXT NOT NULL,
    options TEXT NOT NULL,
    chosen INTEGER NOT NULL,
    answer INTEGER NOT NULL,
    explanation TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS mistakes_owner ON mistakes(owner_sub, created_at DESC)`,
  // A mesma questão errada de novo (ou um desafio refazer) atualiza a linha
  // em vez de duplicar o caderno.
  `CREATE UNIQUE INDEX IF NOT EXISTS mistakes_owner_prompt ON mistakes(owner_sub, prompt)`,
  // Redações corrigidas pela IA (nota total 0–1000 pelas 5 competências).
  `CREATE TABLE IF NOT EXISTS essays (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    theme TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    competences TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS essays_owner ON essays(owner_sub, created_at DESC)`,
  // Anotação particular do professor sobre um aluno (owner_sub = aluno).
  // Não aparece para o aluno nem para outros professores.
  `CREATE TABLE IF NOT EXISTS student_notes (
    teacher_sub TEXT NOT NULL,
    owner_sub TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (teacher_sub, owner_sub)
  )`,
  // Tarefas atribuídas pelo professor a uma turma (com prazo opcional).
  `CREATE TABLE IF NOT EXISTS assignments (
    id TEXT PRIMARY KEY,
    teacher_sub TEXT NOT NULL,
    class_id TEXT NOT NULL,
    title TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    due_day TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS assignments_class ON assignments(class_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS assignment_done (
    assignment_id TEXT NOT NULL,
    owner_sub TEXT NOT NULL,
    done_at INTEGER NOT NULL,
    PRIMARY KEY (assignment_id, owner_sub)
  )`,
  // Acertos por tópico: somados por questão (desafio) ou por placar
  // (simulado focado). É a base do mapa de progresso (Trilha).
  `CREATE TABLE IF NOT EXISTS topic_scores (
    owner_sub TEXT NOT NULL,
    subject TEXT NOT NULL,
    topic TEXT NOT NULL,
    correct INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, subject, topic)
  )`,
  // Envios do e-mail de autorização de professor: uma linha por mensagem
  // aceita pelo provedor. É a base do resfriamento (1 envio / 15 min) e do
  // teto diário (5 / dia) por conta — falha de envio não grava linha.
  `CREATE TABLE IF NOT EXISTS approval_sends (
    owner_sub TEXT NOT NULL,
    sent_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS approval_sends_owner ON approval_sends(owner_sub, sent_at DESC)`,
]

// Columns added to tables that already exist in production: CREATE TABLE IF NOT
// EXISTS skips those tables, so the column is appended here. Runs once per
// isolate; a "duplicate column" error just means the migration already ran.
const MIGRATIONS = [
  `ALTER TABLE profile ADD COLUMN onboarded_at INTEGER`,
  `ALTER TABLE profile ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE profile ADD COLUMN themeHue INTEGER NOT NULL DEFAULT 250`,
  `ALTER TABLE profile ADD COLUMN themeId TEXT NOT NULL DEFAULT 'brainup'`,
  `ALTER TABLE profile ADD COLUMN schoolLevel TEXT`,
  `ALTER TABLE profile ADD COLUMN appearance TEXT NOT NULL DEFAULT 'light'`,
  `ALTER TABLE profile ADD COLUMN schoolYear TEXT`,
  `ALTER TABLE profile ADD COLUMN calm INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE users ADD COLUMN seeded_at INTEGER`,
  // Papel da conta: aluno (padrão) ou professor — o professor cai na área
  // /professor e nunca no app do aluno.
  `ALTER TABLE profile ADD COLUMN role TEXT NOT NULL DEFAULT 'student'`,
  // Comprovação de professor: registro funcional digitado na criação da conta.
  `ALTER TABLE profile ADD COLUMN teacher_registry TEXT`,
  // Nome exibido vem da sessão de login; guardado aqui para o painel do
  // professor listar os alunos da turma.
  `ALTER TABLE users ADD COLUMN display_name TEXT`,
  // Foco do simulado (matéria/conteúdo escolhidos na montagem): linhas antigas
  // ficam NULL e continuam valendo como simulado "sem foco".
  `ALTER TABLE mock_scores ADD COLUMN subject TEXT`,
  `ALTER TABLE mock_scores ADD COLUMN topic TEXT`,
  // Código que o aluno entrega ao responsável (mesma lógica do código de
  // turma do professor): guardado no perfil, gerado sob demanda.
  `ALTER TABLE profile ADD COLUMN family_code TEXT`,
  // Nota por competência da redação (evolução "minha organização subiu").
  // Linhas antigas ficam NULL e aparecem só com a nota total.
  `ALTER TABLE essays ADD COLUMN competences TEXT`,
  // Acessibilidade (Configurações → Acessibilidade): tamanho do texto,
  // leitura fácil (fonte dislexia) e alto contraste — preferências da conta.
  `ALTER TABLE profile ADD COLUMN text_size TEXT NOT NULL DEFAULT 'normal'`,
  `ALTER TABLE profile ADD COLUMN easy_read INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE profile ADD COLUMN high_contrast INTEGER NOT NULL DEFAULT 0`,
  // De onde veio o baralho: publicação do professor na turma (NULL nos que o
  // aluno criou) — é o que marca "já importado" sem tabela extra.
  `ALTER TABLE decks ADD COLUMN class_deck_id TEXT`,
  // Autorização de conta de professor: enquanto teacher_pending = 1 o painel
  // fica fechado e /api/teacher/* responde 403, até o link do e-mail ser usado.
  // teacher_token é o token de um uso só enviado no e-mail de autorização.
  `ALTER TABLE profile ADD COLUMN teacher_pending INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE profile ADD COLUMN teacher_token TEXT`,
  `ALTER TABLE profile ADD COLUMN teacher_requested_at INTEGER`,
  // Revisão espaçada FSRS: estabilidade (dias até 90% de retenção) e
  // dificuldade (1–10) de cada cartão. Linhas antigas ficam NULL e ganham o
  // estado na primeira revisão depois da migração.
  `ALTER TABLE card_progress ADD COLUMN stability REAL`,
  `ALTER TABLE card_progress ADD COLUMN difficulty REAL`,
  // Consentimento de responsável (LGPD, menores): quem criou a conta declara
  // o vínculo e o contato do responsável. Guardado com data porque é prova
  // registral (e o backup /account/export leva junto — é dado do titular).
  `ALTER TABLE profile ADD COLUMN guardian_name TEXT`,
  `ALTER TABLE profile ADD COLUMN guardian_email TEXT`,
  `ALTER TABLE profile ADD COLUMN guardian_link TEXT`,
  `ALTER TABLE profile ADD COLUMN consent_at INTEGER`,
  // Compartilhar baralho por link público (somente-leitura): token opaco na
  // própria linha do baralho — NULL = desligado. O link /baralho/<token> só
  // expõe título, termo e definição; progresso e dono nunca saem da sessão.
  `ALTER TABLE decks ADD COLUMN share_token TEXT`,
  // Lookup do link público pelo token (sem ele, toda visita varre a tabela).
  `CREATE INDEX IF NOT EXISTS decks_share ON decks(share_token)`,
]

// Digest semanal da família: quando o último e-mail saiu (1 linha por conta
// de responsável) — é o que segura a cadência de 7 dias do resumo por e-mail.
SCHEMA.push(
  `CREATE TABLE IF NOT EXISTS family_digests (
    family_sub TEXT PRIMARY KEY,
    sent_at INTEGER NOT NULL
  )`,
)

let ready: Promise<void> | undefined

export function ensureSchema(db: D1Database): Promise<void> {
  ready ??= db
    .batch(SCHEMA.map((sql) => db.prepare(sql)))
    .then(async () => {
      for (const sql of MIGRATIONS) {
        try {
          await db.prepare(sql).run()
        } catch (error) {
          // Already applied (SQLite: "duplicate column name"). Any other error
          // is logged but never blocks the schema: queries report it per route.
          if (!/duplicate column/i.test(String((error as Error).message))) console.error('migration failed:', sql, error)
        }
      }
    })
    .then(
      () => undefined,
      (error) => {
        ready = undefined
        throw error
      },
    )
  return ready
}

// One-shot factory reset for every account: it deletes all rows from all user
// tables (and the card images in R2), so each account behaves exactly like a
// brand-new sign-in — welcome chat, welcome deck, no progress, no profile.
// KEEP_SUBS are exempt: those accounts keep their data, points and purchases.
// A marker in app_meta makes it run once per database; bump the key to repeat.
const RESET_MARKER = 'reset_all_accounts_v2'
/** Subs preservados no reset geral — todo o resto recomeça do zero. */
const KEEP_SUBS = ['yBnpmEjyFMwLkT-6ghkFA0walwARfNRLf8FYiJDId5Q']
export const USER_TABLES = [
  'sessions',
  'card_progress',
  'cards',
  'deck_interests',
  'decks',
  'interests',
  'difficulties',
  'goals',
  'reward_awards',
  'reward_items',
  'activities',
  'activity_scores',
  'activity_extras',
  'extra_scores',
  'book_picks',
  'book_states',
  'student_notes',
  'profile',
  'student_profile',
  'ai_history',
  'memory_sets',
  'extra_interests',
  'memory_topic_sets',
  'play_logs',
  'class_members',
  'classes',
  'mock_scores',
  'essays',
  'assignment_done',
  'topic_scores',
  'users',
]
// Tabelas de usuário SEM coluna owner_sub — ficam fora do USER_TABLES porque
// `DELETE ... WHERE owner_sub = ?` falharia e derrubaria a exclusão inteira
// (um batch só: nada seria apagado). São tratadas à parte em cada apagador:
// o dono da tarefa é teacher_sub; family_links aponta para os dois lados.
let resetChecked = false

export async function resetAllAccountsOnce(db: D1Database, files?: R2Bucket): Promise<void> {
  if (resetChecked) return
  const marker = await db.prepare(`SELECT value FROM app_meta WHERE key = ?`).bind(RESET_MARKER).first()
  if (marker) {
    resetChecked = true
    return
  }
  // R2 first: if anything after this fails, the keys are still in the cards
  // table and the next request simply retries the whole reset.
  const keepSql = KEEP_SUBS.length > 0 ? ` AND owner_sub NOT IN (${KEEP_SUBS.map(() => '?').join(',')})` : ''
  const images = await db.prepare(`SELECT image_key FROM cards WHERE image_key IS NOT NULL${keepSql}`).bind(...KEEP_SUBS).all<{ image_key: string }>()
  const keys = images.results.map((r) => r.image_key)
  if (files && keys.length > 0) {
    for (let i = 0; i < keys.length; i += 1000) await files.delete(keys.slice(i, i + 1000))
  }
  const keepTeacherSql =
    KEEP_SUBS.length > 0 ? ` AND teacher_sub NOT IN (${KEEP_SUBS.map(() => '?').join(',')})` : ''
  await db.batch([
    ...USER_TABLES.map((table) => db.prepare(`DELETE FROM ${table} WHERE 1=1${keepSql}`).bind(...KEEP_SUBS)),
    // O mesmo, para as duas tabelas sem owner_sub (dono em teacher_sub e
    // vínculos de família nos dois lados).
    db.prepare(`DELETE FROM assignments WHERE 1=1${keepTeacherSql}`).bind(...KEEP_SUBS),
    db.prepare(`DELETE FROM family_links WHERE 1=1`),
    db.prepare(`DELETE FROM class_decks WHERE 1=1${keepTeacherSql}`).bind(...KEEP_SUBS),
    // Vínculos que apontam para turmas que já não existem mais.
    db.prepare(`DELETE FROM class_members WHERE class_id NOT IN (SELECT id FROM classes)`),
    db.prepare(`DELETE FROM class_decks WHERE class_id NOT IN (SELECT id FROM classes)`),
  ])
  await db.prepare(`INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)`).bind(RESET_MARKER, String(Date.now())).run()
  resetChecked = true
  console.log(`reset: dados apagados de todas as contas, menos ${KEEP_SUBS.length} preservada(s) (${keys.length} imagens removidas)`)
}

// One account's full erase (delete-account): the same tables as the global
// reset, scoped to its owner, plus its card images in R2. The sign-in identity
// is untouched — signing in again looks exactly like a brand-new account.
/** Acertos por tópico: some por questão (desafio diário) ou por placar
 *  (simulado focado) — a base do mapa de progresso por tópico (Trilha). */
export async function addTopicScore(
  db: D1Database,
  owner: string,
  subject: string,
  topic: string,
  correct: number,
  total: number,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO topic_scores (owner_sub, subject, topic, correct, total, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(owner_sub, subject, topic) DO UPDATE SET
         correct = topic_scores.correct + excluded.correct,
         total = topic_scores.total + excluded.total,
         updated_at = excluded.updated_at`,
    )
    .bind(owner, subject, topic, correct, total, now())
    .run()
}

export async function wipeUser(db: D1Database, files: R2Bucket | undefined, owner: string): Promise<void> {
  const images = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND image_key IS NOT NULL`).bind(owner).all<{ image_key: string }>()
  const keys = images.results.map((r) => r.image_key)
  if (files && keys.length > 0) {
    for (let i = 0; i < keys.length; i += 1000) await files.delete(keys.slice(i, i + 1000))
  }
  // Turmas deste professor somem, e com elas os vínculos dos alunos nelas.
  await db.prepare(`DELETE FROM class_members WHERE class_id IN (SELECT id FROM classes WHERE owner_sub = ?)`).bind(owner).run()
  // As duas tabelas sem owner_sub: a tarefa nasce do professor (teacher_sub) e
  // o vínculo de família aponta para aluno E responsável — apaga dos dois lados,
  // senão o responsável ficaria com um chip de aluno órfão (ou herdaria os
  // vínculos ao entrar de novo na mesma identidade).
  await db.batch([
    db.prepare(`DELETE FROM assignments WHERE teacher_sub = ?`).bind(owner),
    db.prepare(`DELETE FROM class_decks WHERE teacher_sub = ?`).bind(owner),
    db.prepare(`DELETE FROM family_links WHERE family_sub = ? OR student_sub = ?`).bind(owner, owner),
  ])
  await db.batch(USER_TABLES.map((table) => db.prepare(`DELETE FROM ${table} WHERE owner_sub = ?`).bind(owner)))
  console.log(`account: conta apagada (${keys.length} imagens removidas)`)
}

export const requireDb: MiddlewareHandler<AppContext> = async (c, next) => {
  const db = c.env.DB
  if (!db) {
    return c.json({ error: 'database_missing', message: 'Os dados deste app ainda não estão prontos.' }, 503)
  }
  await ensureSchema(db)
  await resetAllAccountsOnce(db, c.env.FILES)
  c.set('db', db)
  await next()
}

export const id = () => crypto.randomUUID()
export const now = () => Date.now()

export function hueFor(text: string): number {
  let h = 0
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

type Row = Record<string, unknown>

export const DECK_SELECT = `
  SELECT d.*,
    (SELECT COUNT(*) FROM cards c WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub) AS card_count,
    (SELECT COUNT(*) FROM card_progress p WHERE p.deck_id = d.id AND p.owner_sub = d.owner_sub AND p.mastery >= 80) AS mastered,
    (SELECT COALESCE(AVG(COALESCE(p.mastery, 0)), 0) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub) AS mastery,
    (SELECT COUNT(*) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub AND (p.next_due IS NULL OR p.next_due <= ?)) AS due_count,
    t.interest AS interest
  FROM decks d LEFT JOIN deck_interests t ON t.deck_id = d.id AND t.owner_sub = d.owner_sub`

export function mapDeck(r: Row) {
  return {
    id: r.id as string,
    title: r.title as string,
    description: (r.description as string | null) ?? null,
    interest: (r.interest as string | null) ?? null,
    hue: Number(r.hue ?? 250),
    cardCount: Number(r.card_count ?? 0),
    mastered: Number(r.mastered ?? 0),
    mastery: Math.round(Number(r.mastery ?? 0)),
    dueCount: Number(r.due_count ?? 0),
    lastStudiedAt: r.last_studied_at === null || r.last_studied_at === undefined ? null : Number(r.last_studied_at),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    // Link público ligado (null = compartilhamento desligado).
    shareToken: (r.share_token as string | null) ?? null,
  }
}

export const CARD_SELECT = `
  SELECT c.*, p.correct, p.incorrect, p.streak, p.mastery, p.next_due, p.last_seen
  FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id`

export function mapCard(r: Row) {
  return {
    id: r.id as string,
    deckId: r.deck_id as string,
    term: r.term as string,
    definition: r.definition as string,
    hasImage: Boolean(r.image_key),
    position: Number(r.position ?? 0),
    progress: {
      correct: Number(r.correct ?? 0),
      incorrect: Number(r.incorrect ?? 0),
      streak: Number(r.streak ?? 0),
      mastery: Number(r.mastery ?? 0),
      nextDue: r.next_due === null || r.next_due === undefined ? null : Number(r.next_due),
      lastSeen: r.last_seen === null || r.last_seen === undefined ? null : Number(r.last_seen),
    },
  }
}

export function mapSession(r: Row) {
  const total = Number(r.total)
  const score = Number(r.score)
  return {
    id: r.id as string,
    deckId: r.deck_id as string,
    deckTitle: (r.deck_title as string | undefined) ?? undefined,
    mode: r.mode as 'flashcards' | 'learn' | 'match',
    score,
    total,
    accuracy: total ? Math.round((score / total) * 100) : 0,
    durationMs: Number(r.duration_ms ?? 0),
    createdAt: Number(r.created_at),
  }
}

/**
 * Sequência com o Escudo da loja: quem comprou "streak-shield" não perde a
 * sequência por UMA falha no meio — se ele estuda hoje, ontem em branco não
 * quebra a run anterior (o dia perdido é pulado). O escudo é permanente, então
 * todas as telas (/me, Progresso, Conquistas) calculam a mesma sequência.
 */
export async function streakWithShield(
  db: D1Database,
  owner: string,
  days: Set<string>,
): Promise<{ current: number; longest: number }> {
  const base = streakFrom(days)
  const key = (d: Date) => d.toISOString().slice(0, 10)
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  // The shield only helps when there IS a gap: studied today, yesterday blank.
  if (!days.has(key(today)) || days.has(key(yesterday))) return base
  const shield = await db
    .prepare(`SELECT 1 AS ok FROM reward_items WHERE owner_sub = ? AND item_id = 'streak-shield'`)
    .bind(owner)
    .first()
  if (!shield) return base
  // Run ending the day before yesterday: bridge over the one missed day.
  const cursor = new Date(today)
  cursor.setUTCDate(cursor.getUTCDate() - 2)
  let run = 0
  while (days.has(key(cursor))) {
    run++
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }
  if (run === 0) return base
  return { current: run + 1, longest: Math.max(base.longest, run + 1) }
}

/** Consecutive days with at least one session, ending today or yesterday. */
export function streakFrom(days: Set<string>): { current: number; longest: number } {
  const key = (d: Date) => d.toISOString().slice(0, 10)
  const cursor = new Date()
  cursor.setUTCHours(0, 0, 0, 0)
  if (!days.has(key(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1)
  let current = 0
  while (days.has(key(cursor))) {
    current++
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }
  const sorted = [...days].sort()
  let longest = 0
  let run = 0
  let previous: string | null = null
  for (const day of sorted) {
    if (previous) {
      const prev = new Date(previous)
      prev.setUTCDate(prev.getUTCDate() + 1)
      run = key(prev) === day ? run + 1 : 1
    } else run = 1
    longest = Math.max(longest, run)
    previous = day
  }
  return { current, longest: Math.max(longest, current) }
}

/* ----------------------- Dias de estudo (régua única) ----------------------- */

/**
 * O que conta como um "dia de estudo": qualquer registro real de atividade —
 * desafio do dia, sessão de cartões, atividade extra (Associar/Ordenar/
 * Classificar), simulado e redação.
 *
 * Cada tela montava essa lista por conta própria (e sempre só com desafio +
 * sessão), então os números divergiam entre si e ficavam abaixo da realidade:
 * quem estudou um dia e fez um simulado no outro aparecia com 1 dia no boletim
 * da família, na missão semanal e na sequência. Todas as contagens passam por
 * aqui para baterem.
 */
const STUDY_DAY_SOURCES = [
  { table: 'activity_scores', day: 'day', direct: true },
  { table: 'extra_scores', day: 'day', direct: true },
  { table: 'mock_scores', day: 'day', direct: true },
  { table: 'sessions', day: `date(created_at / 1000, 'unixepoch')`, direct: false },
  { table: 'essays', day: `date(created_at / 1000, 'unixepoch')`, direct: false },
] as const

export type StudyDaysRange = {
  /** Nas fontes com dia próprio vira `day >= since.day`; nas outras, `created_at >= since.ms`. */
  since?: { day: string; ms: number }
  /** Mesma régua no fim da janela (relatório mensal usa `day < fim`). */
  until?: { day: string; ms: number }
}

/** União dos dias de estudo com dono e janela — usar como subquery:
 *  `SELECT DISTINCT day FROM (${sql})`. Os params saem na mesma ordem.
 *
 *  ATENÇÃO: o D1 recusa mais de 5 blocos no mesmo compound SELECT (SQLITE_ERROR
 *  "too many terms in compound SELECT"), e esta união já está nas 5 — uma
 *  sexta fonte de estudo precisa dividir em duas frases no batch, como o
 *  `lastSeenRows` do painel do professor faz. */
export function studyDaysSql(owners: string[], range?: StudyDaysRange): { sql: string; params: (string | number)[] } {
  const params: (string | number)[] = []
  // Ninguém para contar: subquery vazia e válida (evita `IN ()`, que o SQLite rejeita).
  if (owners.length === 0) return { sql: `SELECT NULL AS owner_sub, NULL AS day FROM sqlite_master WHERE 1 = 0`, params }
  const list = owners.map(() => '?').join(',')
  const branches = STUDY_DAY_SOURCES.map((source) => {
    const where = [`owner_sub IN (${list})`]
    owners.forEach((owner) => params.push(owner))
    const at = source.direct ? 'day' : 'created_at'
    if (range?.since) {
      where.push(`${at} >= ?`)
      params.push(source.direct ? range.since.day : range.since.ms)
    }
    if (range?.until) {
      where.push(`${at} < ?`)
      params.push(source.direct ? range.until.day : range.until.ms)
    }
    return `SELECT owner_sub, ${source.day} AS day FROM ${source.table} WHERE ${where.join(' AND ')}`
  })
  return { sql: branches.join('\nUNION ALL '), params }
}

/** Dias de estudo por dono (janela opcional) numa consulta só. */
export async function studyDaysByOwner(
  db: D1Database,
  owners: string[],
  range?: StudyDaysRange,
): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>()
  if (owners.length === 0) return out
  const { sql, params } = studyDaysSql(owners, range)
  const rows = await db
    .prepare(`SELECT DISTINCT owner_sub, day FROM (${sql})`)
    .bind(...params)
    .all<{ owner_sub: string; day: string }>()
  for (const row of rows.results) {
    if (!out.has(row.owner_sub)) out.set(row.owner_sub, new Set())
    out.get(row.owner_sub)!.add(row.day)
  }
  return out
}

/** Dias de estudo de um dono (janela opcional). */
export async function studyDays(db: D1Database, owner: string, range?: StudyDaysRange): Promise<Set<string>> {
  const map = await studyDaysByOwner(db, [owner], range)
  return map.get(owner) ?? new Set<string>()
}
