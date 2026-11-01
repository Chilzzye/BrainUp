import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { useMe } from '../lib/api'
import { startTutorial } from '../components/Tour'

/** The in-app tutorial: how the app works and what each option does. */
const TOPICS = [
  { id: 'comecar', label: 'Começar' },
  { id: 'inicio', label: 'Início' },
  { id: 'cartoes', label: 'Cartões' },
  { id: 'estudar', label: 'Estudar' },
  { id: 'atividades', label: 'Atividades' },
  { id: 'livros', label: 'Livros' },
  { id: 'metas', label: 'Metas' },
  { id: 'brincar', label: 'Brincar' },
  { id: 'familia', label: 'Família' },
  { id: 'professor', label: 'Área do professor' },
  { id: 'progresso', label: 'Progresso' },
  { id: 'config', label: 'Configurações' },
  { id: 'ia', label: 'Inteligência artificial' },
  { id: 'dicas', label: 'Privacidade e dicas' },
] as const

/** O professor não tem as abas de estudo — o guia dele é o painel, as turmas
 *  e as tarefas, então os assuntos são outros. */
const TEACHER_TOPICS = [
  { id: 'comecar', label: 'Começar' },
  { id: 'turmas', label: 'Turmas' },
  { id: 'painel', label: 'Painel' },
  { id: 'tarefas', label: 'Tarefas' },
  { id: 'baralhos', label: 'Baralhos da turma' },
  { id: 'alertas', label: 'Alertas e CSV' },
  { id: 'config', label: 'Configurações' },
  { id: 'privacidade', label: 'Privacidade' },
] as const

/** O responsável não tem abas de estudo: o guia dele é o acompanhamento —
 *  código do aluno, boletim da semana, evolução e a folha. */
const FAMILY_TOPICS = [
  { id: 'comecar', label: 'Começar' },
  { id: 'conectar', label: 'Conectar' },
  { id: 'boletim', label: 'Boletim' },
  { id: 'evolucao', label: 'Evolução' },
  { id: 'folha', label: 'Folha' },
  { id: 'config', label: 'Configurações' },
  { id: 'privacidade', label: 'Privacidade' },
] as const

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="mt-5 scroll-mt-24 rounded-card bg-surface p-6 shadow-card">
      <h2 className="text-[17px] font-semibold tracking-tight">{title}</h2>
      <div className="mt-2.5 flex flex-col gap-2.5 text-[14px] leading-relaxed text-muted">{children}</div>
    </section>
  )
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-accent">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  )
}

/** Emphasised option name inside a bullet, matching the real screen labels. */
const Opt = ({ children }: { children: ReactNode }) => <strong className="font-medium text-fg">{children}</strong>

/** O Ajuda é da área: quem está no painel lê o guia do professor, quem está
 *  nas abas de estudo lê o tutorial do aluno e quem acompanha pelo código lê
 *  o guia do responsável. */
export function Help() {
  const { data: me } = useMe()
  if (me?.role === 'teacher') return <TeacherHelp />
  if (me?.role === 'family') return <GuardianHelp />
  return <StudentHelp />
}

function StudentHelp() {
  return (
    <div className="mx-auto max-w-[820px]">
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Ajuda</h1>
      <p className="mt-1 text-[14.5px] text-muted">
        Tutorial completo: como funciona a BrainUp e o que cada opção faz. Clique num assunto para pular direto para ele.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {TOPICS.map((topic) => (
          <a
            key={topic.id}
            href={`#${topic.id}`}
            className="inline-flex h-8 items-center rounded-tile border border-line-strong bg-surface px-3 text-[12.5px] font-medium text-muted transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent"
          >
            {topic.label}
          </a>
        ))}
      </div>

      <p className="mt-3 text-[13px] text-muted">
        Prefere um tour guiado pela interface?{' '}
        <button type="button" onClick={startTutorial} className="font-medium text-accent underline underline-offset-4">
          Começar o tutorial de 1 minuto
        </button>
        . Para saber mais sobre o app, veja <Link to="/sobre" className="font-medium text-accent">Sobre a BrainUp</Link>.
      </p>

      <Section id="comecar" title="Como começar (primeiro acesso)">
        <List
          items={[
            <>
              Entre com a sua conta. Na primeira vez, o assistente faz <Opt>4 perguntinhas rápidas</Opt>: o que você gosta de estudar, em qual ano está, em qual escola e em quais matérias tem dificuldade.
            </>,
            <>
              Com as respostas, o app cria sozinho os <Opt>baralhos-base do seu ano</Opt> — um por matéria com dificuldade, já com o conteúdo daquele ano (e Inglês e Redação em todos os anos).
            </>,
            'Dá para pular qualquer pergunta ("Pular por enquanto") e ajustar tudo depois em Configurações → Seu perfil.',
          ]}
        />
      </Section>

      <Section id="inicio" title="Início — sua tela inicial">
        <List
          items={[
            <>
              <Opt>Seu plano de estudos</Opt>: uma linha por área (Esporte, Games…), com o % de domínio e quantos baralhos existem na área. Vem do tema de cada baralho.
            </>,
            <>
              <Opt>Continue aprendendo</Opt>: o próximo baralho com cartões para revisar, o tempo estimado e o botão <Opt>Continuar</Opt>, que abre o modo Aprender direto.
            </>,
            <>
              <Opt>Seu perfil</Opt>: interesses, dificuldades e metas em andamento, com o atalho <Opt>Ajustar</Opt> para as Configurações.
            </>,
            <>
              <Opt>Assistente</Opt>: um chat para perguntar qualquer coisa — as respostas ficam salvas no histórico para consultar depois.
            </>,
            <>
              <Opt>Recomendado para você</Opt>: os baralhos que combinam com os interesses do seu perfil.
            </>,
            <>
              <Opt>Atalhos do dia</Opt>: Simulado, Redação, Ranking e Tarefas num toque — e, quando o navegador oferece, o card <Opt>Instalar o BrainUp</Opt> converte o site em aplicativo.
            </>,
          ]}
        />
      </Section>

      <Section id="cartoes" title="Cartões — sua biblioteca">
        <List
          items={[
            <>
              <Opt>Seus interesses</Opt>: chips que você liga e desliga (Esporte, Games, Arte, Música, Ciências, Matemática, História, Idiomas). A escolha fica salva na conta e alimenta o <Opt>Recomendado para você</Opt> do Início, além de agrupar os baralhos por tema na biblioteca.
            </>,
            <>
              <Opt>Seus baralhos</Opt>: agrupados por tema, cada card com a etiqueta do tema, o % de domínio e quantos cartões estão para revisar.
            </>,
            <>
              <Opt>Novo baralho</Opt>: dê um nome, escolha o tema (usado nas recomendações) e, se quiser, cole os cartões de uma vez — um por linha, no formato <span className="whitespace-nowrap">termo - definição</span>.
            </>,
            <>
              Dentro de cada baralho você pode <Opt>Editar baralho</Opt> (nome, descrição, tema), <Opt>Adicionar cartões</Opt> em lote, editar cartão por cartão e adicionar <Opt>imagem do cartão</Opt>.
            </>,
          ]}
        />
      </Section>

      <Section id="estudar" title="Estudar — os três modos">
        <List
          items={[
            <>
              <Opt>Cartões</Opt>: vire a carta com <span className="whitespace-nowrap">Espaço</span> e responda <Opt>Acertei</Opt> ou <Opt>Ainda aprendendo</Opt> (as setas também respondem). O app decide quando o cartão volta — é a repetição espaçada.
            </>,
            <>
              <Opt>Aprender</Opt>: revisão guiada usada pelo botão Continuar do Início, ideal para retomar rápido.
            </>,
            <>
              <Opt>Associar</Opt>: um jogo de parear cada termo com a sua definição, no ritmo do aluno.
            </>,
            'Errar não pune: o cartão só volta mais tarde. Acertar sobe o domínio — 80% ou mais vira "cartão dominado" no Progresso.',
          ]}
        />
      </Section>

      <Section id="atividades" title="Atividades — desafio, trilha, prática e tarefas">
        <List
          items={[
            <>
              São quatro seções na mesma aba: <Opt>🎯 Desafio</Opt>, <Opt>🗺️ Trilha</Opt>, <Opt>📝 Prática</Opt> e <Opt>📋 Tarefas</Opt>.
            </>,
            <>
              <Opt>🎯 Desafio</Opt>: <Opt>8 perguntas novas por dia</Opt>, geradas pela IA com o seu ano, as suas matérias com dificuldade e os seus interesses: múltipla escolha, verdadeiro ou falso e complete a frase (as teclas 1–4 também respondem).
            </>,
            'Depois de cada resposta aparece o acerto e a explicação; no fim, o resultado e o botão "Refazer o desafio".',
            'O melhor resultado do dia fica salvo e conta para a sua sequência de dias — e aparece no Progresso.',
            <>
              <Opt>Caderno de erros</Opt>: cada questão errada fica guardada com a resposta certa — dê o feedback de retirar do caderno quando já entendeu. O atalho <Opt>Praticar meus erros</Opt> monta um Simulado focado nos tópicos que você mais errou.
            </>,
            <>
              <Opt>Mais atividades</Opt>: <Opt>Associar pares</Opt>, <Opt>Ordenar</Opt> e <Opt>Classificar</Opt> — formatos novos, gerados pela IA com o seu perfil (outro conjunto a cada dia), logo abaixo do desafio.
            </>,
            'Cada uma dá um toque de feedback a cada passo e, no fim, o resultado com o botão "Jogar de novo" — sem perder nada do desafio do dia.',
            <>
              <Opt>🗺️ Trilha</Opt>: o percurso da matéria com cada conteúdo marcado como <Opt>Dominado</Opt>, <Opt>Estudando</Opt> ou <Opt>Ainda não estudei</Opt>. Com o conteúdo escolhido, aparece o <Opt>Tutor de dúvidas</Opt> — um chat de IA com foco naquela matéria e conteúdo, para perguntar o que não entendeu, pedir exemplo ou revisão.
            </>,
            <>
              <Opt>📝 Prática</Opt>: <Opt>Simulado</Opt> no estilo ENEM do seu ano (com nota, histórico e a opção de montar com foco numa matéria ou em cima dos seus erros) e <Opt>Redação</Opt> (escreva e receba a correção pelas cinco competências do ENEM, com nota total e comentários).
            </>,
            <>
              <Opt>📋 Tarefas</Opt>: as tarefas que o professor lançou na turma, com prazo e orientações — marque como concluída e o selo sai do prazo.
            </>,
            'Se aparecer um erro de IA, é a chave do serviço que não está configurada — avise o professor ou administrador.',
          ]}
        />
      </Section>

      <Section id="livros" title="Livros — recomendação diária">
        <List
          items={[
            <>
              Fica na aba <Opt>📖 Livros</Opt> dentro de <Opt>Cartões</Opt>, ao lado de <Opt>📚 Baralhos</Opt>.
            </>,
            'Seis livros por dia, escolhidos entre os mais lidos/desejados que combinam com o seu ano e com os seus interesses — incluindo os games, músicas e artes que você cadastrou nas Configurações.',
            <>
              Cada livro traz a etiqueta do interesse que o trouxe e abre na <Opt>Open Library</Opt> (biblioteca aberta e gratuita).
            </>,
            'A lista muda à meia-noite de Brasília; o botão "Atualizar" não refaz a lista no mesmo dia (é o cache do dia).',
          ]}
        />
      </Section>

      <Section id="metas" title="Metas — seus objetivos">
        <List
          items={[
            <>
              Fica na aba <Opt>🎯 Metas</Opt> do <Opt>Progresso</Opt> (entre Resumo e Conquistas).
            </>,
            <>
              <Opt>Em andamento</Opt>: escreva a sua meta no campo e clique em <Opt>Criar</Opt>; marque o quadradinho para concluir (fica riscada e pode ser reaberta).
            </>,
            <>
              <Opt>Sugestões para você</Opt>: ideias prontas baseadas nos seus interesses, matérias com dificuldade e ano — clique para adicionar.
            </>,
            'As metas em aberto aparecem também no card "Seu perfil" do Início.',
          ]}
        />
      </Section>

      <Section id="brincar" title="Brincar — jogos calmos">
        <List
          items={[              'Quatro jogos sem cronômetro, sem penalidade e sem tela de erro — errar só faz o item voltar calmamente.',
            <>
              <Opt>Memória de pares</Opt>: o Conteúdo tem três opções — <Opt>Emojis</Opt> (padrão), <Opt>Termos e significados</Opt> (a IA monta pares com o seu perfil) e <Opt>Assunto à escolha</Opt> (você digita um assunto e a IA gera as cartas dentro das regras escolares e brasileiras). Toda carta nova fica 5 segundos à mostra ("Memorize as cartas…") e depois vira e embaralha.
            </>,
            <>
              <Opt>Sequência de padrões</Opt>: as peças ficam apagadas e só acendem na ordem da sequência (e quando você toca) — repita sem pressa; ela cresce a cada rodada.
            </>,
            <>
              <Opt>Cores e formas</Opt>: encontre a peça igual à amostra; se errar, a peça só apaga um instante.
            </>,
            <>
              <Opt>Colunas</Opt>: junte cada termo ao seu significado — toque num termo da coluna da esquerda e depois no par da direita; os pares vêm da IA (com o seu ano e matérias) ou de um assunto que você escolher.
            </>,
            <>
              <Opt>Estímulos</Opt>: o card no fim da aba com o <Opt>Modo calmo</Opt>, que reduz animações e movimentos do app inteiro. O progresso do aluno e o perfil ficam na área do professor e em Configurações → Seu perfil.
            </>,
          ]}
        />
      </Section>

      <Section id="familia" title="Família — conectar um responsável">
        <List
          items={[
            <>
              A aba <Opt>Família</Opt> tem o seu <Opt>código de 6 letras</Opt>: é ele que você manda para um responsável entrar na área dele (o alfabeto não tem 0/O nem 1/I, justamente para não confundir).
            </>,
            <>
              A mesma aba mostra o seu <Opt>resumo da semana</Opt> — o mesmo texto que o responsável lê na área dele, com os números dos últimos 7 dias.
            </>,
            'Quem entra pelo código só lê esse resumo: não vê suas configurações, não edita nada, e o vínculo pode ser desfeito a qualquer momento, dos dois lados.',
          ]}
        />
      </Section>

      <Section id="professor" title="Área do professor — painel da turma">
        <List
          items={[
            'Na criação da conta, quem escolhe "Sou professor" informa o registro funcional e a escola — e vai direto para a área do professor. Quando o app pede autorização, o painel só abre depois do aceite do e-mail.',
            <>
              <Opt>Turmas</Opt>: crie a turma (escola + ano) e receba um <Opt>código de 6 caracteres</Opt> — compartilhe com a turma; dá para ter várias turmas e remover sem apagar os dados dos alunos.
            </>,
            <>
              Os alunos entram de dois jeitos: digitando o código em Configurações → <Opt>Sua turma</Opt>, ou automaticamente quando a <Opt>identificação</Opt> deles tem a mesma escola e turma.
            </>,
            <>
              No <Opt>Painel</Opt> o professor vê cada aluno com sequência, sessões e último acesso — e no detalhe o progresso completo (desafios, atividades extras, cartões dominados, metas) mais o <Opt>perfil de estudo</Opt> (ano, interesses e dificuldades).
            </>,
            'Privacidade: o professor NÃO vê o perfil completo do aluno — sem e-mail, matrícula, chat, pontos nem configurações. Contas de professor não abrem as abas de estudo; alunos não entram em /professor.',
          ]}
        />
      </Section>

      <Section id="progresso" title="Progresso — seus números">
        <List
          items={[
            <>
              Os cinco indicadores: <Opt>Sequência atual</Opt> (dias seguidos estudando), <Opt>Maior sequência</Opt>, <Opt>Cartões dominados</Opt> (domínio ≥ 80%), <Opt>Tempo estudado</Opt> e <Opt>Desafios concluídos</Opt>.
            </>,
            <>
              <Opt>Atividade</Opt>: mapa de calor das últimas 12 semanas — quanto mais forte a cor, mais sessões naquele dia.
            </>,
            <>
              <Opt>Precisão</Opt>: barras das últimas 4 semanas com o seu percentual de acerto (dias que só tiveram o desafio também contam).
            </>,
            <>
              <Opt>Atividades</Opt>: os desafios <em>e</em> as atividades extras (Associar, Ordenar, Classificar), com data, o tipo de cada um, o acerto e a matéria.
            </>,
            <>
              <Opt>Metas cumpridas</Opt>: todas as metas que você concluiu, com o total de concluídas.
            </>,
            <>
              <Opt>Brincar</Opt>: quantas rodadas de cada jogo (Memória, Sequência, Cores e formas, Colunas), quais conteúdos/assuntos você usou e a sua maior sequência.
            </>,
            <>
              <Opt>Baralhos</Opt> (domínio de cada um) e <Opt>Sessões recentes</Opt> (modo, % e quando foi).
            </>,
          ]}
        />
      </Section>

      <Section id="config" title="Configurações — todas as opções">
        <List
          items={[
            <>
              <Opt>Conta</Opt>: seu nome e e-mail, <Opt>Trocar de conta</Opt> (abre o painel de contas deste dispositivo: lista as já usadas, permite entrar com outra ou adicionar uma nova) e <Opt>Sair</Opt>.
            </>,
            <>
              <Opt>Identificação do estudante</Opt>: <Opt>Escola</Opt> e <Opt>Turma</Opt> escolhidas em menu (com opções, sem digitação livre — por enquanto "Escola Santa Teresa de Jesus" e os anos) e a matrícula. É a sua carteirinha; fica só na sua conta.
            </>,
            <>
              <Opt>Sua turma</Opt>: digite o código de 6 caracteres que o professor compartilhou para entrar na turma — por aí chegam os baralhos publicados e as tarefas da turma.
            </>,
            <>
              <Opt>Seu perfil</Opt>: <Opt>Em qual ano você está</Opt> (12 anos do ensino brasileiro), <Opt>O que você gosta de estudar</Opt> (chips), <Opt>Games, músicas, artes e outros gostos</Opt> (você escreve o que gosta — Minecraft, bandas, animes — e isso vira recomendação de livros e deixa a IA mais seu), <Opt>Matérias com dificuldade</Opt> (só as do seu ano) e o botão <Opt>Baralhos-base do ano</Opt> para (re)criar um baralho por matéria.
            </>,
            <>
              <Opt>Aparência</Opt>: modo Claro ou Escuro. <Opt>Tema</Opt>: oito paletas de cor — a interface inteira muda.
            </>,
            <>
              <Opt>Dados</Opt>: <Opt>Política de privacidade</Opt> em cima (o que o app guarda), <Opt>Responsável (menores)</Opt> (autorização do responsável legal), <Opt>Baixar backup</Opt> e <Opt>Importar backup</Opt> (arquivo .json com a conta inteira), <Opt>Restaurar baralhos de exemplo</Opt>, <Opt>Limpar biblioteca</Opt> (apaga baralhos, cartões e sessões) e, por último, <Opt>Deletar conta</Opt> (apaga TUDO com confirmação e desloga — não dá para desfazer).
            </>,
            <>
              <Opt>Instalar app</Opt>: converte o site em aplicativo instalado (ícone na tela, sem barra do navegador) quando o navegador oferecer; sem essa opção, a própria linha leva para a página de download com o APK e o passo a passo.
            </>,
          ]}
        />
      </Section>

      <Section id="ia" title="Inteligência artificial — onde usamos">
        <List
          items={[
            <>
              <Opt>Assistente</Opt> (Início), <Opt>Tutor de dúvidas</Opt> (Trilha), <Opt>Atividades</Opt> do dia e as extras (Associar, Ordenar, Classificar), a <Opt>Memória</Opt> com "Termos e significados" ou "Assunto à escolha", o <Opt>Simulado</Opt>, a correção da <Opt>Redação</Opt>, a leitura da foto do <Opt>Gabarito</Opt> e o <Opt>Gerar com IA</Opt> dos baralhos são feitos por IA.
            </>,
            'A IA recebe o seu ano escolar, as matérias com dificuldade, os interesses e os gostos extras — por isso o conteúdo sai no seu nível e do seu jeito.',
            'As regras são de conteúdo escolar, verdadeiro e adequado a menores, conforme a Constituição e o ECA; assuntos inadequados são recusados.',
            'Os Livros não usam IA: vêm da Open Library (busca por popularidade).',
            'Desafio, atividades extras e a Memória são gerados uma vez por dia e guardados — reabrir a mesma tela não gasta nova chamada. Chat, tutor, simulado e redação são pedidos na hora, quando você usa.',
          ]}
        />
      </Section>

      <Section id="dicas" title="Privacidade, segurança e dicas">
        <List
          items={[
            'Cada conta vê apenas os próprios dados: baralhos, progresso, perfil e histórico não são compartilhados entre alunos.',
            'O que fica salvo na sua conta: ano, escola, interesses, gostos, dificuldades, metas, baralhos, sessões e o histórico do assistente.',
            'Dica de estudo: um pouquinho todos os dias segura a sequência — é ela que aparece no Progresso e no topo do app.',
            'Dica de revisão: os cartões "para revisar" no card da biblioteca são os que venceram hoje — comece por eles.',
            'Algo estranho? Recarregue a página; se continuar, fale com o professor ou com o administrador do app.',
          ]}
        />
      </Section>

      <p className="mt-6 text-[13px] text-faint">
        Esta página também é o guia do monitor. Precisa de mais alguma explicação? É só pedir — a gente acrescenta aqui.
      </p>
    </div>
  )
}

/** Guia do professor: o que existe de verdade em /professor — turmas, código,
 *  painel, tarefas, alertas e os limites de privacidade. */
function TeacherHelp() {
  return (
    <div className="mx-auto max-w-[820px]">
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Ajuda</h1>
      <p className="mt-1 text-[14.5px] text-muted">
        Tutorial do painel do professor: como as turmas, o acompanhamento e as tarefas funcionam na prática. Clique num
        assunto para pular direto para ele.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {TEACHER_TOPICS.map((topic) => (
          <a
            key={topic.id}
            href={`#${topic.id}`}
            className="inline-flex h-8 items-center rounded-tile border border-line-strong bg-surface px-3 text-[12.5px] font-medium text-muted transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent"
          >
            {topic.label}
          </a>
        ))}
      </div>

      <p className="mt-3 text-[13px] text-muted">
        Quer saber mais sobre o app? <Link to="/sobre" className="font-medium text-accent">Sobre a BrainUp</Link>.
      </p>

      <Section id="comecar" title="Como começar (conta de professor)">
        <List
          items={[
            <>
              Na criação da conta, quem escolhe <Opt>Sou professor</Opt> informa o <Opt>registro funcional</Opt> (mínimo de
              4 caracteres) e a escola onde leciona. Não tem pergunta de estudo: a conta vai direto para a área do
              professor em<span className="whitespace-nowrap"> /professor</span>.
            </>,
            <>
              <Opt>Autorização por e-mail</Opt>: quando o app está configurado para isso, ao concluir sai um pedido para o
              administrador da BrainUp e a tela <Opt>Aguardando autorização</Opt> fica no lugar do painel — ele abre assim que
              o link do e-mail for usado (vale uma vez só; confira também o spam).
            </>,
            <>
              O registro fica visível em Configurações → <Opt>Conta</Opt>, no selo “Conta de professor · registro …”.
            </>,
            <>
              A navegação vira <Opt>Painel</Opt>, <Opt>Turmas</Opt>, <Opt>Ajuda</Opt> e <Opt>Configurações</Opt> — conta de
              professor não abre as abas de estudo (Cartões, Atividades, Progresso…) e aluno não entra em
              <span className="whitespace-nowrap"> /professor</span>.
            </>,
            'Primeiro passo: criar a turma na aba Turmas — sem turma, o painel não tem quem acompanhar.',
          ]}
        />
      </Section>

      <Section id="turmas" title="Turmas — como os alunos entram">
        <List
          items={[
            <>
              <Opt>Criar turma</Opt>: escolha <Opt>Escola</Opt> e <Opt>Turma</Opt> (ano) nos dois menus e clique em Criar
              turma. Dá para ter várias turmas, e o mesmo aluno pode estar em mais de uma.
            </>,
            <>
              Cada turma recebe um <Opt>código de 6 caracteres</Opt> com botão de copiar. O aluno digita esse código em
              Configurações → <Opt>Sua turma</Opt> e clica em “Entrar na turma”.
            </>,
            <>
              Entrada automática: se a <Opt>identificação</Opt> do aluno (Configurações → Identificação do estudante) tiver
              a <em>mesma escola e a mesma turma</em> da turma que você criou, ele aparece sozinho — a comparação é ao vivo,
              ignora caixa e espaços sobrando, e só vale para conta de aluno.
            </>,
            <>
              O cartão da turma mostra escola, número de alunos vinculados e o código — embaixo, o lembrete de onde o
              aluno digita.
            </>,
            <>
              <Opt>Remover turma</Opt> (ícone da lixeira, com confirmação) desfaz só o vínculo: os dados de cada aluno
              continuam intactos com ele.
            </>,
          ]}
        />
      </Section>

      <Section id="painel" title="Painel — o que você vê">
        <List
          items={[
            <>
              Seis números no topo: <Opt>Alunos na turma</Opt>, <Opt>Ativos hoje</Opt> (quem estudou nas últimas 24 h),
              <Opt> Sequência média</Opt> da turma em dias, <Opt>Sessões somadas</Opt>, <Opt>Tarefas atrasadas</Opt> e
              <Opt> Tarefas feitas</Opt> (feitas/total).
            </>,
            <>
              Cada cartão de aluno traz nome, turma, <Opt>último acesso</Opt> (“há 2 h”, “ontem”, “há 5 dias”), dias de
              estudo, quantas listas de livros gerou, o <Opt>melhor simulado</Opt> (%), as tarefas feitas/total — com o
              número de atrasadas em vermelho quando houver — e, à direita, a chama da sequência e as sessões.
            </>,
            <>
              Clicar no aluno abre o detalhe: dez números (sequência, sessões e minutos, desafios com acertos, atividades
              extras, cartões dominados, metas cumpridas, dias de estudo, listas de livros, melhor simulado e tarefas), o
              último acesso, a lista de tarefas com selo <Opt>Pendente</Opt>/<Opt>Atrasada</Opt>/<Opt>Feita</Opt> e o
              <Opt> perfil de estudo</Opt> (ano, “Gosta de …”, “Dificuldade em …”).
            </>,
            'Sem turma aparece “Crie sua turma primeiro”; com turma e ainda sem aluno, “Nenhum aluno vinculado ainda”.',
          ]}
        />
      </Section>

      <Section id="tarefas" title="Tarefas da turma">
        <List
          items={[
            <>
              No fim do Painel, o formulário pede <Opt>Turma</Opt>, <Opt>Título</Opt>, <Opt>Orientações</Opt> (opcional) e
              <Opt> Prazo</Opt> (opcional) — o botão libera quando há turma e título.
            </>,
            'O aluno vê a tarefa na aba Tarefas e marca como concluída; o selo sai do prazo (Feita vence atrasada, que vence pendente).',
            <>
              A lista mostra turma, prazo e <em>quem concluiu</em> (X/Y) — a lixeira remove a tarefa.
            </>,
            'As mesmas tarefas entram no boletim da semana que o responsável vê na aba Família da conta do aluno.',
          ]}
        />
      </Section>

      <Section id="baralhos" title="Baralhos da turma — publicar para os alunos">
        <List
          items={[
            <>
              No Painel, o card <Opt>Baralhos da turma 📚</Opt> publica um dos seus baralhos: escolha <Opt>Turma</Opt> e
              <Opt> Baralho</Opt> e clique em <Opt>Publicar para a turma</Opt>.
            </>,
            <>
              Publicar tira uma <em>cópia do momento</em> (até 500 cartões): mudar o baralho original depois não altera o que
              já foi publicado, e publicar o mesmo baralho de novo não duplica.
            </>,
            <>
              Do lado do aluno aparece a prateleira <Opt>Baralhos da turma 📚</Opt> em Cartões, com botão <Opt>Adicionar</Opt> —
              a cópia vira baralho dele (fica como <Opt>Com você</Opt>), pronta para estudar e editar.
            </>,
            'O card lista o que já está publicado na turma escolhida, com a data e o botão de retirar; apagar a turma leva os publicados junto.',
          ]}
        />
      </Section>

      <Section id="alertas" title="Alertas e exportação">
        <List
          items={[
            <>
              O card <Opt>Alertas e exportação</Opt> (acima das tarefas) lista quem está há mais de 3 dias sem estudar,
              com nome, turma e há quanto tempo — ou avisa “Tudo ativo: ninguém está há mais de 3 dias sem estudar”.
            </>,
            <>
              <Opt>Exportar CSV da turma</Opt> baixa um arquivo <span className="whitespace-nowrap">alunos-AAAA-MM-DD.csv</span>
              com Aluno, Turma, Sequência (dias), Sessões e Último acesso — separador “;”, abrindo direto no Excel ou no
              Google Sheets. Fica desabilitado enquanto não houver aluno na turma.
            </>,
            <>
              <Opt>Relatório mensal para a coordenação</Opt>: escolha o mês (AAAA-MM) e clique em “Baixar relatório do mês”
              para receber <span className="whitespace-nowrap">relatorio-AAAA-MM.csv</span> com uma linha por aluno — dias,
              minutos, desafios com acertos, listas de livros, melhor simulado e tarefas — mais o total da turma. Sem aluno
              vinculado, avisa que não há o que relatar.
            </>,
          ]}
        />
      </Section>

      <Section id="config" title="Configurações — o que existe na conta de professor">
        <List
          items={[
            <>
              <Opt>Conta</Opt>: nome e e-mail, <Opt>Trocar de conta</Opt>, <Opt>Sair</Opt> e o selo com o seu registro
              funcional.
            </>,
            <>
              <Opt>Aparência</Opt>: modo Claro ou Escuro. <Opt>Tema</Opt>: as oito paletas liberadas — os três temas que
              custam pontos não aparecem na conta de professor, porque pontos vêm de estudar.
            </>,
            <>
              <Opt>Dados</Opt>: <Opt>Baixar backup</Opt> (arquivo .json com turmas, tarefas, vínculos e perfil),
              <Opt> Importar backup</Opt> (substitui os dados desta conta pelos do arquivo) e o <Opt>Deletar conta</Opt>,
              que apaga em definitivo tudo desta conta (turmas, tarefas, vínculos, perfil, progresso) e desloga. Não dá para
              desfazer.
            </>,
            <>
              <Opt>Instalar app</Opt>: converte o site em aplicativo instalado, com o ícone na tela — quando o navegador oferece a opção.
            </>,
            'Faltam aqui “Sua turma”, “Identificação do estudante” e “Seu perfil”: são opções do lado do aluno.',
          ]}
        />
      </Section>

      <Section id="privacidade" title="Privacidade — o que você vê e o que não vê">
        <List
          items={[
            'Você vê o progresso de estudo: sequência, sessões, tempo, desafios, atividades extras, cartões dominados, metas, dias, listas de livros, simulados, tarefas e o perfil de estudo (ano, interesses e dificuldades).',
            'Não vê: e-mail, matrícula, chat com o assistente, pontos, conquistas nem as configurações do aluno. Cada conta vê apenas os próprios dados.',
            'Remover a turma, ou apagar a sua conta, não apaga o que é do aluno.',
            'Algo estranho? Recarregue a página; se continuar, fale com o administrador do app.',
          ]}
        />
      </Section>

      <p className="mt-6 text-[13px] text-faint">
        Dúvida que não está nesta página? É só pedir — a gente acrescenta aqui.
      </p>
    </div>
  )
}

/** Guia do responsável: o código do aluno, o boletim da semana, a evolução e a
 *  folha — sem nada das abas de estudo, que são do lado do aluno. */
function GuardianHelp() {
  return (
    <div className="mx-auto max-w-[820px]">
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Ajuda</h1>
      <p className="mt-1 text-[14.5px] text-muted">
        Guia da área do responsável: como conectar o aluno pelo código dele e ler o boletim da semana. Clique num assunto
        para pular direto para ele.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {FAMILY_TOPICS.map((topic) => (
          <a
            key={topic.id}
            href={`#${topic.id}`}
            className="inline-flex h-8 items-center rounded-tile border border-line-strong bg-surface px-3 text-[12.5px] font-medium text-muted transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent"
          >
            {topic.label}
          </a>
        ))}
      </div>

      <p className="mt-3 text-[13px] text-muted">
        Quer saber mais sobre o app? <Link to="/sobre" className="font-medium text-accent">Sobre a BrainUp</Link>.
      </p>

      <Section id="comecar" title="Como começar (conta de responsável)">
        <List
          items={[
            <>
              Na criação da conta, quem escolhe <Opt>Sou responsável</Opt> não responde pergunta de estudo: a conta cai direto
              em <span className="whitespace-nowrap">/familia</span>, com a navegação <Opt>Acompanhamento</Opt>, <Opt>Ajuda</Opt> e
              <Opt> Configurações</Opt>.
            </>,
            <>
              É um espaço à parte, no mesmo desenho da área do professor: sem baralhos, sem atividades e sem abas de estudo —
              aqui você <em>acompanha</em>, não estuda.
            </>,
            'Primeiro passo: pedir o código de 6 letras que o aluno gera na aba Família da conta dele e colar aqui embaixo.',
          ]}
        />
      </Section>

      <Section id="conectar" title="Conectar o aluno pelo código">
        <List
          items={[
            <>
              <Opt>Código do aluno</Opt>: na conta de quem estuda, a aba <Opt>Família</Opt> tem o card “Conectar um
              responsável” com o código (ex.: <span className="whitespace-nowrap">K7MP2X</span>) e o botão de copiar. Ele é
              estável — o mesmo código serve para os próximos acessos.
            </>,
            <>
              No card <Opt>Conectar um aluno</Opt> (topo e fim da Acompanhamento) cole o código e clique em <Opt>Conectar</Opt>:
              aparece o chip com o nome dele e, embaixo, o boletim.
            </>,
            <>
              Vários filhos: cada um gera o próprio código. Os chips ficam no topo — clique no nome para trocar de aluno e no
              <Opt> X</Opt> para desconectar (só desfaz o vínculo; nada do aluno é apagado).
            </>,
            'Se o código não for aceito, confira se é o mesmo que está na conta do aluno — o alfabeto não tem 0/O nem 1/I, justamente para não confundir.',
          ]}
        />
      </Section>

      <Section id="boletim" title="Boletim da semana">
        <List
          items={[
            <>
              <Opt>Resumo da semana de [nome]</Opt>: um texto corrido com o que a pessoa fez nos últimos 7 dias — é o mesmo
              resumo que ela vê na aba Família da conta dela.
            </>,
            <>
              Os cinco números da semana: <Opt>Dias de estudo</Opt>, <Opt>Minutos estudados</Opt>, <Opt>Acertos nos
              desafios</Opt>, <Opt>Listas de leitura</Opt> e <Opt>Cartões dominados</Opt>.
            </>,
            <>
              <Opt>Tarefas da turma 📋</Opt>: as mesmas tarefas que o professor cria no painel, com os selos
              <Opt> Pendente</Opt>, <Opt>Atrasada</Opt> e <Opt>Feita</Opt> e a contagem no topo.
            </>,
            'Aviso de inatividade: se o aluno não estuda há mais de 3 dias, aparece um aviso vermelho com o último acesso; sem nenhuma atividade registrada, ele também aparece.',
            'Aqui é só leitura: os números vêm do que o aluno fez nos últimos 7 dias — não existe “Gerar com IA” nesta área e nada aqui é cobrança ou nota.',
            'De vez em quando (no máximo uma vez por semana) o mesmo resumo chega também no seu e-mail — é o boletim semanal do responsável.',
          ]}
        />
      </Section>

      <Section id="evolucao" title="Evolução e a casa toda">
        <List
          items={[
            <>
              <Opt>Evolução 📈</Opt>: as últimas oito janelas de 7 dias em barras de dias de estudo e em tabela, com a linha
              “· atual” — a mesma régua do boletim, então a primeira barra bate número por número com os cinco números acima.
            </>,
            <>
              <Opt>Semana da casa 🏠</Opt> (só com dois ou mais alunos conectados): a soma da casa toda — dias, minutos,
              acertos e listas — com a linha de cada filho embaixo. Os dias são contados em conjunto: o mesmo dia de dois
              filhos vale um só.
            </>,
          ]}
        />
      </Section>

      <Section id="folha" title="Folha do boletim">
        <List
          items={[
            <>
              O botão <Opt>Folha</Opt> (ao lado do resumo) abre a folha pronta com o período dos últimos 7 dias, o resumo, os
              números e as tarefas — pensada para imprimir ou guardar como PDF.
            </>,
            'Serve para mandar para quem precisar acompanhar (outro responsável, conversa com a escola) sem depender do app aberto.',
          ]}
        />
      </Section>

      <Section id="config" title="Configurações — o que existe na sua conta">
        <List
          items={[
            <>
              <Opt>Conta</Opt>: nome e e-mail, <Opt>Trocar de conta</Opt> e <Opt>Sair</Opt>.
            </>,
            <>
              <Opt>Aparência</Opt>: modo Claro ou Escuro. <Opt>Tema</Opt>: as paletas de cor da interface.
            </>,
            <>
              <Opt>Dados</Opt>: <Opt>Baixar backup</Opt> (arquivo .json dos dados desta conta), <Opt>Importar backup</Opt> e
              <Opt> Deletar conta</Opt> — apaga em definitivo a conta de responsável e desloga (o progresso do aluno não é
              apagado).
            </>,
            <>
              <Opt>Instalar app</Opt>: converte o site em aplicativo instalado, com o ícone na tela — quando o navegador oferece a opção.
            </>,
            'O que não existe aqui: “Seu perfil”, “Sua turma” e “Identificação do estudante” — são opções da conta do aluno.',
          ]}
        />
      </Section>

      <Section id="privacidade" title="Privacidade e limites">
        <List
          items={[
            'Cada responsável vê só os alunos que conectou, e os dados continuam sendo do aluno — nada é compartilhado entre contas.',
            'O professor acompanha a turma no painel dele e não vê quem está conectado a quem.',
            'Desconectar o aluno, ou apagar a sua conta de responsável, não apaga o progresso dele.',
            'Algo estranho? Recarregue a página; se continuar, fale com o administrador do app.',
          ]}
        />
      </Section>

      <p className="mt-6 text-[13px] text-faint">
        Dúvida que não está nesta página? É só pedir — a gente acrescenta aqui.
      </p>
    </div>
  )
}
