import { hueFor, id } from './db'

const decks: { title: string; description: string; interest: string; cards: [string, string][] }[] = [
  {
    title: 'Espanhol essencial',
    interest: 'Idiomas',
    description: 'As palavras que atravessam um fim de semana na Espanha.',
    cards: [
      ['hola', 'olá'],
      ['gracias', 'obrigado'],
      ['por favor', 'por favor'],
      ['la cuenta', 'a conta'],
      ['¿dónde está?', 'onde fica?'],
      ['la estación', 'a estação'],
      ['el desayuno', 'o café da manhã'],
      ['la cena', 'o jantar'],
      ['agua', 'água'],
      ['vino tinto', 'vinho tinto'],
      ['izquierda', 'esquerda'],
      ['derecha', 'direita'],
      ['mañana', 'amanhã, ou manhã'],
      ['ahora', 'agora'],
      ['lo siento', 'desculpe'],
      ['¿cuánto cuesta?', 'quanto custa?'],
    ],
  },
  {
    title: 'Biologia celular',
    interest: 'Ciências',
    description: 'Organelas e o que elas fazem. Capítulo três.',
    cards: [
      ['Mitocôndria', 'Produz ATP através da respiração celular'],
      ['Ribossomo', 'Monta proteínas a partir de aminoácidos usando mRNA'],
      ['Núcleo', 'Guarda o material genético e controla a célula'],
      ['Aparelho de Golgi', 'Modifica, ordena e embala proteínas para transporte'],
      ['Lissossomo', 'Degrada resíduos e partes gastas da célula com enzimas'],
      ['Retículo endoplasmático', 'Rede de membranas para síntese de proteínas e lipídios'],
      ['Cloroplasto', 'Local da fotossíntese nas células vegetais'],
      ['Membrana celular', 'Controla o que entra e sai da célula'],
      ['Citoesqueleto', 'Filamentos de proteína que dão forma e movimento à célula'],
      ['Vacuolo', 'Armazena água, nutrientes e resíduos'],
      ['Centríolo', 'Organiza os microtúbulos na divisão celular'],
      ['Peroxissomo', 'Degrada ácidos graxos e neutraliza o peróxido de hidrogênio'],
    ],
  },
  {
    title: 'Princípios de design',
    interest: 'Arte',
    description: 'Gestalt e o vocabulário da hierarquia visual.',
    cards: [
      ['Proximidade', 'Elementos próximos são percebidos como um grupo'],
      ['Similaridade', 'Elementos parecidos são percebidos como relacionados'],
      ['Fechamento', 'A mente completa formas incompletas'],
      ['Continuidade', 'O olho segue linhas e curvas além do seu fim'],
      ['Figura e fundo', 'Separar um sujeito do seu fundo'],
      ['Contraste', 'Diferença que cria ênfase e hierarquia'],
      ['Alinhamento', 'Posicionar elementos em bordas ou eixos compartilhados'],
      ['Espaço em branco', 'Espaço vazio que dá respiro ao conteúdo'],
      ['Repetição', 'Reutilizar elementos para criar consistência e ritmo'],
      ['Hierarquia', 'Organizar elementos para mostrar a ordem de importância'],
    ],
  },
]

// The three sample decks, restored clean: no sessions, no progress, no
// history — a restored account looks exactly like a brand-new one.
export async function seedUser(db: D1Database, owner: string) {
  const t = Date.now()
  const statements: D1PreparedStatement[] = []

  decks.forEach((deck) => {
    const deckId = id()
    statements.push(
      db
        .prepare(`INSERT INTO decks (id, owner_sub, title, description, hue, last_studied_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`)
        .bind(deckId, owner, deck.title, deck.description, hueFor(deck.title), t, t),
    )
    statements.push(db.prepare(`INSERT INTO deck_interests (deck_id, owner_sub, interest) VALUES (?, ?, ?)`).bind(deckId, owner, deck.interest))
    deck.cards.forEach(([term, definition], ci) => {
      statements.push(
        db
          .prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .bind(id(), owner, deckId, term, definition, ci, t),
      )
    })
  })

  statements.push(db.prepare(`UPDATE users SET seeded_at = ? WHERE owner_sub = ?`).bind(t, owner))
  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))
}

// Fresh start for a newly-created user: no sessions, no progress, no sample
// decks — just one welcome deck with basic information to get started.
async function freshStart(db: D1Database, owner: string) {
  await resetUser(db, owner)
  await welcomeUser(db, owner)
}

// The single starter deck every new account receives, empty of progress.
export async function welcomeUser(db: D1Database, owner: string) {
  const t = Date.now()
  const deckId = id()
  const cards: [string, string][] = [
    ['O que é a BrainUp?', 'Tablets educacionais personalizados, com a plataforma instalada e configurada para o perfil de cada aluno.'],
    ['Nosso slogan', 'Aprender do seu jeito, evoluir de verdade.'],
    ['O que são cartões?', 'Perguntas e respostas para revisar um assunto. Toque em um cartão para virar e ver a resposta.'],
    ['Modo Cartões', 'Veja termo e definição, virando o cartão na mão — bom para decorar vocabulário.'],
    ['Modo Aprender', 'O app escolhe a definição certa entre várias opções e acompanha seu acerto.'],
    ['Modo Associar', 'Ligue cada termo à sua definição contra o tempo.'],
    ['O que é revisar?', 'Cartões que você errou voltam em alguns dias — é a repetição que fixa o conteúdo.'],
    ['Seu primeiro passo', 'Vá em Cartões, crie um baralho do seu interesse e comece uma sessão de 5 minutos.'],
  ]
  const statements: D1PreparedStatement[] = [
    db
      .prepare(`INSERT INTO decks (id, owner_sub, title, description, hue, last_studied_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`)
      .bind(deckId, owner, 'Comece aqui', 'O básico da BrainUp em 8 cartões.', hueFor('Comece aqui'), t, t),
  ]
  cards.forEach(([term, definition], ci) => {
    statements.push(
      db
        .prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .bind(id(), owner, deckId, term, definition, ci, t),
    )
  })
  statements.push(db.prepare(`UPDATE users SET seeded_at = ? WHERE owner_sub = ?`).bind(t, owner))
  await db.batch(statements)
}

export { freshStart, resetUser }

export async function clearUser(db: D1Database, owner: string) {
  // Library + progress only: profile, goals, purchases and points survive,
  // exactly like the profile does (the global reset and account deletion
  // wipe reward_awards/reward_items too, via USER_TABLES in db.ts).
  await db.batch([
    ...['sessions', 'card_progress', 'cards', 'deck_interests', 'decks', 'activities', 'activity_scores', 'book_picks', 'book_states', 'memory_sets', 'extra_interests', 'memory_topic_sets', 'extra_scores', 'play_logs', 'mock_scores', 'essays', 'assignment_done'].map((table) => db.prepare(`DELETE FROM ${table} WHERE owner_sub = ?`).bind(owner)),
    // A tarefa nasce do professor (teacher_sub): essa tabela não tem
    // owner_sub, e a coluna inexistente derrubaria o batch inteiro.
    db.prepare(`DELETE FROM assignments WHERE teacher_sub = ?`).bind(owner),
  ])
  await db.prepare(`UPDATE users SET seeded_at = NULL WHERE owner_sub = ?`).bind(owner).run()
}

// Reset all user data - called after login to start fresh
async function resetUser(db: D1Database, owner: string) {
  await db.batch([
    db.prepare(`DELETE FROM sessions WHERE owner_sub = ?`).bind(owner),
    db.prepare(`DELETE FROM card_progress WHERE owner_sub = ?`).bind(owner),
    db.prepare(`DELETE FROM cards WHERE owner_sub = ?`).bind(owner),
    db.prepare(`DELETE FROM deck_interests WHERE owner_sub = ?`).bind(owner),
    db.prepare(`DELETE FROM decks WHERE owner_sub = ?`).bind(owner),
    db.prepare(`UPDATE users SET seeded_at = NULL WHERE owner_sub = ?`).bind(owner),
    db.prepare(`UPDATE profile SET onboarded_at = NULL WHERE owner_sub = ?`).bind(owner),
  ])
}

