// Types shared by the Worker (src/worker) and the app (src/app).

export const BRAND = 'BrainUp'

export type StudyMode = 'flashcards' | 'learn' | 'match'

/** The learning interests a student can pick; drives the personalised library. */
export const INTERESTS = ['Esporte', 'Games', 'Arte', 'Música', 'Ciências', 'Matemática', 'História', 'Idiomas'] as const

/** School stage, asked in the welcome chat (BNCC: fundamental 1/2 e médio). */
export const SCHOOL_LEVELS = [
  { id: 'fundamental1', label: 'Ensino Fundamental 1', hint: '1º ao 5º ano' },
  { id: 'fundamental2', label: 'Ensino Fundamental 2', hint: '6º ao 9º ano' },
  { id: 'medio', label: 'Ensino Médio', hint: '1ª a 3ª série' },
] as const

export type SchoolLevel = (typeof SCHOOL_LEVELS)[number]['id']

/**
 * The exact year the student is in — asked in the welcome chat so the base
 * decks carry the content actually studied that year (BNCC synthesis).
 */
export const SCHOOL_YEARS = [
  { id: 'ef1-1', label: '1º ano', stage: 'Ensino Fundamental 1', level: 'fundamental1' },
  { id: 'ef1-2', label: '2º ano', stage: 'Ensino Fundamental 1', level: 'fundamental1' },
  { id: 'ef1-3', label: '3º ano', stage: 'Ensino Fundamental 1', level: 'fundamental1' },
  { id: 'ef1-4', label: '4º ano', stage: 'Ensino Fundamental 1', level: 'fundamental1' },
  { id: 'ef1-5', label: '5º ano', stage: 'Ensino Fundamental 1', level: 'fundamental1' },
  { id: 'ef2-6', label: '6º ano', stage: 'Ensino Fundamental 2', level: 'fundamental2' },
  { id: 'ef2-7', label: '7º ano', stage: 'Ensino Fundamental 2', level: 'fundamental2' },
  { id: 'ef2-8', label: '8º ano', stage: 'Ensino Fundamental 2', level: 'fundamental2' },
  { id: 'ef2-9', label: '9º ano', stage: 'Ensino Fundamental 2', level: 'fundamental2' },
  { id: 'em-1', label: '1ª série', stage: 'Ensino Médio', level: 'medio' },
  { id: 'em-2', label: '2ª série', stage: 'Ensino Médio', level: 'medio' },
  { id: 'em-3', label: '3ª série', stage: 'Ensino Médio', level: 'medio' },
] as const

export type SchoolYear = (typeof SCHOOL_YEARS)[number]['id']

/** Light or dark interface mode, saved per account. */
export type Appearance = 'light' | 'dark'

/** Tamanho do texto da interface (acessibilidade). */
export type TextSize = 'normal' | 'large' | 'xlarge'

/** Subjects covered in Brazilian public schools (BNCC / BNCC-base). */
export const SUBJECTS = [
  'Língua Portuguesa',
  'Redação',
  'Matemática',
  'Ciências',
  'Biologia',
  'Química',
  'Física',
  'História',
  'Geografia',
  'Filosofia',
  'Sociologia',
  'Inglês',
  'Arte',
  'Educação Física',
] as const

// Inglês e Redação em todos os anos do Fundamental, a pedido da escola — a
// BNCC prevê inglês do 6º ano em diante, aqui vale o que a escola cobra.
const EF1_SUBJECTS = ['Língua Portuguesa', 'Redação', 'Matemática', 'Ciências', 'História', 'Geografia', 'Inglês', 'Arte', 'Educação Física'] as const
const EF2_SUBJECTS = EF1_SUBJECTS
// No "Ciências" in high school: it splits into Biologia, Química e Física.
const EM_SUBJECTS = SUBJECTS.filter((s) => s !== 'Ciências')

/** Which subjects exist for a given year (LDB/BNCC + Inglês e Redação em todos
 *  os anos; Biologia/Química/Física só no Ensino Médio). Null = sem ano. */
export function subjectsForYear(year: string | null | undefined): readonly string[] {
  if (year?.startsWith('ef1-')) return EF1_SUBJECTS
  if (year?.startsWith('ef2-')) return EF2_SUBJECTS
  if (year?.startsWith('em-')) return EM_SUBJECTS
  return SUBJECTS
}

/** Every year of the student's stage up to and including their own, ascending:
 *  the content they have already been taught (9º → 6º, 7º, 8º, 9º). */
export function stageYearsUpTo(year: string | null | undefined): (typeof SCHOOL_YEARS)[number][] {
  if (!year) return []
  const index = SCHOOL_YEARS.findIndex((y) => y.id === year)
  if (index < 0) return []
  const stage = SCHOOL_YEARS[index].stage
  return SCHOOL_YEARS.slice(0, index + 1).filter((y) => y.stage === stage)
}

/** Display names for the study modes, shared by the deck and stats screens. */
export const MODE_LABEL: Record<StudyMode, string> = {
  flashcards: 'Cartões',
  learn: 'Aprender',
  match: 'Associar',
}

/** Ready-made colour themes: each one sets the accent family and page tint. */
export interface Theme {
  id: string
  name: string
  accent: string
  accentSoft: string
  accentDeep: string
  bg: string
  /** Price in achievement points; absent = free for every account. */
  price?: number
}

export const THEMES: Theme[] = [
  // Acessibilidade (2026-11): todos os accents passam em WCAG AA (4.5) —
  // como texto sobre o próprio tema E como fundo de botão com texto branco —
  // e o deep (hover do botão primário) também. Escurecidos no matiz original.
  { id: 'brainup', name: 'Azul BrainUp', accent: '#0a69af', accentSoft: '#cfe7fa', accentDeep: '#095e9f', bg: '#dcecfb' },
  { id: 'roxo', name: 'Roxo', accent: '#5e3aee', accentSoft: '#ddd6fe', accentDeep: '#5734d6', bg: '#e6e1fd' },
  { id: 'verde', name: 'Verde', accent: '#0f744e', accentSoft: '#c7eedd', accentDeep: '#0d6e49', bg: '#d8f2e7' },
  { id: 'laranja', name: 'Laranja', accent: '#995404', accentSoft: '#fde0c0', accentDeep: '#8a4a03', bg: '#fcecd9' },
  { id: 'rosa', name: 'Rosa', accent: '#b32164', accentSoft: '#fbcfe2', accentDeep: '#a02459', bg: '#fce0ec' },
  { id: 'turquesa', name: 'Turquesa', accent: '#0a707a', accentSoft: '#c3ebee', accentDeep: '#08606b', bg: '#d5eff1' },
  { id: 'vermelho', name: 'Vermelho', accent: '#b82d2d', accentSoft: '#fbd5d2', accentDeep: '#a12727', bg: '#fbe2df' },
  { id: 'dourado', name: 'Dourado', accent: '#886208', accentSoft: '#f8e7b8', accentDeep: '#7a5607', bg: '#faefd2' },
  // Premium themes: locked until bought with achievement points (Conquistas → Loja).
  { id: 'galaxia', name: 'Galáxia', accent: '#7841f5', accentSoft: '#ede9fe', accentDeep: '#6d28d9', bg: '#eeeafd', price: 80 },
  { id: 'nebulosa', name: 'Nebulosa', accent: '#c3207c', accentSoft: '#fde3f1', accentDeep: '#b82578', bg: '#fdeaf6', price: 120 },
  { id: 'aurora', name: 'Aurora', accent: '#077893', accentSoft: '#cffafe', accentDeep: '#0e7490', bg: '#e0f5fb', price: 160 },
]

export const DEFAULT_THEME = THEMES[0].id

export interface Deck {
  id: string
  title: string
  description: string | null
  interest: string | null
  hue: number
  cardCount: number
  mastered: number
  mastery: number
  dueCount: number
  lastStudiedAt: number | null
  createdAt: number
  updatedAt: number
  /** Link público ligado (token) ou null quando ninguém pode abrir. */
  shareToken: string | null
}

/** Baralho aberto por link público (GET /decks/shared/:token): somente
 *  leitura — título, descrição e os pares de estudo. Sem progresso, sessões,
 *  imagens ou qualquer dado de quem compartilhou. */
export interface SharedDeck {
  deck: { id: string; title: string; description: string | null; hue: number; cardCount: number }
  cards: { id: string; term: string; definition: string }[]
}

/** Baralho publicado pelo professor para a turma (snapshot do baralho dele).
 *  O aluno vê em Cartões e importa para os próprios baralhos — `imported`
 *  existe só do lado do aluno. */
export interface ClassDeck {
  id: string
  title: string
  description: string | null
  interest: string | null
  cardCount: number
  createdAt: number
  /** Lado do aluno: true quando ele já tem esse baralho. */
  imported?: boolean
}

export interface Card {
  id: string
  deckId: string
  term: string
  definition: string
  hasImage: boolean
  position: number
  progress: { correct: number; incorrect: number; streak: number; mastery: number; nextDue: number | null; lastSeen: number | null }
}

export interface Session {
  id: string
  deckId: string
  deckTitle?: string
  mode: StudyMode
  score: number
  total: number
  accuracy: number
  durationMs: number
  createdAt: number
}

/** Papel da conta: o aluno usa o app de estudo; o professor cai na área
 *  /professor, com acesso só ao progresso dos alunos vinculados. */
export type Role = 'student' | 'teacher' | 'family'

export interface Me {
  user: { sub: string; name?: string; email?: string; picture?: string }
  streak: number
  seeded: boolean
  onboarded: boolean
  role: Role
  /** Comprovação digitada na criação da conta de professor (só para professors). */
  registry: string | null
  /** Conta de professor criada, esperando o aceite do e-mail de autorização. */
  teacherPending: boolean
  /** O servidor está pedindo autorização por e-mail para criar conta de professor. */
  teacherApproval: boolean
  interests: string[]
  /** Free-text favourites added in Settings: games, music, art, shows… */
  extraInterests: string[]
  capabilities: { database: boolean; files: boolean; auth: 'freebuff' | 'development' }
  themeHue: number
  themeId: string
  appearance: Appearance
  /** Fewer animations and movements (less stimulation), set by the monitor. */
  calm: boolean
  /** Acessibilidade: tamanho do texto, leitura fácil e alto contraste. */
  textSize: TextSize
  easyRead: boolean
  highContrast: boolean
  schoolLevel: SchoolLevel | null
  schoolYear: SchoolYear | null
  difficulties: string[]
  /** The student's identification card: school, class and enrollment number. */
  identification: { school: string; className: string; number: string }
  goals: { id: string; title: string; completed: boolean }[]
}

/** Uma turma do professor, com o código de 6 caracteres que os alunos digitam. */
export interface TeacherClass {
  id: string
  school: string
  className: string
  code: string
  members: number
  createdAt: number
}

/** Resumo de cada aluno vinculado, listado no painel do professor. */
export interface ClassStudentSummary {
  sub: string
  name: string
  className: string
  streak: number
  sessions: number
  lastSeenAt: number | null
  /** Dias com estudo registrado (sessão ou desafio) — base do acompanhamento. */
  days: number
  /** Dias com lista de livros gerada (leitura da semana para a família). */
  booksDays: number
  /** Melhor e último simulado, em % (null = nunca fez). */
  mock: { best: number; last: number } | null
  /** Tarefas da turma: feitas, no total e com prazo vencido. */
  assignments: { done: number; total: number; late: number }
}

/** Uma linha do relatório mensal: o mês inteiro de um aluno, agregado. */
export interface MonthlyReportItem {
  sub: string
  name: string
  className: string
  /** Dias com estudo registrado no mês (sessão ou desafio). */
  days: number
  minutes: number
  /** Desafios diários feitos, acertos e total de questões. */
  challenges: number
  correct: number
  total: number
  /** Dias com lista de livros no mês. */
  books: number
  /** Melhor simulado do mês em % (null = nenhum). */
  mockBest: number | null
  /** Tarefas entregues no mês e vencidas sem entrega. */
  done: number
  late: number
}

export interface MonthlyReportTotals {
  students: number
  days: number
  minutes: number
  challenges: number
  correct: number
  total: number
  books: number
  mockBest: number | null
  done: number
  late: number
}

/** Relatório mensal da turma para a coordenação (um mês por vez). */
export interface MonthlyReport {
  month: string
  items: MonthlyReportItem[]
  totals: MonthlyReportTotals
}

/** Uma turma no agregado da escola: só números, nunca nome de aluno. */
export interface SchoolClassStat {
  id: string
  name: string
  students: number
  /** Alunos com alguma atividade nos últimos 7 dias. */
  activeWeek: number
  assignments: number
  assignmentsDone: number
}

/** Relatório agregado da escola para a coordenação: todas as turmas com o
 *  mesmo nome de escola, numa página só, do jeito que a reunião pergunta. */
export interface SchoolReport {
  school: string
  items: SchoolClassStat[]
  totals: {
    classes: number
    students: number
    activeWeek: number
    assignments: number
    assignmentsDone: number
    /** Domínio médio dos cartões (0–100). */
    mastery: number
  }
  generatedAt: number
}

/** Detalhe de um aluno: progresso + perfil de estudo — nunca o perfil inteiro
 *  (sem e-mail, matrícula, chat, pontos ou configurações do aluno). */
export interface ClassStudentDetail {
  sub: string
  name: string
  streak: number
  sessions: number
  minutes: number
  activities: { challenges: number; correct: number; total: number; extras: number }
  cardsMastered: number
  cardsTotal: number
  goals: { done: number; total: number }
  schoolYear: SchoolYear | null
  interests: string[]
  difficulties: string[]
  lastSeenAt: number | null
  /** Dias com estudo registrado (sessão ou desafio). */
  days: number
  /** Leituras: dias com lista gerada e a última data (YYYY-MM-DD). */
  books: { days: number; last: string | null }
  /** Simulados feitos: melhor e último placar em %. */
  mock: { best: number; last: number; attempts: number } | null
  /** Tarefas da turma deste aluno, uma a uma. */
  assignments: { done: number; total: number; late: number; list: { id: string; title: string; dueDay: string | null; status: AssignmentStatus }[] }
  /** Anotação particular do professor sobre este aluno (só ele vê). */
  note: string
}

export interface Stats {
  streak: number
  longestStreak: number
  sessions: number
  cardsMastered: number
  cardsTotal: number
  minutes: number
  /** Daily challenges answered: how many days, and total hits. Extras are
   *  counted separately (one best result per day and kind). */
  activities: { challenges: number; correct: number; total: number; extras: number }
  days: { date: string; sessions: number; minutes: number; accuracy: number | null; activityAccuracy: number | null }[]
  recent: Session[]
  decks: { id: string; title: string; hue: number; mastery: number; cardCount: number }[]
  /** Daily challenges answered, newest first, with the subjects practised. */
  activityHistory: { day: string; correct: number; total: number; subjects: string[] }[]
  /** Extra activities (Associar/Ordenar/Classificar): best of day, newest first. */
  extraHistory: { day: string; kind: ExtraActivityKind; correct: number; total: number; subject: string | null }[]
  /** Brincar: calm-game rounds logged, by type and content (one row per day). */
  play: {
    rounds: number
    byGame: { memory: number; sequence: number; shapes: number; columns: number }
    /** Memory-game contents used: emojis or AI content (source + topic). */
    contents: { source: string; topic: string; plays: number }[]
    /** Longest sequence the student repeated without a miss. */
    bestSequence: number
    recent: { day: string; game: string; source: string; topic: string; plays: number; detail: number; createdAt: number }[]
  }
}

export interface SessionResult {
  cardId: string
  correct: boolean
}

/** Um cartão da fila única de revisão (vencidos de todos os baralhos). */
export interface ReviewCard {
  id: string
  deckId: string
  deckTitle: string
  hue: number
  term: string
  definition: string
  hasImage: boolean
  /** Próxima revisão programada (ms) — null = cartão novo, nunca visto. */
  due: number | null
}

/** One question of the daily Duolingo-style challenge (AI-generated). */
export interface ActivityQuestion {
  kind: 'mc' | 'tf' | 'fill'
  subject: string | null
  /** Tópico do ano (curriculum), quando a IA consegue apontar — base da Trilha. */
  topic?: string | null
  prompt: string
  options: string[]
  answer: number
  explanation: string | null
}

/** Um tópico do mapa de progresso: acertos somados em todas as fontes. */
export interface TopicProgress {
  topic: string
  correct: number
  total: number
  /** dominado = ≥80% com pelo menos 4 questões; estudando = algum dado. */
  status: 'novo' | 'estudando' | 'dominado'
}

export interface SubjectProgress {
  subject: string
  correct: number
  total: number
  topics: TopicProgress[]
}

/** Mapa de progresso por tópico (seção Trilha de Atividades), matéria por matéria. */
export interface StudyProgress {
  year: SchoolYear | null
  subjects: SubjectProgress[]
}

/** Today's challenge and the student's best result so far. */
export interface ActivityDay {
  day: string
  questions: ActivityQuestion[]
  score: { correct: number; total: number } | null
  /** Foco confirmado pelo servidor (matéria escolhida pelo aluno, se houver). */
  focus: { subject: string | null }
}

/** Uma questão errada guardada no caderno de erros (desafio do dia). */
export interface Mistake {
  id: string
  day: string
  subject: string
  topic: string
  prompt: string
  options: string[]
  /** Índice da alternativa que ele marcou (−1 quando não veio o detalhe). */
  chosen: number
  /** Índice da resposta certa. */
  answer: number
  explanation: string | null
  createdAt: number
}

/** Caderno de erros: as questões erradas + o resumo por matéria/tópico. */
export interface MistakesNotebook {
  items: Mistake[]
  topics: { subject: string; topic: string; count: number }[]
}

/** Extra activities in the Atividades tab: three tap-based formats,
 *  generated by the AI from the student's profile and cached per day. */
export type ExtraActivityKind = 'match' | 'order' | 'classify'

export const EXTRA_ACTIVITIES: { id: ExtraActivityKind; title: string; hint: string }[] = [
  { id: 'match', title: 'Associar pares', hint: 'Ligue cada termo ao seu significado.' },
  { id: 'order', title: 'Ordenar', hint: 'Monte a ordem certa, item por item.' },
  { id: 'classify', title: 'Classificar', hint: 'Separe os itens nas categorias certas.' },
]

/** Display name per extra-activity kind (Progresso card, chips). */
export const EXTRA_TITLE: Record<ExtraActivityKind, string> = {
  match: 'Associar pares',
  order: 'Ordenar',
  classify: 'Classificar',
}

/** Avatars in the points store: price 0 = free from the start. */
export interface AvatarOption {
  id: string
  name: string
  emoji: string
  price: number
}

export const AVATARS: AvatarOption[] = [
  { id: 'estrela', name: 'Estrela', emoji: '⭐', price: 0 },
  { id: 'livro', name: 'Leitor', emoji: '📚', price: 0 },
  { id: 'capelo', name: 'Formatura', emoji: '🎓', price: 0 },
  { id: 'raio', name: 'Raio', emoji: '⚡', price: 30 },
  { id: 'foguete', name: 'Foguete', emoji: '🚀', price: 40 },
  { id: 'robo', name: 'Robô', emoji: '🤖', price: 40 },
  { id: 'dragao', name: 'Dragão', emoji: '🐉', price: 50 },
  { id: 'leao', name: 'Leão', emoji: '🦁', price: 50 },
  { id: 'heroi', name: 'Herói', emoji: '🦸', price: 60 },
  { id: 'alien', name: 'Alien', emoji: '👾', price: 60 },
  { id: 'universo', name: 'Universo', emoji: '🌌', price: 70 },
  { id: 'trofeu', name: 'Troféu', emoji: '🏆', price: 80 },
]

/** One achievement: a milestone that pays points once (server decides progress). */
export interface AchievementMeta {
  id: string
  title: string
  description: string
  emoji: string
  points: number
}

export const ACHIEVEMENTS: AchievementMeta[] = [
  { id: 'first-study', title: 'Primeiro passo', description: 'Complete sua primeira sessão de estudo.', emoji: '🌱', points: 10 },
  { id: 'streak-3', title: 'Constância', description: 'Mantenha uma sequência de 3 dias de estudo.', emoji: '🔥', points: 20 },
  { id: 'streak-7', title: 'Semana firme', description: 'Chegue a 7 dias de sequência.', emoji: '📅', points: 50 },
  { id: 'streak-30', title: 'Mês de estudo', description: 'Chegue a 30 dias de sequência.', emoji: '🗓️', points: 150 },
  { id: 'challenges-10', title: 'Desafiante', description: 'Conclua 10 desafios diários.', emoji: '🎯', points: 40 },
  { id: 'perfect', title: 'Dia perfeito', description: 'Acerte um desafio diário inteiro.', emoji: '💯', points: 30 },
  { id: 'mastered-50', title: 'Memória de aço', description: 'Domine 50 cartões (domínio ≥ 80%).', emoji: '🧠', points: 40 },
  { id: 'play-10', title: 'Hora do brincar', description: 'Jogue 10 rodadas na aba Brincar.', emoji: '🎮', points: 20 },
  { id: 'extras-3', title: 'Explorador de formatos', description: 'Jogue Associar, Ordenar e Classificar.', emoji: '🧭', points: 40 },
  { id: 'goals-5', title: 'Meta alcançada', description: 'Cumpra 5 metas suas.', emoji: '✅', points: 30 },
  { id: 'decks-5', title: 'Colecionador', description: 'Tenha 5 baralhos na biblioteca.', emoji: '📚', points: 15 },
  { id: 'minutes-60', title: 'Hora de estudo', description: 'Acumule 60 minutos estudados.', emoji: '⏰', points: 25 },
  { id: 'mock-3', title: 'Modo prova', description: 'Complete 3 simulados.', emoji: '📝', points: 35 },
  { id: 'essay-1', title: 'Escritor em treino', description: 'Tenha 1 redação corrigida pela IA.', emoji: '✍️', points: 30 },
  { id: 'missions-7', title: 'Cumpridor de missões', description: 'Conclua 7 missões diárias.', emoji: '🚩', points: 35 },
]

/** One daily/weekly mission: progress is computed by the server from real
 *  activity; points are claimed once (idempotent via reward_awards). */
export interface Mission {
  id: string
  title: string
  emoji: string
  points: number
  value: number
  target: number
  done: boolean
  claimed: boolean
  weekly?: boolean
}

export interface MissionsDay {
  day: string
  missions: Mission[]
}

/** One attempt of the Simulado (ENEM-style mock exam).
 *  `subject`/`topic` guardam o foco escolhido na montagem (NULL antes disto /
 *  no simulado do dia), para o histórico não misturar matérias sem rótulo. */
export interface MockAttempt {
  day: string
  correct: number
  total: number
  createdAt: number
  subject: string | null
  topic: string | null
}

/** Números da semana que o boletim da família mostra (GET /study/weekly).
 *  Vem junto do texto — o responsável vê o resumo e os dados sem clicar. */
export interface FamilyWeek {
  /** Dias com estudo registrado nos últimos 7 dias. */
  days: number
  minutes: number
  /** Desafios concluídos na semana e o total de acertos deles. */
  challenges: number
  correct: number
  total: number
  /** Listas de leitura geradas na semana (aba Livros). */
  books: number
  /** Cartões dominados (mastery >= 80) no total, não só da semana. */
  mastered: number
}

/** Uma janela de 7 dias no histórico do responsável (GET /family/history):
 *  a mesma régua do boletim, semana por semana, para ver a evolução. Sem
 *  `mastered`, que é um total e não tem histórico. */
export interface FamilyWeekTrend {
  /** Primeiro dia da janela (YYYY-MM-DD). */
  week: string
  /** "28/10 – 03/11" — como a janela aparece na tela. */
  label: string
  /** true só na janela corrente (a mesma que o boletim mostra). */
  current: boolean
  days: number
  minutes: number
  challenges: number
  correct: number
  total: number
  books: number
}

/** Semana da casa: todos os alunos conectados ao responsável somados.
 *  `stats.days` é a união dos dias de cada um — dois filhos no mesmo dia
 *  contam um dia só. */
export interface HouseholdWeek {
  students: number
  /** null quando ainda não há aluno conectado. */
  stats: FamilyWeek | null
  /** A semana de cada aluno, para mostrar quem contribuiu com o quê. */
  kids: { sub: string; name: string; stats: FamilyWeek }[]
}

/** Consentimento de responsável gravado na conta de um menor (LGPD). */
export interface ConsentRecord {
  name: string
  email: string
  link: 'email' | 'other'
  at: number
}

/** O que o onboarding de menor envia ao concluir. */
export interface ConsentInput {
  guardianName: string
  guardianEmail: string
  guardianLink: 'email' | 'other'
  confirm: boolean
}

/** Aluno conectado a uma conta de responsável (área /família), pelo código
 *  que o próprio aluno gerou. */
export interface FamilyStudent {
  sub: string
  name: string
  linkedAt: number
}

/** Números que fazem uma meta se checar sozinha (GET /study/goals/status).
 *  A sequência já vem em `Me.streak`; daqui vêm domínio, tempo de hoje e o
 *  que cada baralho rendeu, para a meta casa ser avaliada com dado real. */
export interface GoalStatus {
  /** Sessões já feitas no modo Aprender ("Terminar uma sessão no modo Aprender"). */
  learnSessions: number
  /** Cartões dominados no total (domínio ≥ 80%). */
  mastered: number
  /** Minutos estudados hoje (todos os baralhos). */
  minutesToday: number
  decks: {
    id: string
    title: string
    interest: string | null
    mastered: number
    minutesToday: number
    /** Dias com sessão neste baralho (últimos 30) — a sequência da meta. */
    days: string[]
  }[]
}

/** Essay correction by the AI: the five ENEM competencies, 0–200 each. */
export interface EssayFeedback {
  competences: { name: string; score: number; comment: string }[]
  total: number
  overall: string
  improvement: string[]
}

export interface EssayRecord {
  id: string
  theme: string
  score: number
  createdAt: number
  /** Nota de cada competência quando guardada (redações antigas: ausente). */
  competences?: { name: string; score: number }[]
}

/** Onde uma tarefa está para um aluno: pendente, prazo vencido ou feita. */
export type AssignmentStatus = 'pendente' | 'atrasada' | 'concluida'

/** Regra única do estado: feita vence prazo vencido, que vence pendente.
 *  O dia é YYYY-MM-DD no fuso do Brasil (mesmo critério das listas de livros). */
export function assignmentStatus(done: boolean, dueDay: string | null, today: string): AssignmentStatus {
  if (done) return 'concluida'
  if (dueDay && dueDay < today) return 'atrasada'
  return 'pendente'
}

/** A task the teacher assigned to a class, with the student's done state. */
export interface Assignment {
  id: string
  className: string
  title: string
  note: string
  dueDay: string | null
  createdAt: number
  done: boolean
  doneCount: number
  memberCount: number
  status: AssignmentStatus
}

/** One row of the class/global ranking (last 7 days drive the position). */
export interface RankingEntry {
  key: string
  name: string
  sessions: number
  streak: number
  minutes: number
  you: boolean
}

export interface RankingBoard {
  scope: 'class' | 'global'
  entries: RankingEntry[]
  total: number
}

/** Full state of Conquistas → Loja: balance, progress and the catalog. */
export interface RewardsState {
  /** Spendable balance: earned − spent. */
  points: number
  earned: number
  spent: number
  /** Equipped avatar id, or null while the student uses the default picture. */
  avatar: string | null
  achievements: {
    id: string
    title: string
    description: string
    emoji: string
    points: number
    value: number
    target: number
    done: boolean
    claimedAt: number | null
  }[]
  items: { id: string; kind: 'theme' | 'avatar' | 'shield'; name: string; price: number; owned: boolean; equipped: boolean }[]
}

/** One generated extra activity (validated on the server before caching). */
export interface ExtraActivity {
  kind: ExtraActivityKind
  day: string
  subject: string | null
  prompt: string
  /** Associar: exactly 4 term/meaning pairs. */
  pairs?: { left: string; right: string }[]
  /** Ordenar: the items in their correct order (the app shuffles them). */
  items?: string[]
  /** Classificar: category names and 6 items, each pointing at one of them. */
  categories?: string[]
  entries?: { text: string; category: number }[]
}

/** One daily book recommendation coming from Open Library. */
export interface BookPick {
  key: string
  title: string
  author: string
  coverId: number | null
  year: number | null
  url: string
  interest: string | null
}

export type BookState = 'lido' | 'quero'

export interface BooksDay {
  day: string
  books: BookPick[]
  stale: boolean
  /** Listas dos dias anteriores (mais recente primeiro) — consulta da família. */
  history: { day: string; books: BookPick[] }[]
  /** O que o aluno já marcou (chave do livro → "li" / "quero ler"). */
  states: Record<string, BookState>
}
