// Default curriculum per school year — a practical synthesis of the BNCC/LDB
// (researched with official MEC/BNCC sources): what is actually studied in
// each grade. It grounds the base decks (one per subject the student has
// difficulty in) and the AI prompt, so generated cards match the year.
//
// The BNCC defines competences, not a national list of topics per grade; state
// and city curricula may sequence differently. Topics here are the recurring
// content for each year — good defaults, not an official matrix.
// Inglês e Redação aparecem em todos os anos por pedido da escola: a BNCC
// prevê inglês do 6º ano em diante e a produção escrita é cobrada em toda a
// escola brasileira, então entram nos 1º-5º com conteúdo adequado a cada idade.

export const CURRICULUM: Record<string, Record<string, string[]>> = {
  'ef1-1': {
    'Língua Portuguesa': ['alfabeto e relação som-grafia', 'leitura de palavras e frases', 'escrita do nome e listas', 'parlendas, cantigas e poemas', 'bilhetes e convites'],
    Redação: ['escrever o próprio nome e o de amigos', 'listas e cartazes', 'bilhetes e convites', 'frases sobre si mesmo', 'desenho com legenda'],
    Inglês: ['saudações e fórmulas de cortesia', 'cores e números de 1 a 10', 'animais e partes do corpo', 'cantigas e rimas em inglês', 'vocabulário do dia a dia'],
    Matemática: ['números até 100', 'contagem, comparação e ordenação', 'adição e subtração simples', 'figuras planas e localização', 'calendário e gráficos simples'],
    Ciências: ['partes do corpo e os sentidos', 'hábitos de higiene e saúde', 'propriedades dos materiais', 'usos cotidianos dos materiais', 'períodos do dia e passagem do tempo'],
    História: ['identidade e história pessoal', 'família e grupos de convivência', 'regras da escola', 'brincadeiras de diferentes tempos', 'marcadores de tempo e memória'],
    Geografia: ['espaços de convivência: casa e escola', 'trajetos cotidianos', 'mapas e desenhos de lugares', 'paisagens do dia a dia', 'pontos de referência'],
    Arte: ['desenho, pintura e colagem', 'cores, linhas e formas', 'sons e ritmos', 'movimento e dança', 'teatro e cultura popular'],
    'Educação Física': ['brincadeiras e jogos', 'jogos populares', 'correr, saltar e lançar', 'ginástica e movimentos básicos', 'dança, regras e cooperação'],
  },
  'ef1-2': {
    'Língua Portuguesa': ['leitura fluente de textos curtos', 'sons e grafias', 'ortografia e segmentação', 'contos, fábulas e poemas', 'cartas, bilhetes e relatos'],
    Redação: ['parágrafos curtos', 'descrever pessoas e lugares', 'relato do dia a dia', 'receitas e instruções simples', 'escrita com revisão'],
    Inglês: ['saudações e apresentações', 'cores e números até 20', 'família e pessoas', 'comida e bebida', 'canções e jogos em inglês'],
    Matemática: ['números até 1.000', 'adição e subtração com reagrupamento', 'multiplicação como soma de parcelas', 'figuras geométricas e simetria', 'medidas: comprimento, tempo e dinheiro', 'tabelas e gráficos'],
    Ciências: ['mudanças no corpo e cuidados', 'seres vivos e ambientes', 'materiais e seus usos', 'Sol, sombra e períodos do dia', 'observação do tempo'],
    História: ['histórias da família e da comunidade', 'registros e fontes de memória', 'mudanças e permanências', 'brincadeiras de outras épocas', 'formas de trabalho'],
    Geografia: ['moradia, escola e bairro', 'trajetos e pontos de referência', 'mapas e plantas simples', 'transporte e comunicação', 'trabalho e paisagens'],
    Arte: ['desenho, pintura e modelagem', 'formas e cores', 'música, ritmo e sons', 'danças e brincadeiras cantadas', 'criação cênica e cultura local'],
    'Educação Física': ['brincadeiras do Brasil e do mundo', 'jogos de regras', 'esportes de marca e precisão', 'equilíbrio e movimentos ginásticos', 'danças e respeito às diferenças'],
  },
  'ef1-3': {
    'Língua Portuguesa': ['leitura e compreensão de narrativas', 'notícia e textos informativos', 'poemas e parlendas', 'produção e revisão de textos', 'ortografia, pontuação e dicionário'],
    Redação: ['texto narrativo curto', 'descrição de personagens', 'diário de leitura', 'cartas e bilhetes', 'revisão e reescrita'],
    Inglês: ['vocabulário cotidiano', 'partes do corpo e roupas', 'estações e o tempo', 'descrições simples', 'comandos e jogos em inglês'],
    Matemática: ['números até 10.000', 'multiplicação e divisão em problemas', 'frações simples', 'figuras, medidas e perímetro', 'tabelas e gráficos'],
    Ciências: ['grupos de animais e características', 'plantas e seu desenvolvimento', 'luz e sombras', 'som e audição', 'solo, água e saúde'],
    História: ['formação da comunidade', 'grupos que formam a população', 'patrimônio e memória', 'documentos como fonte', 'mudanças no viver e trabalhar'],
    Geografia: ['município: paisagens urbanas e rurais', 'mapas e legendas', 'transformações da paisagem', 'produção e circulação de produtos', 'modos de vida'],
    Arte: ['elementos visuais e composição', 'criação com materiais variados', 'música e paisagens sonoras', 'dança e expressão corporal', 'teatro e culturas populares'],
    'Educação Física': ['jogos e brincadeiras', 'esportes adaptados: campo, rede e invasão', 'ginástica geral', 'danças populares', 'lutas e regras'],
  },
  'ef1-4': {
    'Língua Portuguesa': ['contos, crônicas e lendas', 'notícias e reportagens', 'textos instrucionais e verbetes', 'narrativas e textos informativos', 'coesão, pontuação e ortografia'],
    Redação: ['texto informativo', 'relato de experiências', 'texto de opinião simples', 'organização em parágrafos', 'pontuação e ortografia'],
    Inglês: ['frases simples e perguntas', 'a escola e a sala de aula', 'rotina diária', 'lugares da cidade', 'leitura de textos curtos'],
    Matemática: ['números naturais e sistema decimal', 'operações e problemas', 'frações e decimais', 'ângulos, simetria e localização', 'medidas, perímetro e área', 'gráficos'],
    Ciências: ['cadeias alimentares', 'microrganismos e saúde', 'misturas e transformações', 'calor e energia', 'pontos cardeais e céu'],
    História: ['deslocamentos e migrações', 'diversidade de povos e culturas', 'presença indígena, africana e europeia', 'circulação de pessoas e produtos', 'fontes históricas'],
    Geografia: ['organização do Brasil: estados e regiões', 'campo e cidade', 'produção, circulação e consumo', 'mapas e território', 'trabalho no cotidiano'],
    Arte: ['produção visual e apreciação', 'composição, textura e volume', 'música e instrumentos', 'danças de diferentes grupos', 'teatro e patrimônio'],
    'Educação Física': ['jogos de matrizes culturais', 'esportes e estratégias coletivas', 'ginástica geral', 'danças brasileiras', 'lutas e segurança'],
  },
  'ef1-5': {
    'Língua Portuguesa': ['notícias e textos informativos', 'contos, crônicas e poemas', 'texto de opinião inicial', 'produção, revisão e edição', 'vocabulário e convenções ortográficas'],
    Redação: ['texto de opinião e argumentos', 'crônica e conto', 'resumo de textos', 'texto dissertativo inicial', 'revisão: ortografia e coesão'],
    Inglês: ['present simple e rotinas', 'hábitos e hobbies', 'passado simples introdutório', 'diálogos e textos curtos', 'produção de frases'],
    Matemática: ['operações com números naturais', 'frações, decimais e porcentagem', 'múltiplos e divisores', 'polígonos e coordenadas', 'medidas, volume e gráficos', 'probabilidade intuitiva'],
    Ciências: ['sistemas do corpo humano', 'alimentação e nutrição', 'ciclo da água e consumo', 'propriedades dos materiais', 'movimentos da Terra e Lua'],
    História: ['formação dos povos do Brasil', 'cidadania e direitos', 'diversidade cultural', 'registros e fontes', 'mudanças na sociedade brasileira'],
    Geografia: ['população brasileira', 'campo, cidade e redes', 'trabalho e atividades econômicas', 'regiões e desigualdades', 'escalas e dados geográficos'],
    Arte: ['artes visuais e linguagem visual', 'música, ritmo e composição', 'dança e criação coreográfica', 'teatro e culturas brasileiras', 'apreciação de obras'],
    'Educação Física': ['brincadeiras tradicionais', 'esportes e táticas básicas', 'ginástica e práticas corporais', 'danças de matrizes', 'lutas e aventura'],
  },
  'ef2-6': {
    'Língua Portuguesa': ['gêneros narrativos e de relato', 'notícias e divulgação', 'leitura e inferência', 'coesão e pontuação', 'produção e revisão textual'],
    Redação: ['introdução à dissertação', 'parágrafo dissertativo', 'tese e argumentos', 'reescrita e revisão', 'textos narrativo e descritivo'],
    Matemática: ['sistema decimal e operações', 'frações e decimais', 'porcentagem inicial', 'múltiplos, divisores, MMC e MDC', 'polígonos, ângulos e medidas', 'tabelas e probabilidade'],
    Ciências: ['misturas e separação de materiais', 'propriedades e transformações', 'célula e níveis de organização', 'sistemas do corpo humano', 'Terra: forma e movimento'],
    História: ['tempo histórico e fontes', 'Grécia e Roma', 'povos e culturas da Antiguidade', 'passagem para a Idade Média'],
    Geografia: ['paisagem, lugar e espaço', 'cartografia e orientação', 'escalas e coordenadas', 'sociedade e natureza', 'água, solo e dinâmica terrestre'],
    Inglês: ['apresentações e informações pessoais', 'vocabulário cotidiano', 'textos curtos e compreensão', 'presente simples', 'estratégias de leitura'],
    Arte: ['artes visuais: desenho e pintura', 'música e paisagem sonora', 'dança e movimento', 'teatro e criação cênica', 'apreciação de obras'],
    'Educação Física': ['jogos e brincadeiras', 'esportes de marca e precisão', 'ginásticas', 'danças', 'práticas de aventura'],
  },
  'ef2-7': {
    'Língua Portuguesa': ['notícia, reportagem e entrevista', 'textos de opinião e argumentação', 'narrativas de aventura', 'recursos de coesão', 'produção e apresentação oral'],
    Redação: ['dissertação argumentativa', 'tese, argumentos e exemplos', 'texto opinativo', 'coesão e coerência', 'produção e revisão'],
    Matemática: ['números inteiros', 'frações e racionais', 'porcentagem, acréscimos e descontos', 'razão e proporção', 'equação do 1º grau', 'ângulos, áreas e estatística'],
    Ciências: ['máquinas simples', 'calor e propagação térmica', 'ecossistemas e biomas', 'impactos ambientais', 'ar, efeito estufa e tectônica', 'vacinação e saúde'],
    História: ['Renascimento e reformas', 'expansão marítima', 'povos indígenas e africanos', 'colonização das Américas', 'formação do mundo moderno'],
    Geografia: ['formação territorial do Brasil', 'população e migrações', 'produção e circulação econômica', 'urbanização', 'Brasil: características'],
    Inglês: ['descrições e rotinas', 'passado simples', 'vocabulário cotidiano', 'compreensão de gêneros', 'mensagens e relatos breves'],
    Arte: ['artes visuais e culturas', 'elementos da linguagem visual', 'música e criação', 'dança e repertórios', 'teatro e improvisação'],
    'Educação Física': ['esportes de invasão e rede', 'jogos', 'ginásticas', 'danças urbanas', 'lutas e aventura'],
  },
  'ef2-8': {
    'Língua Portuguesa': ['gêneros jornalísticos', 'textos argumentativos', 'leitura crítica de fontes', 'modalização e coesão', 'produção e debates'],
    Redação: ['redação ENEM: estrutura', 'argumentação e conclusão', 'texto expositivo-argumentativo', 'análise de textos-modelo', 'norma culta na revisão'],
    Matemática: ['racionais e irracionais', 'porcentagem e juros', 'expressões e equações', 'proporcionalidade', 'áreas, volumes e gráficos', 'probabilidade'],
    Ciências: ['fontes e transformação de energia', 'circuitos e consumo', 'reprodução de plantas e animais', 'puberdade e reprodução humana', 'sexualidade e prevenção', 'mudanças climáticas'],
    História: ['Iluminismo e revoluções', 'independências nas Américas', 'Revolução Industrial', 'escravidão e abolicionismos', 'Brasil Império'],
    Geografia: ['população e demografia', 'redes e fluxos', 'industrialização e economia', 'América e África', 'desigualdades e geopolítica'],
    Inglês: ['relatos de experiências', 'futuro e planos', 'gêneros textuais', 'vocabulário e opinião', 'produção para diferentes públicos'],
    Arte: ['arte moderna e contemporânea', 'artes visuais e tecnologias', 'música e experimentação', 'dança e composição', 'teatro e processos de criação'],
    'Educação Física': ['esportes de rede e campo', 'ginásticas', 'danças', 'lutas', 'saúde e aventura'],
  },
  'ef2-9': {
    'Língua Portuguesa': ['argumentação e debate', 'gêneros midiáticos', 'literatura e efeitos de sentido', 'relações entre textos', 'produção e apresentação'],
    Redação: ['dissertação completa', 'propósito e leitor', 'repertório e intertextualidade', 'estilo e revisão', 'temas sociais e atuais'],
    Matemática: ['números reais e notação científica', 'razão e proporção', 'expressões e equações', 'função afim', 'semelhança e Pitágoras', 'circunferência, estatística e probabilidade'],
    Ciências: ['estrutura da matéria e átomos', 'transformações químicas', 'radiações', 'hereditariedade', 'evolução e astronomia'],
    História: ['Primeira República', 'guerras mundiais e totalitarismos', 'Era Vargas e ditadura', 'descolonização e Guerra Fria', 'redemocratização'],
    Geografia: ['globalização e trabalho', 'Europa, Ásia e Oceania', 'geopolítica e conflitos', 'urbanização e população', 'ambiente e desigualdades'],
    Inglês: ['textos argumentativos e informativos', 'leitura crítica e pontos de vista', 'planos e projetos', 'vocabulário em contexto', 'produção em gêneros'],
    Arte: ['arte contemporânea e repertório', 'processos de criação visual', 'música e tecnologia', 'dança e composição', 'teatro e performance'],
    'Educação Física': ['esportes e estratégias', 'ginásticas', 'danças', 'lutas', 'saúde e participação social'],
  },
  'em-1': {
    'Língua Portuguesa': ['gêneros e leitura', 'coesão e coerência', 'classes de palavras e sintaxe', 'gêneros literários', 'produção oral e escrita'],
    Redação: ['dissertação-argumentativa', 'tese e estrutura', 'texto expositivo', 'análise de textos-modelo', 'revisão linguística'],
    Inglês: ['textos cotidianos', 'apresentação e descrição', 'presente e passado', 'vocabulário e compreensão', 'comunicação intercultural'],
    Matemática: ['conjuntos e números reais', 'equações e inequações', 'função afim e quadrática', 'geometria plana', 'estatística e gráficos'],
    Biologia: ['origem e evolução da vida', 'organização celular', 'bioquímica e metabolismo', 'ecologia', 'diversidade e classificação'],
    Química: ['matéria e propriedades', 'modelos atômicos e tabela periódica', 'ligações químicas', 'substâncias e misturas', 'estequiometria'],
    Física: ['grandezas, unidades e vetores', 'cinemática', 'leis de Newton', 'trabalho e energia', 'quantidade de movimento'],
    História: ['fontes e tempo histórico', 'sociedades antigas', 'mundo medieval', 'povos indígenas', 'expansão marítima e colonização'],
    Geografia: ['cartografia e escalas', 'território e poder', 'população e migrações', 'urbanização', 'paisagens e ambiente'],
    Filosofia: ['origem do pensamento filosófico', 'filosofia antiga', 'mito e razão', 'conhecimento e verdade', 'lógica e argumentação'],
    Sociologia: ['indivíduo e sociedade', 'socialização e identidade', 'cultura', 'formação da Sociologia', 'métodos de investigação'],
    Arte: ['elementos das linguagens artísticas', 'artes visuais', 'processos de criação', 'arte e contexto histórico', 'apreciação e patrimônio'],
    'Educação Física': ['práticas corporais e saúde', 'esportes e regras', 'jogos', 'capacidades físicas', 'corpo e qualidade de vida'],
  },
  'em-2': {
    'Língua Portuguesa': ['textos argumentativos', 'gêneros jornalísticos e digitais', 'literatura dos séculos XIX e XX', 'período composto', 'variação linguística'],
    Redação: ['argumentação com repertório', 'texto opinativo e editorial', 'gêneros jornalísticos', 'recursos estilísticos', 'revisão para o Enem'],
    Inglês: ['textos informativos', 'passado e futuro', 'verbos modais', 'compreensão oral', 'vocabulário de estudo e trabalho'],
    Matemática: ['progressões e sequências', 'função exponencial e logarítmica', 'trigonometria', 'matrizes e sistemas lineares', 'geometria espacial'],
    Biologia: ['fisiologia humana', 'reprodução e desenvolvimento', 'genética e hereditariedade', 'evolução biológica', 'saúde e prevenção'],
    Química: ['soluções e concentração', 'reações químicas', 'termoquímica', 'cinética química', 'equilíbrio e pH'],
    Física: ['calor e termodinâmica', 'ondas e acústica', 'óptica geométrica', 'eletrostática', 'corrente e circuitos'],
    História: ['Renascimento e reformas', 'revoluções modernas', 'Iluminismo', 'industrialização e capitalismo', 'Brasil Império e escravidão'],
    Geografia: ['globalização e redes', 'indústria e circulação', 'agricultura e estrutura fundiária', 'energia e minerais', 'geopolítica'],
    Filosofia: ['ética e moral', 'filosofia política', 'contratualismo', 'Iluminismo e modernidade', 'ciência e conhecimento'],
    Sociologia: ['trabalho e produção', 'Estado e poder', 'classes e desigualdades', 'raça e gênero', 'mídia e ideologia'],
    Arte: ['música', 'dança', 'teatro e performance', 'audiovisual', 'arte, identidade e diversidade'],
    'Educação Física': ['esportes e táticas', 'dança e expressão', 'lutas', 'treinamento e condicionamento', 'corpo e mídia'],
  },
  'em-3': {
    'Língua Portuguesa': ['redação e argumentação', 'leitura crítica de mídias', 'literatura moderna e contemporânea', 'intertextualidade', 'revisão e registro'],
    Redação: ['redação do Enem: competências', 'tese, coesão e progressão', 'problematização social', 'repertório sociocultural', 'revisão final e autocrítica'],
    Inglês: ['textos autênticos', 'opinião e divulgação', 'escrita formal', 'compreensão oral', 'inglês global'],
    Matemática: ['geometria analítica', 'análise combinatória', 'probabilidade', 'estatística e dados', 'matemática financeira e funções'],
    Biologia: ['genética molecular e biotecnologia', 'evolução e seleção natural', 'ecologia e ambiental', 'imunidade e saúde', 'biodiversidade'],
    Química: ['química orgânica', 'reações orgânicas', 'eletroquímica', 'química ambiental', 'radioatividade'],
    Física: ['magnetismo e indução', 'ondas e aplicações', 'física moderna', 'energia e tecnologias', 'mecânica e eletricidade'],
    História: ['imperialismo e guerras', 'República brasileira', 'Era Vargas e ditadura', 'redemocratização', 'mundo contemporâneo e direitos humanos'],
    Geografia: ['clima e mudança ambiental', 'desigualdades socioespaciais', 'cidades e problemas urbanos', 'Brasil e regiões', 'conflitos e ordem mundial'],
    Filosofia: ['democracia e justiça', 'direitos humanos', 'ética aplicada e bioética', 'estética', 'filosofia contemporânea'],
    Sociologia: ['cidadania e democracia', 'movimentos sociais', 'violência e controle social', 'globalização', 'desafios sociais brasileiros'],
    Arte: ['arte moderna e contemporânea', 'cultura digital e audiovisual', 'arte e política', 'patrimônio brasileiro', 'projeto interdisciplinar'],
    'Educação Física': ['planejamento de práticas', 'esporte, ética e inclusão', 'atividade física e saúde', 'lazer e aventura', 'corpo, saúde e sociedade'],
  },
}

export interface FlatCard {
  term: string
  definition: string
}

/** Topics for one year+subject; empty when that subject doesn't exist that year. */
export function topicsFor(year: string, subject: string): string[] {
  return CURRICULUM[year]?.[subject] ?? []
}

/** The exact sentence the offline fallback writes into every card; the base
 *  decks use it to recognise (and refresh) decks the AI never filled in. */
export const FALLBACK_MARK = 'registre aqui a definição com suas palavras'

/**
 * Cards straight from the researched topics — the offline fallback when the AI
 * is not configured. Earlier-year topics carry a "(reforço do X)" suffix so the
 * student sees where the content comes from.
 */
export function fallbackCards(yearLabel: string, stage: string, subject: string, topics: string[], earlier = false): FlatCard[] {
  const when = earlier ? `que você estudou no ${yearLabel}` : `que você estuda no ${yearLabel}`
  const suffix = earlier ? ` (reforço do ${yearLabel})` : ''
  return topics.map((topic) => ({
    term: `${topic}${suffix}`,
    definition: `Conteúdo de ${subject} ${when} (${stage}). Relembre a aula sobre este tema e ${FALLBACK_MARK}.`,
  }))
}
