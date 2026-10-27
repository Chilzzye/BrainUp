import type { ReactNode } from 'react'
import { Link } from 'react-router'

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
  { id: 'professor', label: 'Área do professor' },
  { id: 'progresso', label: 'Progresso' },
  { id: 'config', label: 'Configurações' },
  { id: 'ia', label: 'Inteligência artificial' },
  { id: 'dicas', label: 'Privacidade e dicas' },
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

export function Help() {
  return (
    <div className="mx-auto max-w-[820px]">
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Ajuda</h1>
      <p className="mt-1 text-[14.5px] text-muted">
        Tutorial completo: como funciona o BrainUp e o que cada opção faz. Clique num assunto para pular direto para ele.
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
        Quer saber mais sobre o app? <Link to="/sobre" className="font-medium text-accent">Sobre a BrainUp</Link>.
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

      <Section id="atividades" title="Atividades — o desafio do dia">
        <List
          items={[
            <>
              <Opt>8 perguntas novas por dia</Opt>, geradas pela IA com o seu ano, as suas matérias com dificuldade e os seus interesses: múltipla escolha, verdadeiro ou falso e complete a frase (as teclas 1–4 também respondem).
            </>,
            'Depois de cada resposta aparece o acerto e a explicação; no fim, o resultado e o botão "Refazer o desafio".',
            'O melhor resultado do dia fica salvo e conta para a sua sequência de dias — e aparece no Progresso.',
            <>
              <Opt>Mais atividades</Opt>: <Opt>Associar pares</Opt>, <Opt>Ordenar</Opt> e <Opt>Classificar</Opt> — formatos novos, gerados pela IA com o seu perfil (outro conjunto a cada dia), logo abaixo do desafio.
            </>,
            'Cada uma dá um toque de feedback a cada passo e, no fim, o resultado com o botão "Jogar de novo" — sem perder nada do desafio do dia.',
            'Se aparecer um erro de IA, é a chave do serviço que não está configurada — avise o professor ou administrador.',
          ]}
        />
      </Section>

      <Section id="livros" title="Livros — recomendação diária">
        <List
          items={[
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

      <Section id="professor" title="Área do professor — painel da turma">
        <List
          items={[
            'Na criação da conta, quem escolhe "Sou professor" informa o registro funcional e a escola — e cai direto no painel, sem o onboarding de aluno.',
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
              <Opt>Seu perfil</Opt>: <Opt>Em qual ano você está</Opt> (12 anos do ensino brasileiro), <Opt>O que você gosta de estudar</Opt> (chips), <Opt>Games, músicas, artes e outros gostos</Opt> (você escreve o que gosta — Minecraft, bandas, animes — e isso vira recomendação de livros e deixa a IA mais seu), <Opt>Matérias com dificuldade</Opt> (só as do seu ano) e o botão <Opt>Baralhos-base do ano</Opt> para (re)criar um baralho por matéria.
            </>,
            <>
              <Opt>Aparência</Opt>: modo Claro ou Escuro. <Opt>Tema</Opt>: oito paletas de cor — a interface inteira muda.
            </>,
            <>
              <Opt>Dados</Opt>: <Opt>Restaurar baralhos de exemplo</Opt> (substitui sua biblioteca pelos exemplos), <Opt>Limpar biblioteca</Opt> (apaga baralhos, cartões e sessões) e <Opt>Deletar conta</Opt> (apaga TUDO com confirmação e desloga — não dá para desfazer).
            </>,
          ]}
        />
      </Section>

      <Section id="ia" title="Inteligência artificial — onde usamos">
        <List
          items={[
            <>
              <Opt>Assistente</Opt> (Início), <Opt>Atividades</Opt> do dia e a <Opt>Memória</Opt> com "Termos e significados" ou "Assunto à escolha" são gerados por IA.
            </>,
            'A IA recebe o seu ano escolar, as matérias com dificuldade, os interesses e os gostos extras — por isso o conteúdo sai no seu nível e do seu jeito.',
            'As regras são de conteúdo escolar, verdadeiro e adequado a menores, conforme a Constituição e o ECA; assuntos inadequados são recusados.',
            'Os Livros não usam IA: vêm da Open Library (busca por popularidade).',
            'Tudo é gerado uma vez por dia e guardado — reabrir a mesma tela não gasta nova chamada.',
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
        Esta página também é o guia do monitor e do professor. Precisa de mais alguma explicada? É só pedir — a gente acrescenta aqui.
      </p>
    </div>
  )
}
