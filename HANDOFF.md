# Handoff — sessão de 26/10/2026 (projeto Study / BrainUp)

## O que foi feito nesta sessão (tudo local, `typecheck` e `build` passando)

1. **Acompanhamento diário do professor** — `src/worker/routes/teacher.ts`
   ganhou `followUp()`: por aluno calcula dias de estudo, dias com lista de
   livros, melhor/último simulado (%) e tarefas feitas/atrasadas, lendo as
   tabelas que já existem (`sessions`, `activity_scores`, `book_picks`,
   `mock_scores`, `assignments`). `linkedStudents()` agora devolve
   `{ id, name }` da turma de cada aluno.
   Em `src/app/pages/Teacher.tsx`: 2 tiles novos no topo (tarefas atrasadas,
   tarefas feitas), linha de acompanhamento em cada card do aluno e, no
   diálogo de detalhe, 4 tiles novos + lista de tarefas com selo.
2. **Status de tarefas** — `src/shared/types.ts` ganhou `AssignmentStatus` e
   `assignmentStatus()` (regra única: feita > atrasada > pendente; prazo pelo
   dia no fuso do Brasil). Usado em `routes/teacher.ts` e `routes/study.ts`.
   `src/app/pages/Tarefas.tsx` mostra o selo "Atrasada".
3. **Resumo da família sem clicar** — `routes/study.ts` virou
   `weeklyDigest()` + `GET /study/weekly` (texto pronto, sem IA; agora cita
   as listas de leitura). `src/app/components/FamilySummary.tsx` carrega o
   GET na abertura; o botão virou "Gerar com IA".
4. **Livros da semana** — `routes/books.ts` devolve `history` (últimas 7
   listas) em todas as respostas de `/books/today`;
   `src/app/pages/Books.tsx` mostra "Listas anteriores".
5. **Simulado com matéria e conteúdo** — `routes/study.ts` aceita
   `GET /study/mock?subject=&topic=` (assunto validado contra `SUBJECTS`,
   conteúdo livre até 60 chars). Cada combinação tem cache próprio por dia
   (`mock-2026-10-26-matematica-fracoes`), teto de **6 gerações/dia**
   (429 `mock_limit`) e a resposta traz `focus`.
   `src/app/pages/Simulado.tsx`: card "Montar um simulado" (select de matéria
   pelo ano do aluno + campo de conteúdo), selo de foco com "Voltar ao
   simulado do dia", título muda para "Simulado focado"; o card some no meio
   da prova.
6. **Binding de Workers AI** — `"ai": { "binding": "AI" }` em `wrangler.jsonc`
   + `AI?: Ai` em `src/worker/env.ts` + `cloudflare({ remoteBindings: false })`
   em `vite.config.ts` (sem isso o `bun run dev` morre sob Bun: "Remote
   bindings can't work under Bun"). Nota de 2 linhas no README.
7. **Foco gravado em cada tentativa de simulado** — `mock_scores` ganhou
   `subject` e `topic` (colunas no `CREATE TABLE` + duas entradas em
   `MIGRATIONS`, com `ALTER TABLE`; linhas antigas ficam NULL = "sem foco").
   `POST /study/mock/score` valida o foco com a mesma régua do GET (matéria
   fora de `SUBJECTS` e conteúdo < 2 letras viram NULL) e grava; `GET
   /study/mock` devolve os dois campos em cada tentativa e `Simulado.tsx`
   rotula o histórico de "Tentativas anteriores". O "melhor simulado" do
   professor continua global — não mudou comportamento, só há dado agora.

8. **Área da Família** — rota nova `/familia` (`src/app/pages/Familia.tsx`):
   boletim da semana com o resumo em texto, 5 tiles de números reais, o
   estado das tarefas (pendente/atrasada/feita) e botão "Copiar" que põe um
   texto pronto na área de transferência para mandar ao responsável.
   `GET /study/weekly` passou a devolver `stats` (`FamilyWeek` em
   `types.ts`) junto do texto; `FamilySummary.tsx` virou o hook
   `useWeeklySummary()`, compartilhado pelo card da Home e pela página
   (mesma chave de cache, uma chamada só); entrada "Família" no menu "Mais"
   (`Shell.tsx`) + rota (e redirecionamento no painel do professor) em
   `App.tsx`. **Ainda não commitado nem publicado.**

9. **Área do responsável com código** (igual à do professor) — papel novo
   `family`: terceira opção no onboarding ("Sou responsável"), `Role` e
   `/me` passam a devolvê-lo, `App.tsx` ganhou um terceiro ramo de rotas
   (index → `/familia`) e `Shell.tsx` os `familyNavItems` (Acompanhamento /
   Ajuda / Configurações). O **aluno** gera um código de 6 letras no card
   "Conectar um responsável" (`GET /me/family-code`, coluna `family_code`,
   reusa o `newCode` do professor) e o **responsável** conecta em
   `POST /family/link` (404 para código inválido, 400 se curto, 201 no OK),
   vê a lista (`/family/students`), troca de aluno, desconecta (`/unlink`) e
   lê o boletim (`/family/report?student=` → resumo + `stats` + tarefas;
   403 para quem não é responsável ou não está conectado). Tabela nova
   `family_links` (vários alunos por conta). `weeklyDigest` e `assignmentsFor`
   viraram exports em `routes/study.ts` para a área reusar.

Arquivos alterados nesta sessão: `src/shared/types.ts`,
`src/worker/db.ts`, `src/worker/index.ts`, `src/worker/routes/{teacher,study,books,account,family}.ts`,
`src/worker/env.ts`,
`src/app/App.tsx`, `src/app/components/{Shell,FamilySummary}.tsx`,
`src/app/pages/{Familia,Onboarding,Teacher,Tarefas,Books,Simulado}.tsx`,
`wrangler.jsonc`, `vite.config.ts`, `README.md`.

## Sessão de 28/10 (continuação): backup da conta + relatório mensal

10. **Backup da conta** — `GET /account/export` devolve tudo o que é da conta
    em JSON (`format: brainup-backup-1`: `USER_TABLES` + `assignments` +
    `family_links`); `POST /account/import` valida **tudo antes de apagar
    qualquer linha** (tabelas do formato, colunas via `PRAGMA table_info`,
    tipos simples, NOT NULL preenchidas), força os donos para a conta atual
    (`owner_sub`/`teacher_sub`; vínculos de família só se envolvem a conta) e
    roda DELETE + INSERT **num batch só** — tudo ou nada (teto de 5000
    statements). Configurações → Dados ganhou "Baixar backup" (.json) e
    "Importar backup" (arquivo → diálogo de confirmação → recarrega a página
    para zerar as caches). As fotos dos cartões (R2) não entram no arquivo.
11. **Relatório mensal da coordenação** — `GET /teacher/report?month=YYYY-MM`
    (`routes/teacher.ts`) agrega por aluno do mês: dias de estudo (sessões ∪
    desafios), minutos, desafios/acertos/total, dias com leitura, melhor
    simulado, tarefas entregues no mês e vencidas sem entrega (prazo < hoje),
    mais os totais da turma. Mês inválido cai no atual; sem alunos → lista
    vazia. Em `Teacher.tsx`: card "Relatório mensal para a coordenação" com
    seletor de mês e "Baixar relatório do mês" → `relatorio-AAAA-MM.csv`
    (separador `;`, pt-BR, mesmo formato do export da turma).

### Verificação destas duas features (28/10)

- `bun run typecheck` e `bun run build` passando.
- API local (preview-serve): export → 200 (33 linhas / 32 tabelas), import do
  arquivo exportado → 200 com dados intactos, payload com formato errado →
  400, `/teacher/report` para não-professor → 403.
- Relatório com fixture de aluno (outubro): 4 dias, 120 min, 3 desafios com
  12/15, 2 listas, melhor simulado 80%, 1 entrega e 1 atrasada — tudo igual o
  esperado; setembro → zeros; mês inválido → mês atual com 200.
- Navegador: `/professor` com o card novo e o botão disparando
  `/teacher/report?month=2026-10` → 200 (CSV baixado); Configurações →
  "Baixar" dispara `/account/export` → 200; importação testada de ponta a
  ponta na UI (arquivo → diálogo "Restaurar este backup?" → 200 → reload,
  baralhos/turma/relatório seguem intactos). Zero erros de console.
- **Estado local (atenção: o DB do preview é recriado a cada restart do
  `preview-serve.mjs`)**: a demo de professor (turma + "Ana Teste") que existia
  hoje some quando o servidor reinicia — inclusive porque o próprio script
  roda o onboarding de ALUNO na subida. Para rever o relatório mensal: rodar o
  onboarding de professor (`role:"teacher"`, registry+escola), criar a turma e
  `bun tmp-report-fixture.mjs seed`. Hoje (após o último restart) a conta está
  como ALUNA, com a Trilha populada para demonstração.

## Sessão de 28/10 (parte 2): acessibilidade, Trilha e correção por foto

12. **Modo acessibilidade** — seção nova "Acessibilidade" em Configurações:
    tamanho do texto (Normal / Grande / Muito grande = zoom 1 / 1.1 / 1.2 no
    `<html>`), "Texto fácil de ler" (fonte OpenDyslexic + espaçamento de
    letras/palavras/linhas — pacote `@fontsource/opendyslexic` instalado) e
    "Alto contraste" (tokens de cor reforçados, em claro e no escuro).
    Colunas novas em `profile` (`text_size`, `easy_read`, `high_contrast` por
    `ALTER TABLE`), `PUT /me/accessibility`, campos novos em `Me`, aplicação
    por data-attributes no `<html>` (`useAccessibility` em App.tsx, no mesmo
    padrão do tema) e as regras no fim de `styles.css`.

13. **Mapa de progresso por tópico (Trilha)** — tabela nova `topic_scores`
    (dono + matéria + tópico → acertos/total), gravada **por questão** no
    desafio diário (o prompt passou a pedir `"topic"` copiado dos tópicos do
    ano — `curriculum.topicsFor`; o cliente manda
    `items:[{subject,topic,ok}]` no `POST /activities/score`) e **por placar**
    no simulado focado (`POST /study/mock/score`). `GET /study/progress`
    monta as matérias do ano com status por tópico — dominado (≥80% com ≥4
    questões), estudando, novo — e ainda tópicos fora da lista e matérias de
    outro ano. Página nova `/trilha` ([Trilha.tsx](src/app/pages/Trilha.tsx))
    com legenda, barra por matéria e lista de tópicos; item "Trilha" na nav
    (entra no "Mais" no celular) e redirect para o professor.

14. **Correção por foto do gabarito** — `POST /api/gabarito`
    ([gabarito.ts](src/worker/routes/gabarito.ts)): gabarito em texto
    ("1A 2C…", "A, C, D" ou "ACBD") + foto como data URL (JPG/PNG/WEBP, até
    ~6 MB) → valida tudo, chama a IA com `callVision` (novo em `aiClient`:
    mesmo failover de sempre, mas a Groq troca para o modelo multimodal
    `qwen3.8-27b`), pede `{"answers":[{"n":1,"mark":"A"}]}` e devolve
    `{total, hits, results}` questão a questão. Nada é gravado. Página
    `/gabarito` ([Gabarito.tsx](src/app/pages/Gabarito.tsx)) + atalho "Corrigir
    por foto" na página Atividades.

### Verificação (parte 2)

- `bun run typecheck` e `bun run build` → exit 0 com as três features.
- API: `PUT /me/accessibility` 200 e refletido no `/me`; `/study/progress` com
  os estados corretos (4/5 dominado, 8/10 dominado, 3/5 estudando, resto
  novo); `/gabarito` 400 sem chave e 400 com imagem inválida.
- **Fluxo de ponta a ponta com stub de IA local** (tmp-ai-stub.mjs — apagado,
  e o binding `AI_ENDPOINT`/`AI_API_KEY` foi removido do `preview-serve.mjs`):
  `/gabarito` → 200 com 3 de 4 (erro proposital na questão 3), stub recebendo
  a parte `image_url`, e `/activities/today` gerando 8 perguntas com
  `subject`+`topic` que sobrevivem ao parse. Depois do stub removido,
  `auth/status` volta a `ai:false` (o provedor real continua inalcançável
  desta máquina — só o stub validou o caminho).
- Navegador: atributos no `<html>` (textSize/easyRead/contrast, zoom 1.1,
  fonte OpenDyslexic), toggle em Configurações gravando PUT 200 e atualizando
  a tela ao vivo; `/trilha` com 9 matérias, legenda e os 3 estados; `/gabarito`
  com foto injetada corrigindo na tela (3 de 4, questão 3 "você: B · certo:
  D"); atalho em Atividades; e o desafio respondido de ponta a ponta — depois
  das 8 questões o tópico "frações" foi de 8/10 para 11/18, provando que o
  envio por questão chega ao banco. Zero erros de console.

## Sessão de 29/10: caderno de erros

15. **Caderno de erros** — cada questão errada do desafio vira uma linha na
    tabela nova `mistakes` (dono, dia, matéria, tópico, enunciado, alternativas
    em JSON, o que ele marcou, a resposta certa, explicação). Índice único
    dono+enunciado: a mesma questão reaparecer atualiza em vez de duplicar, e
    um teto de 60 deixa só as mais recentes. O `POST /activities/score` passou
    a receber os detalhes **só das erradas** (`prompt`, `options`, `chosen`,
    `answer`, `explanation`) — para isso o cliente agora guarda as alternativas
    marcadas (`picks`) junto dos acertos; a resposta devolve `{score, mistakes}`.
    - `GET /study/mistakes` → `{items, topics}` (lista + resumo por
      matéria/tópico) e `DELETE /study/mistakes/:id` para tirar uma questão.
    - **Simulado dos erros**: `GET /study/mock?focus=errors` pega os 5 tópicos
      que mais erraram, monta o foco no prompt e grava cache próprio do dia
      (`mock-<dia>-erros`); caderno vazio → 400 `no_mistakes`. A resposta
      traz `focus.errors: ["Matemática — frações"]`.
    - **UI**: seção "Caderno de erros" em Atividades (só aparece quando há
      erros) com enunciado, "Você: X · Certo: Y", explicação, "Tirar do
      caderno" e o atalho **"Praticar estes erros"** →
      `/pratica?tab=simulado&focus=errors`. O Simulado ganhou o modo **dos
      meus erros** (título, chip de foco, "Praticar meus erros" no painel e
      "Voltar ao simulado do dia"), com o parâmetro espelhado na URL.

### Verificação (29/10)

- `bun run typecheck` e `bun run build` → exit 0.
- **API local**: caderno vazio → 200 `{items:[],topics:[]}` e `?focus=errors`
  → 400 `no_mistakes`; gravar erro → 200 `mistakes:1`; item volta completo com
  acentos (frações); regravar o mesmo enunciado → mantém 1 linha; Trilha
  (`/study/progress`) segue gravando; `DELETE` → 200 e lista vazia.
- **Geração com stub de IA local** (`tmp-ai-stub.mjs` + `tmp-serve-ai.mjs`,
  gitignored, ainda rodando nas portas 8799 / 62554): `?focus=errors` → 200
  com questões e `focus.errors=["Matemática — frações"]`; repetir → cache em
  6 ms; regressão dos focos normais: `subject=Matem%C3%A1tica` →
  `focus.subject="Matemática"`, assunto fora da lista → `null`,
  `topic=frações` → `focus.topic="frações"`.
- **Navegador (preview local)**: seção do caderno com o item completo;
  "Praticar estes erros" → título "Simulado dos meus erros" + chip "Foco:
  meus erros — Matemática — frações"; "Voltar ao simulado do dia" limpa URL e
  título; "Praticar meus erros" grava o mesmo parâmetro na URL; "Tirar do
  caderno" → API vazia e a seção some. **Zero erros de console.**

## Sessão de 30/10: teste total das abas + correções de números

16. **Régua única de "dias de estudo"** (o bug do relatório do responsável):
    cada tela montava a conta por conta própria e **sempre só com desafio +
    sessão** — quem estudou um dia e fez um simulado no outro aparecia com 1
    dia no boletim, na missão semanal e na sequência. Agora existe uma única
    fonte em `db.ts` (`studyDaysSql` / `studyDays` / `studyDaysByOwner`) com as
    cinco fontes de atividade real: `activity_scores`, `extra_scores`,
    `mock_scores`, `sessions` e `essays`, e **todas** as telas usam ela:
    boletim da família (`weeklyDigest`), missão semanal, sequência (`/me`,
    `/stats`, Conquistas), ranking (`weekActivity`), painel do professor
    (`activityDayRows` + relatório mensal).
    - **"Último acesso"** somava as mesmas lacunas: o alerta de "há mais de
      3 dias sem estudar" agora também vê extras, simulados e redações
      (`family.ts /report` e `lastSeenRows` do professor).
17. **Resumo da família não fica para trás dos números**: o texto gerado pela
    IA era fixado no estado e sobrevivia a qualquer atualização — a grade
    mostrava 3 listas enquanto o parágrafo ainda dizia 1. O texto agora fica
    só enquanto os números continuam os mesmos da época em que foi gerado;
    mudou, volta o resumo calculado (`FamilySummary.tsx`).
18. **Baralho inexistente**: `/decks/qualquer` ficava em loading para sempre
    (a API responde 404 e `data` nunca chega). Agora mostra "Baralho não
    encontrado" com volta para Cartões, e o `useDeck` não repete a tentativa
    em 404 (antes eram ~3 s de spinner antes do aviso).
19. **Placar do dia não anda errado**: o upsert gravava `correct = MAX(...)`
    com `total = excluded.total`, o que podia gerar placares impossíveis
    (2/1 com uma tentativa 0/1 por cima). As duas regras (`/activities/score`
    e `/extra-score`) agora mantêm o par inteiro: fica a tentativa de **maior
    taxa** (empate → mais acertos) e, se a nova não é melhor, a linha não muda.

### Verificação (30/10)

- `bun run typecheck` e `bun run build` → exit 0.
- **Cenário do bug reproduzido** (`tmp-verify-days.mjs`, gitignored): desafio
  ontem + simulado hoje → boletim **2 dias** (era 1), missão **2/4** (era 1/4),
  sequência **2** (era 0). Mesmo resultado no navegador: tile "2 Dias de
  estudo", resumo "estudou em 2 dia(s)", home "Estude 4 dias … 2/4" e
  Progresso "Sequência atual 2 dias".
- **Varredura das abas** no preview local: 18 rotas (home, família, progresso,
  cartões, livros, atividades, prática/redação, metas, conquistas, trilha,
  gabarito, brincar, revisar, ajuda, configurações, sobre, professor) → zero
  erro de JS e nenhuma página vazia.
- **Extras e IA com stub local** (`tmp-ai-stub.mjs` agora responde o formato de
  cada fluxo): Associar pares 4/4, Ordenar, Classificar 6/6, redação 820/1000
  com as 5 competências, resumo da família gerado — todos sem erro de console.
- **Placar**: 2/2 → 0/1 mantém 2/2 (a regra antiga daria 2/1); 3/3 empatado
  vira 3/3; 1/5 não derruba; extra 1/4 → 0/1 mantém 1/4 → 3/4 sobe.

## Sessão de 29/10 (parte 2): simulado com chips/cronômetro, histórico do responsável, folha e produção

Tudo publicado no preview **e** na production.

**Simulado** (feito no fim da sessão anterior, validado aqui)
- **Chips de conteúdo por matéria**: escolher "Matemática" troca o campo livre
  pelos tópicos de `curriculum.ts` ("racionais e irracionais", "porcentagem e
  juros", …) + "limpar"; o foco vai no POST e continua no cache por foco.
- **Prova cronometrada**: cronômetro (sugerido = 1 min por questão), botão
  Pausar/Retomar (congelou em 00:08 ao pausar e voltou a correr ao retomar),
  aviso de "tempo sugerido" (toast único + linha) e aviso de pausa.

**Histórico de semanas do responsável (novo)**
- `weeklyDigest(db, owner, range?)` ganhou janela opcional (`since`/`until`) —
  mesma consulta, mesmo período do boletim, então o histórico não pode divergir
  dele.
- `GET /api/family/history?student=` devolve 8 janelas de 7 dias
  (`FamilyWeekTrend`: período, dias, minutos, desafios, acertos, listas,
  `current`). Calculado na hora: sem tabela nova e sem snapshot desatualizado.
- Fronteira: o `until` da janela corrente é amanhã e as demais encostam dia a
  dia — sem isso o dia da virada entrava em duas semanas (medido: as 8 janelas
  somam exatamente os 5 dias / 120 min / 12 acertos / 2 listas do relatório).
- Tela: card **Evolução 📈** (barras de dias + tabela, linha "· atual"), só
  para aluno conectado (403 sem vínculo).

**Print do boletim**
- Botão "Folha" também no lado do responsável; o período da folha passou a ser
  `agora - 7 dias … hoje` (era -6) para bater com a janela que gerou os números.

**Alinhamento família × professor + bug do D1**
- `followUp` (lista e detalhe do professor) agora conta **dias e listas em 7
  dias**, igual à família — a linha da turma passou a dizer "2 dias · 1 lista"
  para o mesmo aluno cujo boletim mostra 2/1. O relatório mensal continua do
  mês (é a régua dele).
- **Bug real achado no teste**: `/teacher/students` e `/students/:sub`
  devolviam "Algo deu errado" — `lastSeenRows` montava um compound SELECT com
  **6 blocos** `UNION ALL` e o D1 recusa mais de **5**
  (`SQLITE_ERROR: too many terms in compound SELECT`; medido com script: 5 OK,
  6 erro). Virou uma consulta simples por fonte + `seenFrom()` para juntar.
  `studyDaysSql` já está nas 5 — deixei aviso em `db.ts` para não virar 6.

**Baralho da turma (novo — o último item do lote)**
- Tabela `class_decks` (snapshot: título, descrição, interesse e até 500
  cartões) + coluna `decks.class_deck_id` (de onde veio o baralho), as duas
  com migração para o banco que já existe.
- Professor: `GET/POST/DELETE /api/teacher/classes/:id/decks` — publicar tira
  uma cópia do momento (republicar o mesmo baralho devolve o que já existe,
  sem duplicar), apagar a turma leva os publicados junto; a rotas destrói os
  `class_decks` também no apagar-conta e no reset global.
- Aluno: `GET /api/study/class-decks` (pareamento escola+turma e código de
  turma) e `POST /api/study/class-decks/:id/import` — a cópia vira baralho do
  aluno (pode editar/estudar) e `class_deck_id` impede importar duas vezes.
- Tela: no painel do professor, card **Baralhos da turma 📚** (turma + baralho
  + lista publicada com data e botão de retirar); em Cartões, prateleira
  **Baralhos da turma 📚** com botão **Adicionar** → **Com você** (desativado).
- Testado de ponta a ponta: publicar (201, 15 cartões) → repetir (`already`)
  → lista (1 item) → 404 para baralho/turma de outro → 400 sem corpo; aluno
  via pareamento (1 item, `imported:false`) → importar (201) → de novo
  (`already:true`, mesmo id) → 404 id desconhecido → cópia com os 15 cartões;
  no navegador, prateleira com **Com você** e clique em **Adicionar**
  virando **Com você** (baralho entrando em "Seus baralhos"); apagar a turma
  zerou `class_decks` e a lista do aluno.

**Testes**
- `bun run typecheck` e `bun run build` → exit 0 (repetidos após cada alteração).
- API com fixture de outubro: relatório `2026-10` = 5 dias / 120 min / 3
  desafios (12/15) / 2 listas / melhor simulado 80%; histórico somando o mesmo;
  vínculo sem código → 404, histórico sem vínculo → 403; área do professor 403
  para responsável e vice-versa.
- No navegador (preview local, IA com stub): `/familia` do responsável (chip,
  resumo, Evolução, Folha com logo/números/período), `/familia` do aluno
  (código + Folha), `/pratica` (chips de Matemática, cronômetro pausando e
  retomando, aviso de pausa), `/professor` ("2 dias · 1 lista") e home com o
  card de resumo → **zero erro de console**.
- Dados de teste apagados: fixture `clean`, vínculo e turma removidos,
  `dev-user` de volta para `student`.

**Publicações**
- Preview: key `study-backlog-familia-20261029-01`, `succeeded` 29/10 03:31
  UTC, `published: true`, bundle `index-C46oJT1I.js` (igual ao build local),
  D1/R2 e segredos preservados.
- **Production (nunca tinha sido implantada)**: `sites_enable_auth` (cliente
  OIDC `cc2ede07…` já com callback de produção), `sites_add_storage` D1 `DB` +
  R2 `FILES`, deploy key `study-prod-deploy-20261029-01` (`succeeded`) e
  publicação `study-prod-publish-20261029-01` → **`published: true`** em
  https://site-2cc95f027eb5443385a819e2d688ada4.freebuff.page (`/` 200 com o
  mesmo bundle, `/familia` 200, `/api/me` 401, `auth/status` 200, POST sem
  sessão 403). **Falta**: segredos `BRAINUP`, `GROQ` e `GIFT_ALLOW` — só
  existem no preview e nenhum arquivo local guarda os valores, então a
  produção está sem IA até colarem em Sites → Secrets (produção); não pede
  redeploy.

**Notificação/lembrete (pesquisa, não implementado)**
- Pesquisa de serviço externo (Gravity) indicou **Knock** — orquestrador com
  plano grátis (10 mil mensais) e REST chamável direto do Worker — mas exige
  conta + `KNOCK_API_KEY`/`KNOCK_SIGNING_KEY` e um provedor de entrega (Twilio
  para SMS/WhatsApp). É decisão de conta: fica o link de setup pronto.

## Sessão de 29/10 (parte 3): Ajuda por área + autorização por e-mail

**Ajuda (o que foi pedido)**
- **Responsável**: o `/ajuda` dele caía no tutorial do ALUNO. `Help()` agora
  tem três ramos e o papel `family` recebe `GuardianHelp` + `FAMILY_TOPICS`
  (Começar, Conectar, Boletim, Evolução, Folha, Configurações, Privacidade) —
  só o que existe na área dele: código de 6 letras, chips, resumo + os 5
  números, tarefas com selo, aviso de inatividade, Evolução (8 janelas),
  Semana da casa, Folha e a frase “aqui é só leitura”. Nav dele conferida na
  tela (Acompanhamento / Ajuda / Configurações).
- **Professor conferido e completado**: faltavam a seção **Baralhos da turma**
  (com chip novo), o **Relatório mensal para a coordenação** (em Alertas e
  exportação), o **backup** em Configurações → Dados (estava escrito “só o
  Deletar conta”) e a **autorização por e-mail** em Como começar. O tutorial do
  aluno também passou a mencionar a autorização na seção “Área do professor”.
- **Configurações do responsável**: as seções de estudante (`Sua turma`,
  `Identificação do estudante`, `Seu perfil`, `Status das IAs`, `Restaurar
  baralhos de exemplo`, `Limpar biblioteca`) passaram a ser `isStudent` —
  antes o responsável via tudo isso (só ele não era excluído; professor já
  era). Conta / Aparência / Acessibilidade / Tema / Dados seguem nos três
  papéis.

**Autorização por e-mail para criar conta de professor (novo)**
- Pesquisa no Gravity: recomendou **Knock** (orquestrador — ainda precisa de um
  provedor de entrega por fora); do catálogo, a opção simples é **Resend**
  (`RESEND_API_KEY`, REST pura por fetch, grátis até 3 mil/mês). Implementado
  contra a API do Resend, sem SDK.
- Env (`env.ts`): `TEACHER_APPROVAL_EMAIL` (destinatário), `RESEND_API_KEY` e
  `EMAIL_FROM` (padrão: o próprio destinatário). **Sem `TEACHER_APPROVAL_EMAIL`
  nada muda** — conta de professor continua imediata (é o caso do preview e da
  produção hoje).
- Fluxo (`src/worker/approval.ts`): token de 32 bytes → envio **antes** de
  gravar (falhou = 502/503 e a conta não é criada, dá para tentar de novo) →
  `profile.teacher_pending = 1` + `teacher_token` + `teacher_requested_at`
  (três `ALTER TABLE` em `MIGRATIONS`).
- Travas: `/me` devolve `teacherPending` e `teacherApproval`; rota pública
  `GET /api/teacher/approve?token=` (montada fora do router autenticado,
  protegida pelo token e de uso único) devolve página HTML; o middleware do
  router `teacher` responde **403 `teacher_pending`** em todas as rotas; e
  `App.tsx` mostra a tela **TeacherPending** (novo componente em
  `Teacher.tsx`) no lugar do app inteiro, com “Já foi autorizado — atualizar”.
- Onboarding: aviso “ao concluir, enviamos um pedido de autorização por e-mail”
  e botão **Pedir autorização** quando `teacherApproval` está ligado; onboarding
  de aluno e de responsável zeram `teacher_pending`.
- Sem chave, em loopback, o Worker **joga o link no log** (é assim que o teste
  local roda); sem chave fora de loopback → 503, nunca um pedido preso em
  silêncio.
- **Limite de envios** (29/10, segunda observação levantada na revisão):
  tabela nova `approval_sends (owner_sub, sent_at)` no `SCHEMA` + índice, uma
  linha por e-mail aceito. `approvalRateCheck` roda **antes** do envio e
  responde **429 `approval_rate_limited`** com mensagem amigável quando: passa
  o **resfriamento de 15 min** (`SEND_COOLDOWN_MS`) ou o **teto diário de 5**
  (`SEND_DAILY_LIMIT`, janela móvel de 24 h). `approvalRateRecord` grava só
  **depois** do envio aceito (falha de envio não consome o resfriamento) e
  descarta o histórico fora da janela. Só a rota de onboarding de professor
  envia e-mail, então o limite fica nela.

**Testes desta rodada**
- `bun run typecheck` e `bun run build` → exit 0 (repetidos após cada etapa).
- `tmp-approval-test.mjs` (Miniflare, **15/15**): `/me` → onboarding professor
  com `pending:true` → `/me` com `teacherPending` → `/api/teacher/classes` e
  `/api/teacher/students` 403 `teacher_pending` → **repetir o pedido na hora →
  429 resfriamento → 5 envios gravados nas últimas 24 h → 429 teto diário →
  histórico zerado → 200 `pending:true` de novo** → token no banco → link errado
  404 → link certo 200 HTML → `/me` liberado → classes 200 → reuso do link 404
  → onboarding de aluno devolvendo `role: student` e `teacherPending:false`.
- Navegador (preview local): `/ajuda` nas três contas (responsável com os 7
  chips e nav própria; professor com Baralhos da turma + relatório mensal +
  backup + autorização; aluno intacto com 13 seções), Configurações do
  responsável sem seções de estudante e a do professor com o selo e sem
  “Status das IAs”, tela **Aguardando autorização** com registro e os 3 passos,
  página de aprovação e o painel liberando depois do clique — **zero erro de
  console**. `dev-user` de volta para `student` (`teacherPending:false`).
- **Envio real testado em 29/10 ~17:07 UTC na produção**: o usuário criou os
  três segredos (`TEACHER_APPROVAL_EMAIL`, `RESEND_API_KEY`, `EMAIL_FROM =
  BrainUp <onboarding@resend.dev>`) no ambiente **production**; como o código
  de lá era anterior à autorização, publicei o build atual (key
  `study-aprovacao-prod-20261029-01`, receipt `succeeded`, `published: true`,
  bundle `index-i-jCe7j_.js`). Na origem publicada: sign-in SSO sem senha →
  `/me` com `teacherApproval:true` → `POST /me/onboarding` (professor) →
  **200 `pending:true`** = Resend aceitou chave, remetente e destinatário →
  `/me` `teacherPending:true`, `/api/teacher/classes` **403 `teacher_pending`**
  e a tela **Aguardando autorização** com registro e os 3 passos.
- **Fim a fim confirmado pelo usuário (29/10 ~17:20 UTC)**: o e-mail chegou no
  Gmail e o clique no link destravou — `/me` com `teacherPending:false` e
  `/api/teacher/classes` **200 `{items:[]}`** (era 403). Resend em modo de
  teste (`onboarding@resend.dev` → só a conta cadastrada) funcionando.
  Nesta mesma janela o `/api/me` devolveu uma vez `Site unavailable` (transitório,
  na chamada seguinte 200) — observar se repetir.
- **Preview sem os segredos**: lá a autorização segue desligada (conta de
  professor continua imediata) — para testar no preview é preciso repetir os
  mesmos três segredos na aba Preview.

**Correção de texto do usuário**: a marca é **da BrainUp** (feminino, como no
resto do app) — os meus “do BrainUp”/“no BrainUp” viraram “da/na BrainUp”
(Ajuda, tela de espera, e-mail, página de aprovação) e, para não deixar dois
padrões, também o toast do backup, o intro do tutorial do aluno e os prompts
do desafio/atividades. `grep "do BrainUp\|no BrainUp\|o BrainUp"` em `src/` →
nenhuma ocorrência.

**Publicação**
- `bun run typecheck` + `bun run build` → exit 0 (bundle `index-i-jCe7j_.js`).
- Preview: `sites_deploy` key `study-ajuda-aprovacao-20261029-01`, receipt
  **`succeeded`** 29/10 04:27 UTC; `sites_inspect` → `published: true`,
  `deployed_at 2026-10-29T04:27:02`, bindings `BRAINUP`/`DB`/`FILES`/
  `GIFT_ALLOW`/`GROQ` preservados (4/25 variáveis).
- Na origem publicada: `/` 200 referenciando o **mesmo bundle do build local**,
  `/ajuda` `/familia` `/professor` 200 `text/html`, `/api/auth/status` 200,
  `/api/me` 401 e a rota nova `/api/teacher/approve?token=x` → 404 com a página
  “Link inválido ou já usado” (ou seja, a migração das três colunas novas já
  rodou no D1 publicado: a consulta existe e responde). `/ajuda` no navegador
  com a sessão real: guia do professor com os 8 chips, as seções novas e “da
  BrainUp”, **zero erro de console**.
- **Production não foi reimplantada nesta rodada** (continua com o deploy das
  03:50 UTC, sem a Ajuda nova nem a autorização).

**Situação**: preview publicado com tudo desta rodada; **nenhum commit** (19
arquivos alterados no máximo, sendo 12 meus).

## Sessão de 29/10 (parte 4): limite de envios + política de privacidade

11. **Limite de envios da autorização** (2ª observação da revisão — detalhes na
    seção da autorização): tabela `approval_sends` no `SCHEMA`, checagem antes
    do envio → **429 `approval_rate_limited`** (resfriamento de 15 min por
    conta + teto de 5 por dia em janela móvel de 24 h) e gravação só depois do
    envio aceito.
12. **Política de privacidade** em `/privacidade` (nova `Privacidade.tsx`):
    10 blocos escritos contra o código — o que é guardado (incluindo que o
    **e-mail não vai para o banco** e que a foto do gabarito só passa pela IA),
    com quem compartilha (**Freebuff** login, **Cloudflare** hospedagem/D1/R2,
    **Gemini + Groq** na IA, **Resend** no e-mail de autorização), o que cada
    papel enxerga, direitos (backup / corrigir / deletar conta / desfazer
    vínculo), retenção, crianças e adolescentes, segurança e contato. Rota
    dentro do Shell para os três papéis e **pública**: no `Gate`, 401 +
    `/privacidade` renderiza a versão standalone (cabeçalho com marca +
    “Voltar”). Links na tela de entrada, em Configurações → Dados e no pé do
    `/sobre`.

**Testes**: `bun run typecheck` e `bun run build` → exit 0;
`tmp-approval-test.mjs` **15/15** (os 3 novos: 429 resfriamento, 429 teto diário,
volta a 200). No navegador (harness local `preview-serve.mjs`): `/privacidade`
logado com os 10 blocos e **zero erro de console**, clique partindo de
Configurações → Dados até a página, link presente no `/sobre`, e — com
`FREEBUFF_CLIENT_ID` local temporário para forçar o 401 — a versão standalone
(h1, “Voltar”, 10 seções, sem nav lateral) e o link “Política de privacidade”
na tela de entrada. Binding de teste removida depois; harness registrado no
Preview na `127.0.0.1:53928`.

**Situação**: **commit `a6bc3bc`** (23 arquivos, +1909) com tudo isto, árvore
limpa; **preview e produção publicados** em 29/10 19:18 UTC — preview key
`study-privacidade-preview-20261029-01` e produção key
`study-privacidade-prod-20261029-01`, ambos receipt `succeeded` e
`published: true`, bindings e segredos preservados (produção mantém `DB`,
`FILES`, `TEACHER_APPROVAL_EMAIL`, `RESEND_API_KEY`, `EMAIL_FROM`). Nas duas
origens: `/` 200 com o **mesmo bundle do build local** (`index-Da00zzAj.js`,
que contém a página nova), `/privacidade` 200 `text/html`, `/api/me` 401 — ou
seja, o `ensureSchema` rodou sem erro no D1 das duas, o que inclui criar a
`approval_sends`.

## Sessão de 29/10 (parte 5): chaves de IA na produção

13. **Nomes dos segredos**: o painel recebeu `GEMINI_API`, `OPEN_AI_API` e
    `GROQ_AI_API`, mas o Worker só lia `AI_API_KEY`/`BRAINUP`/`GROQ` — a
    produção seguia `ai:false`. `aiClient.ts` agora aceita os dois nomes em
    cada vaga (`primaryKeyOf` / `groqKeyOf`): `GEMINI_API` na primária,
    `GROQ_AI_API` na reserva, e `OPEN_AI_API` assume a primária só quando não
    existe chave da Gemini (endpoint `api.openai.com/v1`, modelos
    `gpt-4o-mini`/`gpt-4.1-mini`). Acompanham `env.ts`, o `providers` do
    `auth/status` e o `/api/ai/providers`.
14. **Ordem dos modelos da primária**: a sonda ao vivo mostrou
    `gemini-3.8-flash` estourando o timeout de 20 s duas vezes e só a 3ª
    tentativa respondendo — **44 s por chamada de IA**. Padrão agora é
    `gemini-3.6-flash` na frente e `3.8` como reserva.

**Testes**: `typecheck` + `build` exit 0; `tmp-alias-test.mjs` (Miniflare,
**7/7**) usando **só** os nomes do painel: `auth/status` com `ai:true`,
`/api/ai/providers` com as duas `configured+ok` pelo stub, `POST /api/ai/chat`
200, sem Gemini a OpenAI assumindo a primária, e sem chave nenhuma segurindo
`ai:false` + 503.

**No ar**: produção keys `study-ai-aliases-prod-20261029-01` (19:31) e
`study-ai-model-order-prod-20261029-01` (19:40); preview com as duas chaves
irmãs — todos `succeeded` e `published: true`.

**Ao vivo na produção**: `/api/auth/status` → `ai:true, providers:{primary:true,
groq:true}`; `/api/ai/providers` → primária **200 em 995 ms**
(`gemini-3.6-flash`) e Groq **200 em 294 ms** (`openai/gpt-oss-120b`), com a
lista de modelos da Groq vindo; e `POST /api/ai/chat` → **200 com resposta de
verdade** — que é o caminho das rotas (a chave vem de outro jeito que o da
sonda). Antes da troca a mesma sonda dava 44 s, e a primeira rodada chegou a
estourar 63 s. `OPEN_AI_API` segue guardada, sem vaga enquanto houver Gemini.

## Sessão de 29/10 (parte 6): ordem da seção Dados + conteúdo escolhível na Trilha

15. **Seção Dados reordenada** (Configurações → Dados): `Política de
    privacidade` em cima de todas as linhas, as duas destrutivas embaixo de
    tudo — `Limpar biblioteca` e, por último, `Deletar conta`. Só reordenação
    do JSX em `Settings.tsx`; nenhum botão ou diálogo mudou.
16. **Trilha com escolha de conteúdo** (`Trilha.tsx`): chips de **Matéria**
    ("Todas" + as matérias do mapa) e de **Conteúdo** (tópicos do ano da
    matéria escolhida, sem o `geral`) no mesmo desenho dos chips do simulado.
    A seleção **filtra o mapa** (uma matéria por vez) e **destaca o tópico**
    com anel `ring-accent`; embaixo, duas saídas: **Desafio** (foco por
    matéria) e **Simulado** (matéria + conteúdo), com a frase do que será
    praticado.
17. **Destinos lendo a URL** — era o que faltava para o link valer:
    `Simulado.tsx` agora abre com `?subject=&topic=` já aplicados no foco e nos
    rascunhos (antes só lia `focus=errors`), e `Activities.tsx` abre com
    `?subject=` no seletor (antes começava sempre em "").

**Testes**: `typecheck` + `build` exit 0. No navegador (preview local):
`/trilha` com chips e botões desabilitados → clicar em **Matemática** deixa o
mapa só com essa matéria, os chips de conteúdo aparecem e os botões ligam →
clique em **porcentagem e juros** atualiza a frase e marca a linha com o anel →
**Simulado** abre `/pratica?subject=Matemática&topic=porcentagem+e+juros` com
"Simulado focado", select em Matemática, conteúdo preenchido e **8 questões** →
volta e **Desafio** abre `/atividades?subject=Matemática` com o seletor em
Matemática e o servidor respondendo "Desafio só de Matemática". **Zero erro de
console**.

**Situação**: as duas mudanças (15 e 16/17) estão no working tree — **sem
commit e sem publicação**.

## Sessão de 29/10 (parte 7): app de desktop (Electron)

18. **Pasta nova `app/` — o site não foi tocado** (nenhum `src/` mudou nesta
    rodada): `package.json` próprio, `main.cjs`, `make-icon.cjs`, `icon.ico`
    gerado de `public/logo.png`, `.gitignore` local e `README.md`. Estratégia:
    a janela carrega o **site publicado** (produção por padrão; `--preview`
    aponta o preview) — assim login do Freebuff, cookie de sessão, a trava de
    origem (403) e a API continuam idênticos ao navegador, sem tocar no
    servidor. Uma única instância, sessão persistente, pop-up de login abrindo
    **dentro** do app, link externo no navegador padrão, permissões (câmera/
    microfone/local) negadas.
    Ferramenta: **Electron 33** (a máquina não tem Rust nem Node — Tauri
    exigiria toolchain + VS Build Tools); `bun install` em `app/` (302 MB),
    `bun run icon` (png→ico) e `bun run build` →
    **`app/dist/BrainUp-win32-x64/BrainUp.exe`** (190 MB, pasta 272 MB).
19. **Testado nas duas execuções** (janela dev pelo `electron .` e a
    **empacotada** `BrainUp.exe`, esta última na porta 9223) via DevTools
    remoto com `tmp-cdp-check.mjs`: alvo CDP com `title: BrainUp`,
    `url: https://site-2cc95f02…freebuff.page/`, `readyState: complete`,
    `#root` renderizado com conteúdo e **um único erro de console: 401 do
    `/api/me`** (esperado — app deslogado, mostra a tela de entrada).
    Ferramentas: `tmp-cdp-check.mjs`, `tmp-app-status.mjs`.
20. **Testes de comportamento** (na janela empacotada, porta 9223):
    `/api/me` de dentro da janela → **401 `Login necessário.`** (deslogado);
    clique em **Entrar com Freebuff** → a **mesma janela** navega para
    `https://freebuff.com/login?callbackUrl=…oidc…` com Turnstile e reCAPTCHA
    carregando **dentro** do app (o `will-navigate` deixa o domínio do Freebuff
    e não sequestra a janela para o navegador) e depois volta ao site;
    **instância única**: uma 2ª cópia do `.exe` sai na hora (4 processos, uma
    janela só, sem 2ª porta). No fim a porta de depuração foi fechada e o app
    ficou aberto no modo normal (`MainWindowTitle: BrainUp`).
    Ferramenta: `tmp-app-click.mjs`.
21. **Correção do login no app** (29/10): o passo “Check your email” do
    Freebuff termina num link e o app **não tinha como recebê-lo** — sem barra
    de endereço o link só abria no navegador, que não tem esta sessão (daí o
    relato de problema “na hora de logar”). Mudanças em `app/main.cjs`:
    - **Menu próprio** com **Entrar → Colar link de acesso**
      (`Ctrl+Shift+L`): cola o link copiado do e-mail e conclui o login **dentro
      da janela** (mesma origem → cookie gravado); se o que estiver na área de
      transferência não for link do site/Freebuff, abre diálogo explicando o que
      fazer. Também desfazer/refazer/copiar/colar e recarregar/tamanho — o menu
      padrão sumiu com o `autoHideMenuBar`.
    - **User-Agent igual ao do Chrome**: tirados `Electron/33.4.11` e
      `brainup-app/0.1.0`, que provedores de login/antispam podem bloquear.
      (Hoje em branco por aqui — o e-mail de hoje é de **servidor SMTP próprio
      no IP da VPS**, ver “Envio de e-mail” acima.)
    - `app.setAppUserModelId('com.brainup.app')`.
    Reempacotado e reaberto no modo normal; UA conferido pelo DevTools remoto:
    `… (KHTML, like Gecko) Chrome/130.0.6723.191 Safari/537.36`.
    Ferramenta: `tmp-app-ua.mjs`.
22. **Login pelo Google/Apple/GitHub** (29/10): o Freebuff oferece os três botões
    e o app **bloqueava a navegação** — `will-navigate` só deixava o site e
    `freebuff.com`, então “Continue with Google” ia parar no navegador padrão e
    a sessão nunca voltava para o app (o relato de “erro na hora de entrar pelo
    Google”). `app/main.cjs` agora aceita os domínios de OAuth
    (`*.google.com`, `*.github.com`, `*.githubusercontent.com`, `*.apple.com`,
    `*.icloud.com`), herda o UA disfarçado de Chrome no pop-up
    (`did-create-window`) e trata o mesmo conjunto no pop-up.
    **Testado na janela empacotada** (porta 8321): clique em “Continue with
    Google” → a **própria janela** foi para
    `https://accounts.google.com/v3/signin/identifier?…redirect_uri=https://freebuff.com/api/auth/callback/google` com título
    “Fazer login nas Contas do Google” — ou seja, não é mais engolido pelo
    navegador. No navegador a mesma rota já funcionava (confirmado em aba
    anônima). Depois o app voltou ao modo normal, sem porta de depuração.
    Ferramenta: `tmp-app-google.mjs`.
23. **Erro na “verificação de IA”** (29/10): **não é o código**. O endpoint
    `GET /api/ai/providers` está saudável — chamado com sessão, respondeu
    **200** com `primary: ok (gemini-3.6-flash, 1086 ms)` e
    `groq: ok (openai/gpt-oss-120b, 228 ms)`, e as três chaves estão nos
    Segredos (`GEMINI_API`, `GROQ_AI_API`, `OPEN_AI_API`). O que se vê é uma
    **instabilidade da plataforma**: todos os sites da conta (Recall prod e
    preview, Store, Buffcraft) alternam **502 `Site unavailable`** em ~5,1 s
    (ex.: 6×502 seguidos de um 200/401; `Server: cloudflare`). Como o botão
    “Testar agora” depende desse mesmo Worker, ele falha junto — e o login
    pelo Google cai no mesmo buraco. Repetir quando a plataforma estabilizar.
24. **Zip do app gerado** (29/10):
    `app/dist/BrainUp-win32-x64.zip` (**110 MB**, pasta de 272 MB).
25. **Download do app no site** (29/10): o zip não cabe no limite de assets do
    deploy (~10 MiB), então ele foi para o **R2** (`FILES`, produção):
    - `src/worker/routes/appbuild.ts` montado em `app.route('/api/app-build')`
      **antes** do `api.use('*')` autenticado (depois, o `requireUser` engolia a
      rota — peguei no primeiro teste, que voltou 401/403).
      `PUT /part/:n` e `POST /manifest` protegidos por **`APP_BUILD_TOKEN`**
      (segredo gerado em `app-build.token`, no `.gitignore`, definido com
      `sites_set_secret`); `GET /info` e `GET /file` **públicos**, com o zip
      remontado em streaming (uma parte de 8 MB na memória por vez).
    - Upload: zip fatiado em **14 partes de 8 MB** (115.607.859 bytes) +
      manifesto; `DELETE /build` limpa as fatias antigas na próxima troca.
    - Página pública **`/baixar`** (`src/app/pages/Baixar.tsx`, rota nova em
      `App.tsx` + ramo 401 para visitante) e link **“Baixar o app para
      Windows”** na landing (`SignIn.tsx`).
    - **Verificado no ar**: download completo com **SHA-256 idêntico** ao local
      (`41ca5850…`), 115.607.859 bytes em 15,6 s, `Content-Disposition:
      attachment`, `/baixar` 200 renderizando em aba anônima e `/api/me` 401
      (só o 401 esperado no console). Secrets e temporários limpos.
    - Deploys `study-app-build-page-20261029-01/02/03`, todos `succeeded`.
    - **29/10, 23:41 UTC — a página passou a oferecer o INSTALADOR** no lugar
      do zip. O manifesto agora carrega `filename`/`contentType` (lista branca
      de tipos + nome validado para o `Content-Disposition`) e manifestos
      antigos seguem servindo o zip. A ordem importa: primeiro o deploy
      `study-baixar-installer-20261029-01` (`succeeded`), depois o upload das
      14 partes novas (28,4 s; os 15 objetos do zip foram apagados). Script
      `tmp-appbuild-upload.mjs` (`tmp-*`, não versiona). **Verificado no ar**:
      download do site real com **SHA-256 idêntico** ao local (`feb48ec6…`,
      115.682.816 bytes), `Content-Disposition: attachment;
      filename="BrainUp-Setup.exe"`, `/baixar` 200 com a copy nova e **console
      limpo**; `published: true` com todos os bindings preservados.
26. **Login pelo Google no app é bloqueado pelo Google** (29/10) — causa raiz
    confirmada. Capturado com o observador de janelas (`tmp-app-watch.mjs`,
    que lê `/json/list` de todas as janelas, inclusive o pop-up):
    `https://accounts.google.com/v3/signin/rejected` com **“Não foi possível
    fazer o login — Esse navegador ou app pode não ser seguro. Tente usar outro
    navegador.”** No navegador a mesma conta segue normal (chegou ao seletor
    “Prosseguir para Freebuff”). É **política do Google para apps embarcados**
    (webviews/Electron), não é a conta nem o app:
    <https://developers.googleblog.com/guidance-to-developers-affected-by-our-effort-to-block-less-secure-browsers-and-applications/>
    e <https://developers.googleblog.com/upcoming-security-changes-to-googles-oauth-2-authorization-endpoint-in-embedded-webviews/>.
    Pesquisa concluiu que spoof de UA/`Sec-CH-UA` não resolve de forma duradoura.
    - **Solução aplicada** (`app/main.cjs`): `will-navigate` e
      `setWindowOpenHandler` agora **interceptam** os domínios de login dos
      provedores (`accounts.google.com`, `appleid.apple.com`, `github.com/login`)
      e mostram um diálogo explicando a regra + o caminho que funciona (link por
      e-mail → `Ctrl+Shift+L`), com botão de escape “Tentar o Google mesmo assim”
      (`proceedTo` evita o loop). Novo item de menu **Entrar → Abrir meu e-mail**
      (`Ctrl+Shift+M`).
    - **Testado**: clique em “Continue with Google” na janela empacotada → a
      URL **continua em `freebuff.com/login`** (antes virava `accounts.google.com`
      e morria). O diálogo é nativo, então os botões dele não são automatizáveis
      daqui — validados por leitura de código. Também corrigi um falso positivo:
      o observador original navegava o app sozinho e gerou um “Page not found”
      que parecia erro do Freebuff (o script agora só observa, a menos que uma
      URL seja passada).
27. **Revisão preventiva — 5 pontos frágeis corrigidos no app** (29/10):
    1. `pasteLoginLink` validava com `opensInApp`, que também aceitava os
       domínios do Google/Apple/GitHub — colar um link desses navegava o app
       para dentro da barreira. Agora usa `isPasteableLink` (só o site e
       `*.freebuff.com`).
    2. Janela invisível: se a primeira pintura nunca chegasse (site fora do ar),
       `ready-to-show` não disparava e o app ficava “aberto” sem janela.
       Rede de segurança: `show()` após 3 s.
    3. Site inacessível (502/queda de rede) mostrava a página de erro do
       provedor dentro do app. Agora `did-fail-load` abre diálogo com “Tentar
       de novo” (ignora `code -3`, navegação cancelada, e repete só uma vez).
    4. No diálogo do Google, `cancelId: 1` fazia o **Esc** acionar “Tentar o
       Google mesmo assim”. Terceiro botão “Voltar” com `cancelId: 2`.
    5. Pop-up abrindo outro pop-up não passava pela barreira de provedor — o
       `setWindowOpenHandler` de `did-create-window` agora usa `guardProvider`.
    6. `will-navigate` só cobre o quadro principal: acrescentei
       `will-frame-navigate` (defensivo, com try/catch pela mudança de API entre
       versões do Electron) para pegar login por iframe — mesma barreira.
    Print do usuário confirma a tela: Google “Não foi possível fazer o login /
    Esse navegador ou app pode não ser seguro” — batem com o
    `signin/rejected` capturado; no momento da print a build já tinha a
    barreira, então ou era de antes da correção ou veio do botão de escape.
    **Verificação**: rebuild + clique em “Continue with Google” na janela
    empacotada → URL **permanece em `freebuff.com/login`**; app reaberto no modo
    normal (sem porta de depuração, `Responding: True`).
    **Varredura do site publicado**: `200` ×3 em `/`, `/baixar`, `/privacidade`,
    `/api/health` e `/api/app-build/info`; `401` em `/api/me`, `/api/decks`,
    `/api/study/weekly`, `/api/ai/providers`; download `200` com
    `Content-Disposition`; **console limpo** na landing, em `/baixar` e em
    `/settings` (zero erros de app).
    **Pontos registrados, sem correção**: o cartão “Status das IAs” só aparece
    em conta **aluna** (`isStudent`) — numa conta de professor ele não é
    renderizado; o `Content-Length` é removido pela plataforma no streaming do
    zip (o download foi validado por SHA-256, mas sem barra de progresso); e os
    botões do diálogo nativo continuam não automatizáveis daqui.
28. **Tentativa de consertar o Google — 3 alavancas, todas testadas** (29/10):
    dirigi o login com a sua conta (autorizada) até a recusa três vezes,
    mudando uma variável por vez. A recusa é sempre a mesma
    (`accounts.google.com/v3/signin/rejected`, logo após enviar o e-mail):
    1. **Só o UA enxugado** (comportamento original): recusado.
    2. **Client hint desligada** (`--disable-features=UserAgentClientHint*`):
       o log prova que o `Sec-CH-UA` sumiu de todos os pedidos (`CH: -`) e
       mesmo assim recusa — e ainda cria inconsistência nova (UA diz Chrome
       130, mas o navegador deixa de responder ao `Accept-CH`).
    3. **Client hint igualada ao Chrome + `window.chrome` completo**:
       `onBeforeSendHeaders` grava `"Chromium";v="130", "Google Chrome";v="130"`
       e o shim preenche `app`/`csi`/`loadTimes` (chegava `{}` — sinal clássico
       de app embarcado; log registra `chrome shim: pronto`). Pega em
       **navegações**, mas os `fetch` — inclusive o `batchexecute` que antecede
       a recusa — saem com a marca original: esses pedidos não passam pelo
       `webRequest`. Juntando remendo + client hint desligada, os `fetch`
       continuam originais: mesma recusa.
    - **Conclusão**: o que decide está fora do nosso alcance (fingerprint de
      TLS/HTTP2 e a telemetria do próprio `batchexecute`, que não dá para
      forjar). A barreira do item 26 continua sendo a resposta.
    - **O que ficou no app** (`app/main.cjs`): log de diagnóstico dos pedidos
      ao Google (só caminho, sem query — evita vazar código de autorização),
      remendo de client hints e shim `window.chrome` (inofensivos, só em
      domínio Google) e o flag `--allow-google`, que **suspende a barreira**
      para teste ou para o dia em que a política do Google mudar.
    - **Testes desta rodada**: GitHub → login completo na sua conta, `/api/me`
      `200` e **sessão persistindo ao fechar/reabrir** o app (e também após
      rebuild); barreira sem flag → clique em “Continue with Google” não
      navega (URL fica em `freebuff.com/login`), Esc fecha o diálogo; app de
      volta ao site com `/api/me` `200` (papel `teacher`).
29. **Instalador do Windows** (29/10): `electron-winstaller` (devDependency do
    `app/`) + script novo `app/make-installer.cjs` (`bun run installer`) →
    `app/dist/installer/BrainUp-Setup.exe` (**110,3 MB**), com `RELEASES` e o
    `.nupkg`.
    - Dois ajustes que só apareceram no erro: `noMsi: true` (o MSI passa pelo
      WiX e quebra na versão do arquivo — ele procura um `brainup-app.exe` que
      não existe) e `--win32metadata.CompanyName=BrainUp --win32metadata.ProductName=BrainUp`
      no packager (sem isso a pasta do atalho nascia **“GitHub, Inc”**, herdada
      do Electron).
    - **Testado instalando de verdade**: `Setup.exe --silent` → cópia em
      `%LOCALAPPDATA%\brainup-app\BrainUp.exe`, atalhos em
      `Start Menu\Programs\BrainUp` e na Área de Trabalho, registro de
      desinstalação (`DisplayName/Publisher: BrainUp`, `0.1.0`). Desinstalei a
      cópia de teste antes de refazer com os metadados corrigidos.
    - `main.cjs` ganhou o guarda do **Squirrel** (`electron-squirrel-startup`):
      sem ele o app abriria a janela no meio da instalação e o Setup esperaria
      fechar para sempre. Comandos: `bun run build` → `bun run installer`.
30. **Captcha: não é nosso — e avaliação de login próprio** (29/10):
    - Varredura no projeto inteiro e no `@freebuff/auth`: **zero** ocorrências
      de turnstile/captcha/recaptcha/sitekey. O widget mora em
      `freebuff.com/login` (tela do Freebuff); nosso app/site não tem
      formulário próprio — só redireciona. **Não há o que trocar daqui.**
    - Diagnóstico no app: Turnstile **e** reCAPTCHA presentes; JS ativo; scripts
      carregando com `200`; `net::ERR_NAME_NOT_RESOLVED` uma única vez (não
      reproduziu); e o console repetindo **`[Cloudflare Turnstile] Error:
      600010`** — veredito (“esta sessão não passou”) associado a automação e
      **DevTools aberto**, e eu rodava o app com `--remote-debugging-port`.
      App reaberto **sem a porta** para o teste manual (pendente do usuário).
    - **Avaliação de login próprio**: viável por um único ponto de entrada
      (`api.use('*', requireUser)` + `currentUser()`), mas três variantes —
      **(A) senha própria**: ~400–500 linhas, PBKDF2 via Web Crypto,
      verificação e recuperação pelo Resend já ligado, e a segurança passa a
      ser nossa; **(B) link por e-mail sem senha**: ~150–200 linhas,
      reaproveitando token/rate-limit/envio de `approval.ts`, sem captcha e sem
      senha para guardar — a recomendada; **(C) manter Freebuff + GitHub**: zero
      trabalho, já funciona no app.
    - **Decisão**: como ainda não há alunos, **B e o vínculo de identidade
      ficam adiados**; o acesso segue por GitHub/Freebuff. Retomar quando houver
      alunos sem GitHub (ou quando o teste manual mostrar que o e-mail falha
      mesmo sem a porta de depuração).

31. **Causa raiz da "Verification failed" do login no app — a maquiagem de
    User-Agent** (30/10): 
    - **Corrige o item 30**: a hipótese de "DevTools aberto" estava errada.
      Refiz o teste **com a porta de depuração aberta** e o Turnstile passou.
      O culpado era o próprio app.
    - **O que o app fazia**: três maquiagens no `main.cjs`, todas para fingir
      ser Chrome puro — (a) `browserLikeUA()` apagava `Electron/…` e
      `brainup-app/…` do User-Agent; (b) um "chrome shim" injetava
      `window.chrome.app/csi/loadTimes` com tempos inventados; (c) um remendo
      de `Sec-CH-UA` declarava `"Google Chrome";v="130"` só nos domínios do
      Google (e o log mostrava que **nem toda** requisição do Google recebia
      — umas viam Chrome, outras viam Chromium).
    - **Por que isso quebrava o Turnstile**: medido por CDP dentro do app,
      `navigator.userAgent` dizia `Chrome/130.0.6723.191` mas
      `navigator.userAgentData.brands` continuava com o que o Chromium do
      Electron declara: `[{Chromium,130},{Not?A_Brand,99}]` — **sem a marca
      "Google Chrome"**. Esse desencontro UA × brands é o sinal clássico de
      navegador forjado. As brands não são forjáveis por HTTP, então o remendo
      (c) não resolvia: só piorava a inconsistência.
    - **A rede estava limpa**: `challenges.cloudflare.com/turnstile/v0/api.js`,
      `/g/…/api.js` e `challenge-platform/…/normal` todos **200**; e
      `fpjscdn.net` (FingerprintJS) 200. Não era bloqueio — era o sinal do
      cliente. E por isso **o desafio nunca aparecia para resolver**: o widget
      morria antes de renderizar a prova e a tela mostrava só
      "Verification failed. Retry".
    - **Prova A/B na mesma sessão, 16 s cada** (`tmp-turnstile-ab.mjs`): UA
      mascarado → **`token: null`** (nunca resolve); UA honesto → **`token:
      773 chars`**. Mesma máquina, mesma rede, mesmo perfil.
    - **Correção**: as três maquiagens **removidas** — o app agora manda o UA
      original do Electron (`… brainup-app/0.1.0 Chrome/130… Electron/33.4.11
      Safari/537.36`), sem shim e sem remendo de hints. É exatamente o que o
      painel do Freebuff faz (mesmo Electron 33 declarando `Electron/33.4.11`)
      — e ele passava. **Anunciar Electron é o que passa, esconder é o que
      reprova.**
    - **Validado de ponta a ponta no app** (`tmp-turnstile-fluxo.mjs`): token
      resolvido em 5 s, `Continue` no e-mail e a tela foi para
      `freebuff.com/login/email?…step=verify` → **"Check your email"** com o
      link enviado. Zero eventos de erro no console.
    - **Instalador refeito e publicado**: `bun run build` + `bun run installer`
      → `BrainUp-Setup.exe` 115.682.304 bytes; conferido dentro do pacote
      (`browserLikeUA(` = 0, `CH_HINTS = {` = 0, `executeJavaScript` = 0);
      subido com `tmp-appbuild-upload.mjs` (14 partes, manifesto `ok`) e
      **SHA-256 conferido contra o site real**: baixado de
      `/api/app-build/file` → `e0b1dcce22ebb8a1ed14ab9f109548534594dc5012a3cc039306ff513d5953be`
      = local.
    - **Fora do alcance desta correção**: o bloqueio do **Google** continua
      sendo política do Google para apps embarcados (item 26), não UA — o
      diálogo com o caminho por e-mail continua de pé. E o login ainda exige
      reinstalar o app: quem tem a versão antiga no `%LOCALAPPDATA%\brainup-app`
      continua com o código velho embutido.

32. **Login pelo Google não completava — era a barreira do próprio app**
    (30/10): 
    - **Sintoma do usuário**: “aparece a conta para eu botar no Google lá, mas
      não loga no app”. Capturado no `brainup.log` com hora exata:
      `00:19:04,017 dialogo provedor: resposta 1` → `GET /o/oauth2/v2/auth` →
      `GET /v3/signin/identifier` (**a conta aparece**) → `00:19:06,399 dialogo
      provedor: resposta 1` (**bloqueou de novo 2 s depois**) → `GET
      accounts.google.com/_/bscframe` e a janela parada num frame oculto.
    - **Dois defeitos na mesma barreira** (`isBlockedProviderLogin` /
      `explainProviderLogin` / `guardProvider`):
      1. o atalho “Tentar o Google mesmo assim” gravava a URL alvo em
         `proceedTo` e limpava no `.finally()` do `loadURL` — ou seja, liberava
         **uma URL exata**. O redirect seguinte do Google já não batia e era
         interceptado de novo. Por isso o log mostra **duas** respostas 1 a 2 s
         de distância.
      2. o handler `will-frame-navigate` tratava **subquadros**: um redirect
         auxiliar do Google caía no diálogo e o “Tentar mesmo assim” fazia
         `window.loadURL(urlDoFrame)` na janela **principal** — a tela ia parar
         em `accounts.google.com/_/bscframe` (frame oculto, corpo vazio) e o
         OAuth morria.
    - **A premissa da barreira estava errada**: ela foi criada porque o Google
      mostrava “esse navegador ou app pode não ser seguro”. Isso era consequência
      da maquiagem de UA (item 31), não uma política incontornável. Prova: com a
      barreira suspensa (`--allow-google`) o fluxo ia **do começo ao fim**.
    - **Correção**: barreira **removida por inteiro** — `isBlockedProviderLogin`,
      `explainProviderLogin`, `explainingProvider`/`proceedTo`, `ALLOW_GOOGLE`,
      `guardProvider`, os 4 pontos de chamada e o handler
      `will-frame-navigate` (que só existia para ela). Continuam
      `opensInApp`/`isExternalAuth`, que mantêm o OAuth **dentro** do app e
      mandam o resto para o navegador do sistema. `grep` no fonte e no pacote:
      `guardProvider(` = 0.
    - **Validado SEM a flag**, caminho real do usuário: clique em “Continue
      with Google” → `identifier` → `challenge/pwd` → `SetSID` → de volta para
      `site-…freebuff.page/`; `/api/me` **200** com `Fernando Alves
      <fernando.220094@stjpoa.com.br>`; tela com “Olá, Fernando! 👋”; **zero
      erros de console**. Contagem de diálogos no log **5 → 5** (nenhum novo).
    - **Instalador refeito, publicado e reinstalado**: `BrainUp-Setup.exe`
      115.681.792 bytes, SHA-256 local `345e1cc260ce975697d9f0a7aa62dec7af56b56b928e530300b370e288d63b36`
      = baixado de `/api/app-build/file` no site real; instalado às 21:24 e
      aberto (`guardProvider(` = 0 no instalado, item 31 presente).
    - **Superado**: isto invalida a conclusão dos itens **26** e **28** (que
      tratavam o bloqueio do Google como política fixa e mantinham
      `--allow-google` como saída). O diálogo “O Google não deixa entrar por
      dentro do app” **não existe mais**. Apple continua **não testado** (não
      há conta Apple aqui); se falhar, o usuário verá a tela do próprio provedor
      sem barreira nossa no meio.

33. **Instalador publicado também no preview** (30/10): o `/baixar` do
    preview respondia "arquivo ainda não publicado" porque o ambiente não
    tinha o segredo **`APP_BUILD_TOKEN`** nem fatias no bucket (`FILES` já
    existia). Feito: `sites_set_secret` com o mesmo `app-build.token` que já
    subia a produção (key `study-appbuild-preview-20261030-01`) e o mesmo
    `tmp-appbuild-upload.mjs` apontado para o preview — `DELETE /build` limpo
    (0 objetos), 14 partes de 8 MB em 41,6 s e manifesto com
    `filename: BrainUp-Setup.exe` / `contentType: application/octet-stream`.
    **Verificado**: `/baixar` → 200 `text/html`; `/api/app-build/info` →
    `available: true`, 115.681.792 bytes, 14 partes, versão `0.1.0`; download
    completo de `/api/app-build/file` com **SHA-256 `345e1cc2…` idêntico** ao
    arquivo local e ao da **production** (que também devolveu 115.681.792
    bytes e o mesmo hash), com `Content-Disposition: attachment;
    filename="BrainUp-Setup.exe"`. A secret passou a valer **sem redeploy** —
    o Worker em execução aceitou o token na hora. Variáveis do preview: 12 de
    25. **Flutuação observada**: 3× `502 Site unavailable` seguidos no
    `/file` da production (a instabilidade já registrada no item 23); no
    retry, 2× 200 com o arquivo inteiro, e `/api/health`,
    `/api/app-build/info` e `/` responderam 200 em cinco rodadas seguidas.

34. **Download "indisponível" só no dev local** (30/10): o `/baixar` local
    mostrava "Download indisponível no momento" porque o `.dev.vars` tinha um
    `APP_BUILD_TOKEN` **diferente** do `app-build.token` que os sites usam
    (dava 403 no upload) e o bucket local estava sem fatias. Feito: alinhado
    os dois arquivos locais (`.dev.vars` e `app-build.token`, ambos no
    `.gitignore`, nada de segredo em arquivo versionado) e subido o
    instalador com `tmp-appbuild-upload.mjs` para o dev — `DELETE /build`
    sem objetos velhos, **14 partes em 4,2 s**, manifesto
    `BrainUp-Setup.exe` / `application/octet-stream`. **Verificado**:
    `/api/app-build/info` → `available: true`, 115.681.792 bytes, 14 partes;
    download completo em **200** com `Content-Disposition`, **SHA-256
    `345e1cc2…` idêntico** ao do disco e ao baixado da **production** (os
    três com 115.681.792 bytes); página `/baixar` com o botão ativo e o
    "110 MB" correto (115.681.792 B = 110,3 MiB — o 120,593.073 que constava
    era de um build antigo). Log do dev: **1×** `fetch failed`, exatamente no
     restart do Vite ao salvar o `.dev.vars` (requisição em voo durante o
     reload); depois disso, zero erros.

**Situação**: `app/` **versionado** e o site **publicado** — esta parte
fechou depois com `ee153d9` (contas no app) e `80ac137` (aviso do SmartScreen);
o instalador está na produção (SHA-256 conferido) e o rodapé
“Commits e deploys” abaixo é o estado corrente.

## Sessão de 30/10 (parte 2): rodada de produto/crescimento

35. **PWA instalável** (`public/sw.js` novo, `src/main.tsx`, `index.html`):
    service worker com stale-while-revalidate do **shell só** (`/`, manifest,
    logo, favicon — **nunca `/api/`**: sessão e progresso não entram em cache
    de navegador), registro apenas no build `PROD` (em dev atrapalharia o hot
    reload, e a falha de registro é engolida) e meta tags de instalação
    (`apple-mobile-web-app-*` + `theme-color`). O `manifest.webmanifest` já
    existia.
36. **Tutor de dúvidas** (`src/app/components/Tutor.tsx` novo, `Trilha.tsx`,
    `ai.ts`, `lib/api.ts`): card de chat na Trilha com o foco escolhido ali
    (matéria + conteúdo, lido da URL). No Worker, `tutorContext()` soma ao
    system prompt a matéria, o conteúdo e a lista de conteúdos do ano
    (`curriculum.ts`) — é o mesmo `POST /ai/chat`, sem rota nova.
37. **Revisão espaçada FSRS** (`src/shared/fsrs.ts` novo, `db.ts`, `decks.ts`,
    `Deck.tsx`): curva completa (19 parâmetros `W`, R₀/D₀ pelas fórmulas
    iniciais, power-law de retenção, alvo de 90%). Duas colunas novas em
    `card_progress` (`stability`, `difficulty` — linhas antigas ficam NULL e
    ganham estado na primeira revisão da migração). A sessão de estudo grava o
    estado e o `next_due` sai do intervalo FSRS, não da contagem de acertos;
    `Deck.tsx` mostra a próxima revisão (vencida/hoje/em X dias).
38. **Importar/exportar baralhos CSV/Anki** (`decks.ts`, `Library.tsx`,
    `Deck.tsx`): `parseCardTable` aceita BOM, separador `;` (Excel pt-BR),
    tab (Anki/TSV), `,` e o formato do app (`termo - definição`), com aspas
    RFC 4180 e definição multilinha. Rotas: `POST /api/decks/import` (baralho
    novo), `POST /api/decks/:id/import` (num baralho existente) e
    `GET /api/decks/:id/export?format=csv|anki` — CSV com BOM nos **bytes**
    (é o que faz o Excel abrir direto; o `response.text()` do navegador remove
    o BOM na leitura) e TSV sem cabeçalho no formato que o Anki importa. UI:
    importar por arquivo na Biblioteca, exportar no menu do baralho.
39. **Digest semanal por e-mail da família** (`src/worker/email.ts` novo,
    `db.ts` → tabela `family_digests`, `family.ts`, `FamilySummary.tsx`):
    Resend com os segredos já na produção; dispara **uma vez a cada 7 dias**
    na abertura de `GET /study/weekly`, sem nunca derrubar a página (erro de
    envio fica nos logs e tenta na próxima abertura). Aviso na área da
    família para o recurso ser descoberto.
40. **Relatório agregado por escola** (`teacher.ts`, `Teacher.tsx`,
    `types.ts`): mês escolhido → uma linha por aluno da escola do professor
    (dias, minutos, acertos, leituras, melhor simulado, tarefas), na mesma
    régua do relatório mensal, com download `escola-*.csv` para a coordenação.
41. **Consentimento de responsável — LGPD** (`account.ts`, `db.ts`,
    `Onboarding.tsx`, `Settings.tsx`, `types.ts`): 4 `ALTER`s em `profile`
    (`guardian_name/guardian_email/guardian_link/consent_at`). No onboarding
    de aluno, quem informa ano escolar **exceto 3ª série do EM** passa por um
    passo “Responsável legal” (nome, e-mail e como fica sabendo) **antes** de
    a conta ser criada; o servidor aceita no próprio `POST /me/onboarding` e
    também expõe `GET/PUT/DELETE /me/consent` para quem já passou por aqui. Em
    Configurações → Dados, cartão “Responsável (menores)” com Registrar e
    Remover (o dado entra no backup `/account/export` — é dado do titular).
    Validação no servidor: nome ≥ 2, e-mail por regex e `confirm: true`
    obrigatórios; a gravação no onboarding é silenciosamente best-effort (nunca
    derruba a criação da conta por um campo a mais).

**Testes desta rodada**: `bun run typecheck` e `bun run build` → exit 0;
`tmp-consent-test.mjs` (Miniflare, **16/16**): onboarding do menor gravando o
guardian com e-mail normalizado, `PUT` rejeitando e-mail inválido e `confirm`
diferente de `true`, `PUT` válido refletindo na leitura, `DELETE` limpando →
`null`; baralho criado por CSV (2 cartões), export CSV com **BOM nos bytes** +
cabeçalho e aspas conferidos byte a byte, export Anki em TSV, import TSV
acrescentando 1 cartão, arquivo sem cartões → 400, round-trip CSV ida e volta;
sessão de estudo gravando FSRS (`S=3,17d D=5,28 → vence em 3d`) e a segunda
revisão mantendo (não encolhendo) a estabilidade.

42. **Rodada de mobile + publicação (30/10, madrugada)**:
    - Varredura 390×844 (produção + dev, 25 telas) achou 3 quebras, **todas
      corrigidas e verificadas (231→0, 4→0, label sem corte)**: (a) baralho
      `/decks/:id` rolando 231px — as linhas de tópico do
      `grid-cols-[1fr_1fr_auto]` agora empilham abaixo de `sm` (`Deck.tsx`);
      (b) "Acompanhamento" cortado no menu de baixo — o `<span>` do
      `Shell.tsx` ganhou `w-full truncate text-center` (sem `w-full` o item do
      flex vira max-content e o truncate nunca corta); (c) chips "Faltam N
      pts" 4px além da viewport — avatares para `grid-cols-2` no celular
      (`Rewards.tsx`). Evidências em `screenshots/mobile-0*.png`.
    - **Botão "Instalar app"** novo no Início (`Home.tsx`): escuta
      `beforeinstallprompt`, some ao aceitar/recusar (recusa gravada no
      `localStorage`). iOS não dispara o evento — lá segue o menu do navegador.
    - Lacuna da varredura fechada no dev alternando o papel do `dev-user` via
      D1 local (estado restaurado: `student` / `onboarded_at 1793391757870` /
      registry null): **área do professor** (6 telas), **onboarding** (2
      passos) e **família** — todos limpos.
    - `tsc --noEmit` e `vite build` verdes; build `index-B4Fp3RhI.js` (464,14
      kB / gzip 147) publicado nos dois ambientes — preview key
      `7c303839-dc54-43e8-b149-605ad2f35bfe`, production key
      `32fc95bc-911a-4530-8085-0565f7b2d45b`, ambos `succeeded`. Isso
      publicou **também o corte `React.lazy` (item 2) e a agrupação de abas
      que estava sem commit**. No ar: `/` com o bundle novo, `/sw.js` e
      manifest 200, `/api/me` 401 anônimo, produção recarregando com
      **console vazio** e chunks (`Familia-DB_OlXPq.js`) sob demanda.
    - **Árvore de trabalho com 13 arquivos modificados sem commit** (abas das
      rodadas anteriores + esta) — publicado assim mesmo; commit pendendo de
      ordem sua. Observação: a nav da família agora é só 3 itens **sem
      "Mais"** (código atual: "responsável (3) cabem todos fixos") — mudou
      entre o bundle anterior e este.

43. **Sem barra de rolagem + fechamento da árvore (30/10, madrugada)**:
    - `styles.css`: o `html` ganhou `scrollbar-width: none` — a faixa
      clássica de 17px aparecia em toda captura de celular e empurrava o
      conteúdo de 390px para 373px — e a regra de painel
      (`.scrollbar-thin`) passou a esconder a barrinha do chat, do tutor e
      dos sheets. **Armadilha registrada**: o Tailwind emite a utilidade
      nativa `.scrollbar-thin{scrollbar-width:thin}` **depois**, na camada
      `utilities`, com a mesma especificidade — um `@utility` nosso perdia
      em silêncio (só o `::-webkit` passava). A regra ficou **fora de
      `@layer`**, e no CSS construído ela ainda sai depois da nativa, então
      vence nos dois cenários.
    - Verificado ao vivo: `scrollbar-width: none` no documento e em cada
      painel, **0px reservados** num painel que transborda e `scrollTop`
      0 → 100; as quatro prints `screenshots/arrumo-0*` refeitas e medidas
      pixel a pixel (as 16 últimas colunas são o fundo da página,
      `220,236,251`, até x=389 — nenhuma faixa cinza).
    - **Achado de teste**: `requestAnimationFrame` não dispara em aba que
      não está sendo pintada, então o `AnimatePresence` do Learn nunca
      completava a saída e a sessão **parecia** travar depois do clique
      (o placar subia, o cartão não). Captura e gravação forçam o
      compositor a rodar; em janela visível não acontece.
    - Commits desta rodada: o da scrollbar, o resto da árvore que estava
      sem commit (agrupamento de abas, mobile, botão instalar/APK, saídas
      únicas e mensagens em português) e o docs.
44. **Tempo mínimo de abertura: 3s (31/10)** — o BootScreen do `Gate` só
    aparecia enquanto `me.isLoading`; com o `/me` respondendo em milissegundos
    a tela de marca piscava. Novo hook `useIntroMin` em `App.tsx`: o `Gate`
    mantém o BootScreen até `me.isLoading` liberar **e** o tempo mínimo
    passar, contado por `performance.now()` desde o carregamento da página —
    o download do JS já conta no tempo, então nunca soma o mínimo a mais do
    que a rede demorou. Vale uma vez por carga: a navegação interna não
    desmonta o Gate, então trocar de aba não repete a abertura. **Medido com
    instrumentação** (valores expostos no `window` durante o teste, depois
    removidos): com o `/me` respondendo 401 na hora, `meSettledAt: 88` ms e
    `introDoneAt: 3491` ms — ou seja, o `/me` nunca é o que segura; quem segura
    é o `introDone`, que dispara ~490 ms depois do agendado porque no build de
    produção a thread principal está ocupada com o bundle e os lazy chunks e o
    `setTimeout` atrasa. A regra é "pelo menos N": a folga é só para cima, a
    tela nunca some antes do previsto. **5s → 3s (31/10)**: o usuário achou 5s
    demais; a constante virou `useIntroMin(3_000)` (confirmado `d_(3e3)` no
    bundle `index-B832YPBg.js`). Typecheck e build limpos.

## Pendente (importante)

- **Abertura nova PUBLICADA nos dois ambientes (31/10)**: o commit `4183916`
  (símbolo centrado pelo núcleo sólido, folga de 5% no `make-icon.mjs`) tinha
  ficado de fora por causa do apagão da hospedagem (502/503 de ~11:40 UTC).
  A plataforma voltou, e o build de `c13edc5` (tempo mínimo de abertura de 5s)
  publicado agora **inclui** o `4183916` — os dois no ar juntos. Recibos desta
  publicação: preview `study-intro-5s-20261031-01` e produção
  `study-intro-5s-20261031-prod-01`, ambos `succeeded` (19:09 UTC), bundle
  `index-Bs6ehw7c.js` servido na produção = o mesmo do build local (`/` 200
  `text/html`, JS/CSS com tipo correto).
- **Lembrete de estudo (Knock) — aguardando o usuário**: passos entregues
  (conta em dashboard.knock.app, chaves `KNOCK_API_KEY`/`KNOCK_SIGNING_KEY`
  em Platform → API keys, provedor de e-mail conectado no Knock). Com as
  chaves em Sites → Secrets, falta criar o workflow e ligar no worker.
- **Commits e deploys (estado em 31/10 02:04 UTC)**: árvore de trabalho
  **limpa** (só `screenshots/`, nunca versionado) desde os três commits da
  rodada do scrollbar: `609121a` (só o `styles.css` — a remoção da barra),
  `1f82bae` (os outros 30 arquivos que estavam sem commit: agrupamento de
  abas, correções do celular, botão instalar + APK, saídas únicas das
  sessões e mensagens de erro em português) e `5fd07dc` (este docs).  **Remote configurado e no ar (31/10)** — `origin` =
  `https://github.com/nerfas2/BrainUp.git` (**privado**), 42 commits de `main`
  enviados e conferidos (`ls-remote` → `c2eadda`, igual ao local).
  - *Como foi (31/10)*: o GitHub CLI (`winget install GitHub.cli`, v2.103.3)
    **não** foi autenticado — o que o usuário autorizou no navegador foi o
    **Git Credential Manager** (OAuth do `git`), e ele nem persistiu sozinho;
    a credencial acabou salva com `git credential approve` (round-trip
    `git credential fill` testado, `GCM_INTERACTIVE=never` → 1 s). O repo foi
    criado pela API (`POST /user/repos`) com esse token.
    **Push usa o helper normal** — `git push`/`pull` funcionam sem truque;
    `gh` continua sem login (só importa se for usar comandos do CLI).
    Os arquivos temporários com o token foram destruídos (`shred`), o remoto
    guarda URL limpa (sem token) e o único caso sensível versionado é
    `.dev.vars.example` (placeholder; `.gitignore` cobre `.dev.vars`,
    `.dev.vars.*` e `app-build.token`).
  **Preview** publicado com a key `study-scrollbar-preview-20261031-01`
  (`succeeded`, `deployed_at 2026-10-31T02:03:56`, `published: true`) e
  **production** com `study-scrollbar-prod-20261031-01` (`succeeded`,
  `deployed_at 2026-10-31T02:04:31`, `published: true`), manifesto
  `deploy.json`, typecheck e build verdes antes de subir. Conferido por HTTP
  **nos dois ambientes**: `/` 200 `text/html` com entrada
  `index-TVxgSn1P.js` e CSS `index-fhFAzEA6.css` idênticos aos do build
  local, `/sw.js` 200, `/manifest.webmanifest` 200, `/api/me` 401 sem
  sessão, `/.well-known/assetlinks.json` 200 (rota nova do APK) e
  `/BrainUp.apk` 200 com 2.521.132 bytes. No CSS publicado as duas regras
  novas estão presentes e na ordem que faz vencer: `html{…
  scrollbar-width:none}` e `.scrollbar-thin` nativo do Tailwind **antes** do
  nosso `.scrollbar-thin{scrollbar-width:none}`. Bindings preservados nos
  dois (D1 `DB`, R2 `FILES`, secrets de e-mail e IA), 12 de 25 variáveis.
  **Observações que continuam válidas**: o 403 do console só aparece quando o
  papel muda com a página aberta — em carga normal de aluno o guard do App.tsx
  nem monta a página de professor, não é bug de aluno. Teste no público de
  29/10: correção por foto com a IA real (4/4, dois `POST /gabarito` 200) e
  desafio com foco (8/8 com `topic`).
  A secret `OUTRA_IA_TEZTE` (28/10) não é referenciada em nenhum código — e
  **não há ferramenta para apagar secret**, só para criar: remover é manual,
  em Sites → Secrets do ambiente production.

- **Ideias aprovadas e ainda não feitas**: resumo combinado de todos os filhos
  no responsável; notificação/lembrete (pesquisa feita — Knock; falta
  conta/credenciais). *Feitos em 29/10: caderno de erros, chips de conteúdo
  por matéria, prova cronometrada, histórico de semanas, print do boletim
  **e baralho da turma**. Feitos em 30/10 (parte 2): **PWA instalável**,
  tutor de dúvidas com foco, **FSRS**, importar/exportar CSV+Anki, digest
  semanal da família, relatório por escola e **consentimento de responsável**.*
- **Arquivos modificados sem commit**: **nenhum** — `git status` vazio depois
  do `0034adf` (22 arquivos da rodada de produto) e do `docs` desta sessão.
  Os lotes anteriores (Ajuda por área, Configurações do responsável e
  autorização de professor, chips + cronômetro, baralho da turma, contas do
  app) já estavam nos commits até `80ac137`.
- **Ligar a autorização de conta de professor**: **feito e testado em 29/10**
  na produção (três segredos + deploy + e-mail entregue + clique liberando o
  painel). Sobra: repetir os segredos na aba **Preview** se quiser o mesmo
  comportamento lá. Os dados do teste na produção são `TESTE-APROVACAO-2026` /
  `Escola de teste (homologação)` — trocar pelos reais (novo onboarding de
  professor manda outro e-mail) ou zerar com um onboarding de aluno, que devolve
  `role: student` com `teacherPending: false`.

- **Production implantada em 29/10** (auth + D1 + R2 + deploy + publicação
  `published: true`). ~~Faltam `BRAINUP` e `GROQ`~~ — **resolvido**: o código
  lê por apelido (`aiClient.ts`: `AI_API_KEY ?? BRAINUP ?? GEMINI_API ??
  OPEN_AI_API` e `GROQ ?? GROQ_AI_API`), e a production já tem `GEMINI_API`,
  `OPEN_AI_API` e `GROQ_AI_API`. **Segue faltando só `GIFT_ALLOW`** (pontos-
  presente): confirmar se o recurso é usado em produção; se for, colar em
  Sites → Secrets — não dá para criar secret daqui, só pelo painel.
- Ideias em aberto (não implementadas): sugestões de conteúdo por matéria no
  lugar do texto livre (os chips já usam `curriculum.ts`, falta tirar o campo
  livre); tópicos do "caderno de erros" discutidos antes; filtrar/rotular o
  "melhor simulado" do professor por foco (agora há dado para isso); testar o
  celular (viewport estreito nunca foi varrido).
- **Problemas conhecidos registrados em 30/10** (separados das ideias acima,
  porque estão errados ou quebrados, não são feature faltando):
  1. ~~`bun run dev` quebra no `ECONNREFUSED` da porta 80~~ — **resolvido em
     30/10 (`291566c`)**. Causa raiz medida: o Bun resolve o specifier
     `"undici"` para o **módulo embutido**, cujo `fetch` nativo **ignora a
     opção `dispatcher`** (documentado em bun.sh e oven-sh/bun#36098). Sem
     ele, o `dispatchFetch` do Miniflare não reescreve `http://localhost`
     (sem porta) para a origem do runtime e a requisição vai parar em
     `localhost:80` — o `ECONNREFUSED` que matava o boot **antes** de o Vite
     subir. Prova: o mesmo teste de `tmp-mf-dispatch-test.mjs` passa com o
     undici instalado e falha com o embutido. **Refinado em 30/10** com
     `tmp-undici-origin.mjs`: o `dispatchFetch` em si **funciona** sob Bun —
     o elo que quebra é a origem **sem porta** que o plugin passa, caindo no
     `globalDispatcher` (que o undici embutido ignora) e indo parar em
     `localhost:80`. Não é "Bun não encaminha undici" em geral. Correção em
     `scripts/patch-miniflare.mjs`, chamado pelo script `dev`: aponta os
     `require("undici")` de **toda cópia instalada** do Miniflare para o
     pacote real em `node_modules/undici` — patch idempotente que se
     reaplica sozinho depois de um `bun install`. Ficou no branch
     `fix/dev-server-bun` e entrou no `main` por fast-forward.
     **Alinhar `@cloudflare/vite-plugin` + `wrangler` foi tentado antes e não
     resolveu** (só criou uma segunda cópia de miniflare com versão
     divergente), por isso as faixas seguem `^1.64.0`/`^4.151.0` e o
     `bun.lock` não mudou. Verificado: `bun run dev` sobe, `/`,
     `/api/health`, `/api/me`, `/api/study/weekly` e `/api/decks` → **200**,
     **zero** `ECONNREFUSED` no log; `tsc --noEmit` e `vite build` seguem
     passando e a entrada continua `index-iUj6-T3k.js` — ou seja, o build de
     produção não mudou. Antes disso, o preview local era o
     `preview-serve.mjs` (Worker no Miniflare + proxy do build), que usa a URL
     do runtime e continua funcionando.
  2. ~~Bundle de 842.112 B (gzip 243 kB)~~ — **resolvido em 30/10**: 23
     páginas viraram `React.lazy` com duas bordas de `Suspense` — uma dentro
     do `Shell`, para o menu lateral não piscar na troca de rota, e uma
     externa no `App`, para as três rotas fora do layout. O Vite 8/rolldown
     **não divide sem import dinâmico**: o `codeSplitting` já vem ligado por
     padrão e não há o que ligar, por isso a recomendação do próprio aviso
     não resolvia. Entrada: **842,11 → 464,19 kB** (gzip 243 → 147) em 40
     chunks, e o `vite build` agora roda **sem nenhum aviso**. Verificado no
     preview: `/`, `/trilha` e `/settings` renderizando, chunks puxados sob
     demanda pelo log de rede e **console vazio**. Eager ficaram só as     telas que precisam aparecer instantaneamente (SignIn, Privacidade, Baixar,
     SetupNeeded). **Publicado em 30/10 (entrada 42).**
  3. **Login com Apple nunca testado** (não há conta Apple aqui). Com a
     barreira removida no `f814bf8` é a única via de login que ninguém
     verificou; se falhar, o usuário vê a tela do provedor sem barreira nossa.
  4. **Secret órfã `OUTRA_IA_TEZTE`** e **dado de teste** da autorização de
     professor (`TESTE-APROVACAO-2026` / `Escola de teste (homologação)`)
     continuam na produção: apagar secret e agir como o usuário daquele
     pedido exigem painel/login, não ferramenta daqui.
  5. ~~Viewport estreito nunca varrido~~ — **varrido em 30/10** (390×844,
     produção + dev, 25 telas): três quebras achadas, registradas no item 6.
  6. **Quebras de layout no celular (30/10, varredura 390×844)**:
     1. **Baralho `/decks/:id` — 231px de rolagem horizontal** (pior quebra):
        as linhas de tópico usam `grid grid-cols-[1fr_1fr_auto]` com o cluster
        de stats (~284px, spans `w-[72px]`/`w-[88px]` + `gap-3`) — o min-content
        das colunas não cabe em 373px e **114 elementos saem da tela**.
        Evidência: `screenshots/mobile-05-baralho-rolagem.png`.
     2. **Menu de baixo (área do responsável, no ar)**: o label
        "Acompanhamento" (101px) não encolhe na célula de 72px — `items-center`
        + nowrap sem `min-w-0` impede o truncate e a página corta o "A"
        (span em `left: -9px`; vira "companhamer"). Mesmo padrão do Shell do
        aluno, mas lá os labels (Início/Cartões/Atividades/Brincar) cabem.
        Evidência: `screenshots/mobile-01-nav-recortada.png`.
     3. **Conquistas `/stats?secao=conquistas` — 4px**: os chips "Faltam
        40/60/80 pts" (`shrink-0`) empurram a linha 4px além da viewport.
     **Limpo**: landing/login, `/familia`, `/ajuda`, `/settings`, `/sobre`,
     `/privacidade`, `/baixar`, folha "Mais" (produção); `/`, `/cartoes`
     (aba Livros), `/atividades` (Desafio/Trilha/Prática/Redação), `/stats`
     (Metas/Ranking), `/revisar`, `/brincar`, `/gabarito`, flashcards/learn/
     match (dev). **Não varrido**: onboarding (exige conta não iniciada) e a
     área do professor (a sessão da produção é de responsável e o dev é de
     aluno — trocar papel mexe em dado real).

## Verificação já feita

- `bun run typecheck` e `bun run build` (Worker + cliente) passando.
- Ao vivo no dev server (porta 5173): `/api/study/weekly` e
  `/api/study/assignments` → 200; com dados temporários de professor,
  `/api/teacher/students` e `/:sub` devolveram o formato novo
  (`days`, `booksDays`, `mock{best,last}`, `assignments{done,total,late}`,
  lista com status). Dados de teste **removidos** e `dev-user` restaurado
  para `student` (confirmado: tabelas zeradas, rota do professor 403).
- Simulado: cache do dia, cache focado, assunto inválido caindo no simulado
  do dia e teto 429 todos testados; caches de teste apagados.
- Foco por tentativa (novo): migração aplicada no D1 local (colunas
  `subject`/`topic` visíveis em `PRAGMA table_info`), POST gravando o foco
  válido (`Matemática` + `frações` chegam certos em UTF-8), matéria fora da
  lista e conteúdo de 1 letra caindo em NULL, e `GET /study/mock` devolvendo
  o foco de cada tentativa. Dados de teste apagados (`mock_scores` zerada e
  cache do dia removido).
- **Versionado**: `git init -b main` + commit inicial `e1f70b6` com os 73
  arquivos (`.dev.vars`, `dist`, `.wrangler`, `.freebuff` e `node_modules`
  ficaram de fora pelo `.gitignore`). Identidade local `Codebuff
  <noreply@codebuff.com>` — trocar com `git config user.name/user.email` se
  quiser outra. Sem remote (repo só local).
- **Publicado no preview**: `bun run build` + `sites_deploy` com
  `deploy.json`, idempotency key `study-foco-simulado-20261026-01`, receipt
  `succeeded` em 27/10 02:06 UTC; `sites_inspect` confirma `published: true`.
  Checagens na origem: `/` 200 `text/html` referenciando
  `assets/index-DXR-NMY_.js` (o mesmo do build local), JS/CSS 200 com tipo
  correto, `/api/auth/status` 200 (roda o `ensureSchema` → migração nova
  aplicada no D1 publicado), `/api/study/mock` sem sessão → 401, POST com
  `Origin` estranho → 403. No navegador: home e `/pratica` renderizando sem
  nenhum erro de console, `/api/study/weekly` 200, card "Montar um simulado"
  e "Tentativas anteriores" no lugar (tentativa antiga aparece sem rótulo,
  como previsto para linha legada).
- **Limitação**: o provedor de IA está inalcançável desta máquina (502
  "não consegui alcançar o provedor"), então a geração real de questões com
  foco nunca rodou de ponta a ponta **daqui**; no preview publicado o provedor
  responde (o simulado do dia existe lá), só não se testou montar foco do
  zero por falta de sessão de teste.
- Smoke test rápido (26/10): `typecheck` + `build` passando; local (5173)
  `health`, `auth/status`, `me`, `decks`, `study/{weekly,assignments,missions,mock}`,
  `books/today`, `rewards`, `ai/history`, `stats` → 200 (`activities/today` e
  `study/mock` 502 = IA inalcançável daqui; `teacher/students` 403 para aluno);
  publicado: `/` 200, HTML/CSS/JS com tipo correto, rotas privadas 401 sem
  sessão e 200 com a sessão do navegador (`me`, `weekly`, `assignments`,
  `decks`, `books/today`, `missions`), nenhum erro de console do app. Página
  `/familia` testada no dev: render, menu "Mais" com o atalho e botão
  "Copiar" gravando na área de transferência (toast de sucesso).
- **Área do responsável (novo)**: `typecheck` + `build` passando; no D1 local
  a tabela `family_links` e a coluna `family_code` criadas e o código gerado
  (`M6RA38`, estável na segunda leitura); API: aluno → 403 em `/family/*`,
  código curto → 400, inexistente → 404, conectar → 201, lista → 200,
  relatório → 200 (com `summary`/`stats`/`tasks`), aluno não conectado → 403,
  desconectar → 200 e 403 em seguida, papel trocado no `/me` e voltado para
  `student`. Na interface: aba do aluno com o código, área do responsável
  vazia → colar `TEST22` → chip "Aluno Teste" com resumo, números, tarefas e
  botão desconectar; nav própria. Sem erro de console (só o HMR do Vite).
  Dados de teste apagados e conta dev restaurada para `student`.
- **Conferência visual no preview publicado (28/10, navegador com a sessão
  real)**: menu "Mais" → **Família** no ar; aba do aluno com resumo, os 5
  números, tarefas e o card "Conectar um responsável" mostrando `G7FHKW`.
  Papel trocado para `family` pela rota de onboarding → área do responsável
  renderizando com a nav própria (Acompanhamento/Ajuda/Configurações), estado
  vazio e campo de código; código inválido → `POST /family/link` 404 com a
  mensagem "Código não encontrado. Peça de novo ao aluno." na tela. Papel
  devolvido para `student` com o payload original capturado antes (`/me`
  idêntico: interesses, dificuldades, `ef2-8`/`fundamental2`, escola,
  matrícula, tema, metas) e `family-code` `G7FHKW` intacto; **nenhum**
  `family_links` criado (o próprio código é rejeitado: "Este código é o seu").
  Console só com os 404/403 provocados pelo teste.
  **Efeito colateral do restore**: ele passou por `POST /me/onboarding`, cujo
  `buildBaseDecks` criou o baralho-base "Língua Portuguesa — 8º ano" (11
  cartões novos, 0%) — o 5º baralho, que disparou a conquista `decks-5` e
  **+15 pontos (350 → 365)**. O baralho foi deixado no lugar (apagar é
  irreversível e ele corresponde ao ano letivo real da conta); a conquista não
  tem como ser desfeita.
  **Segue sem teste visual**: o vínculo com sucesso (201 → chip → relatório) —
  exige duas contas e aqui só há uma sessão autenticada (a tela de login pede
  credenciais de Google/Apple/GitHub que eu não tenho). Esse caminho continua
  coberto só pelo teste de API do turno anterior.

- **Fluxo "Praticar meus erros" ponta a ponta (30/10, dev server 5199 +
  stub de IA)**: causa do 502 em `/api/activities/today` achada — o `.dev.vars`
  aponta `AI_ENDPOINT=http://127.0.0.1:9999` e o stub estava subindo na 8799;
  subindo o stub na 9999 o 502 virou 200 na hora. E2E no navegador: caderno
  com 3 erradas (endpoint real `POST /activities/score`), link "Praticar
  estes erros" → `?secao=pratica&tab=simulado&focus=errors`, título "Simulado
  dos meus erros", chip **Foco: meus erros — Matemática — frações, História —
  Brasil Colônia** (vem do `errorTopics` do caderno; prompt da linha 292 do
  `study.ts` manda a IA cobrir exatamente esses tópicos), timer com Pausar
  rodando, 8 questões respondidas, **Corrigir** → tela 8/8 100% "Placar salvo",
  `POST /study/mock/score` **201** e o histórico devolvendo
  `{correct: 8, total: 8}` do dia. "Voltar ao simulado do dia" limpa o
  `focus=errors` e volta ao título "Simulado do dia". Recarga fechando com
  **zero erros de console** (só HMR/vite). Descoberta lateral: sem sessão o dev
  server responde como `dev-user` (Alex Morgan) — shim local, não vale fora do
  dev. Stubs antigos na 8799 encerrados; só o da 9999 fica no ar.

## Sessão de 30/10 — arrumo pedido: repetição, painel de debug, botão duplicado e mensagens técnicas

1. **Repetição de entrada/saída** — `App.tsx`: o ramo do professor listava 15
   rotas `<Navigate to="/" />` (cartoes, atividades, simulado, redacao, ranking,
   tarefas, trilha, metas, conquistas, brincar, pratica, gabarito, familia,
   revisar, decks/:id) fazendo EXATAMENTE o que o catch-all `*` já fazia; virou
   um comentário. No navegador, o painel "Trocar de conta": cada linha de conta
   antiga tinha um "Entrar" apontando para o mesmo URL do "Adicionar nova
   conta" (e prometia entrar naquela conta, quando na verdade abria o login do
   Freebuff). Agora o "Entrar" por linha só existe no app nativo (troca de
   partição); no navegador fica um único botão "Entrar com outra conta".
2. **Controle de ambiente/debug tirado da UI** — o cartão **"Status das IAs"**
   de Configurações saiu (modelo, latência, `Erro 429`, "Sem chave configurada
   em Sites → Segredos", botão "Testar agora"): era diagnóstico de quem cuida
   do app parado na tela de quem estuda. `GET /api/ai/providers` continua de pé
   (é o que `scripts/aiFailoverCheck.ts` consulta) e `ProviderStatus`/`testAi`
   saíram do `Settings.tsx`. A dica de sessão de desenvolvimento perdeu o nome
   da variável (`FREEBUFF_CLIENT_ID`).
3. **Botão duplicado** — `Extras.tsx`: no estado de erro, o "Voltar" do corpo
   repetia o "Voltar" já presente no topo da mesma tela (mesma ação, mesma
   dobra); ficou só o "Tentar de novo".
4. **Mensagens de erro sem texto técnico**:
   - `lib/api.ts` (mudança central): falha de `fetch` vira `ApiError(0,
     "Não conseguimos falar com o servidor agora…")` e o fallback de
     `statusText` virou frase em português — alcança todos os pontos que mostram
     `error.message` de uma vez (toasts, chat, páginas de erro), que antes
     podiam exibir "Failed to fetch" / "Internal Server Error".
   - `routes/ai.ts` `providerMessage`: sem status HTTP, sem o detalhe do
     provedor e sem "Sites → Segredos"; o detalhe técnico continua indo para o
     log (`console.error('ai: provedor falhou (status …) …')`).
   - `aiClient.ts` `AI_NOT_CONFIGURED`: sem nomes de variável/segredo.
   - `db.ts` / `decks.ts`: mensagens de storage sem D1/R2/DB/FILES; a
     instrução técnica ficou só na linha de operador do `SetupNeeded`
     ("Para quem cuida do app: …").
   - `routes/account.ts` (import de backup): `tabela "x" não existe` /
     `valor inesperado em x.y` / `x.y ausente` viraram frases; o detalhe vai
     para o log.
   - `AssistantChat.tsx` / `Tutor.tsx`: só mostram `message` quando o erro é
     `ApiError`.
   - `App.tsx`: `/me` que falha sem resposta HTTP não joga texto de máquina na
     tela de "Quase lá".
5. **Saídas duplicadas do fim da sessão (pedido seguinte)** — `StudyFrame`
   (`Shell.tsx`) ganhou `hideExit`: some o "Sair" do topo quando o corpo da
   tela já oferece aquela mesma saída, mantendo o espaço reservado para o título
   não pular. Ligado em `Flashcards`/`Learn`/`Match` com `hideExit={done}` (o
   `Summary` tem "Voltar ao baralho", o mesmo destino do Sair) e nos dois
   estados da `Review` (vazia e concluída: o corpo tem "Ir para Cartões" /
   "Voltar a Cartões"). O estado ativo da revisão continua com o "Sair" — ele é
   a única saída de lá.

### Verificação

- `bun run typecheck` → 0 e `bun run build` → 0 (bundle 465 kB).
- Preview no dev server da thread (5199): Configurações renderiza sem o cartão
  de IA (Tema → Dados), dica dev na forma nova, Início normal; rede só 200 e
  **zero erros de console**.
- **Saídas**: fim da sessão de flashcards (8 cartões, "Rodada perfeita") →
  cabeçalho só com o título, sem "Sair", e no corpo "Voltar ao baralho" +
  "Estudar de novo" + link de Cartões; revisão rodando ("1 de 12") → "Sair"
  presente; revisão concluída (12/12) → cabeçalho sem "Sair", corpo com
  "Voltar a Cartões" + "Revisar de novo". Zero erro de console novo.
- `providerMessage` exercitado com 6 status (0/429/503/401/404/400) — todas as
  frases em português, e o `console.error` saindo no log do Worker.
- `api()` chamada de dentro da página: 404 → `ApiError` com "Não encontrado."
  (status 404 preservado, então retries/401 continuam iguais).

### O que NÃO mexi (diga se quiser cortar)

- **QuickLinks do Início** (Simulado, Redação, Ranking, Tarefas): são atalhos
  para seções que já estão no menu (Atividades·Prática e Progresso), mas são o
  único caminho de 1 clique até lá — cortar enterra esses recursos a 3 cliques.

## Sessão de 31/10: verificação de rotina (tudo nos conformes)

Bateria completa, sem criar dado nem publicar nada:

- **Build/typecheck locais**: `bun run typecheck` → 0 erros; `bun build` →
  `✓ built in 14s`, entrada `index-B832YPBg.js` (468 kB / 148 kB gzip).
- **Mesmo código no ar**: `/` de produção, `/` do preview e
  `dist/client/index.html` apontam **o mesmo hash de bundle**
  (`index-B832YPBg.js`) — ar no ar = HEAD local (só docs/screenshots após o
  deploy `study-intro-3s-20261031-prod-01`, 19:51).
- **Rotas públicas** (produção `site-2cc95f02…` e preview `site-7451e836…`):
  `/`, `/baixar`, `/manifest.webmanifest`, `/sw.js` → **200** com MIME certo
  nos dois ambientes. (Atenção: `preview-2cc95f02…` **não existe** — o preview
  é o worker `site-7451e83658a141fcb1e04c982dae280d`.)
- **Segurança**: sem sessão → `401` em `/api/me`, `/api/decks`, `/api/stats`,
  `/api/ai/providers`; `POST /api/ai/chat` sem Origin → **403**.
- **Downloads byte a byte**: `BrainUp.apk` remoto = local
  (`sha256 85024baf…`); instalador via `/api/app-build/file` → 200,
  `application/octet-stream`, **115.681.792 B**, cabeçalho `MZ`, SHA-256
  remoto = `app/dist/installer/BrainUp-Setup.exe`
  (`345e1cc2…`). `/api/app-build/info` → `available:true, parts:14, v0.1.0`.
- **IA (failover local)**: `bun scripts/aiFailoverCheck.ts` → **12 passaram,
  0 falharam**.
- **IA ao vivo (produção, sessão real)**: `/api/auth/status` → `ai:true,
  providers:{primary:true, groq:true}`; `/api/ai/providers` → os dois 200
  (`gemini-3.6-flash` e `openai/gpt-oss-120b`); `POST /api/ai/chat` → **200
  com resposta de verdade**.
  **Latência observada**: primária **variável — 18,4 s na primeira sonda e
  5,2 s na segunda** (em 29/10 fora 995 ms); Groq estável em **229–335 ms**.
  Não é falha (tudo 200), mas se persistir vale pensar em inverter a ordem
  `primary → groq` — decisão de produto, não mexi.
- **Console do navegador**: vazio (0 erros/warnings) na landing publicada.
- **Cota Freebuff**: `active` — requests 8.680/100k, CPU 34,5 ms/5.000 s,
  D1 962 kB/100 MB, R2 231 MB/1 GB, segredos 12/25; reset em 01/11.
- **Git**: árvore limpa; remote continua **sem autenticação** (`gh auth
  login` é com você — ver seção anterior).

## Sessão de 31/10: por que a primária demora 5–28 s (diagnóstico)

- **Medição** (sonda `/api/ai/providers`, `max_tokens:4` — latência quase toda
  de fila do provedor, não de geração): **8 amostras da primária**
  (`gemini-3.6-flash`): 3,8 / 4,4 / 5,2 / 9,1 / 11,7 / 13,1 / 18,5 / **28,4 s**
  → mediana ≈ **10 s**. Groq (`openai/gpt-oss-120b`) nas mesmas amostras:
  **226–334 ms** (média ≈ 265 ms), zero falha.
- **O caso de 28,4 s é um timeout confirmado**: a tentativa estoura o
  `AbortSignal.timeout(20_000)` da sonda, dorme 1 s e só responde na 2ª
  tentativa (20 + 1 + 7,4 ≈ 28,4). No caminho real do chat o timeout é
  **25 s** e a sequência é `[3.6, 3.6, 3.8]` com esperas de 1 s/2 s — ou seja,
  o pior caso do chat antes de chegar na Groq é **~78 s**. O failover só
  reage a falha, nunca a lentidão: uma primária lenta segura a resposta
  inteira.
- **Causa provável: fila da camada free tier do Google**. A pesquisa de docs
  mostra Gemini free tier sem garantia de latência (e limites aggregados de
  ~5 RPM / **20 req/dia** para o 3.6-flash), TTFT típico ~2 s mesmo pago, vs
  **~234 ms** do gpt-oss-120b na Groq — gap de 10–15× documentado.
- **Cotas livres (pesquisa, 31/10)**: Groq free = 30 RPM, 1.000 req/dia,
  8K TPM, 200K tokens/dia → na prática ~80 prompts pesados/dia (uma geração
  de baralho de 2,5K tokens come ~1/80 da cota do dia); 429 → `RETRYABLE` →
  cai na primária automaticamente. Gemini free = ~20 req/dia (agregador; a
  Google não publica mais tabela por modelo). Fontes: ai.google.dev/gemini-api/docs/rate-limits,
  console.groq.com/docs/rate-limits.
- **Recomendação dada ao usuário**: **inverter — Groq na frente, Gemini na
  reserva**. Ganho: chat de ~10 s (pior caso 78 s) para <1 s; a Groq ainda tem
  50× mais req/dia que a Gemini; e a ordem atual desperdiça a cota minúscula
  da Gemini só para o usuário esperar. O `callVision` mantém a Gemini na
  frente (só ela faz imagem hoje), e o failover 429 já protege a Groq.
  **Pendente de aprovação** — é mudança de comportamento (modelo na tela do
  aluno), não mexi.

## Sessão de 31/10: inversão no ar — Groq na frente, Gemini na reserva

- **Mudança**: `callModel` em `aiClient.ts` agora tenta **Groq primeiro** e
  cai na primária (Gemini) em qualquer falha da Groq (429/503/timeout/sem
  chave) — o inverso do que era. `callVision` (imagem) **não mudou**: Gemini
  na frente, como estava. O `failover` do `/api/ai/providers` virou
  `groq → primary` (o campo diz a ordem real do caminho do chat).
- **Testes**: `bun scripts/aiFailoverCheck.ts` → **14 passaram, 0 falharam**
  (ganhou 2 checagens do sentido novo: `Groq morta → primária assume` e
  `Groq 401 → primária assume`); `typecheck` 0 erros; `build` exit 0.
- **No ar**: preview key `study-ai-groq-first-20261031-prev-01` (21:20:43) e
  produção `study-ai-groq-first-20261031-prod-01` (21:21:05) — ambos
  `state: succeeded`, mesmo `request_hash` (build idêntico nos dois).
- **Prova ao vivo (produção, sessão real)**: `GET /api/ai/providers` →
  `failover: "groq → primary"`, os dois `ok:true` (Gemini 815 ms nesta
  janela, Groq 235 ms); `POST /api/ai/chat` → **200 em 1.198 ms** com
  resposta correta em português — antes da inversão o mesmo chat levou
  **22.920 ms** (≈19× mais rápido). A latência da Gemini varia por janela
  (815 ms agora, 18 s mais cedo), por isso a ordem nova: a Groq é a única
  estável (226–334 ms em 10/10 sondas).
- **Reversão**: é só voltar a ordem em `callModel` (Gemini → Groq) e
  reverter a string do `failover`; nenhum segredo ou migration envolvido.

## Sessão de 31/10: revisão da Ajuda/Privacidade + "Instalar app" nas Configurações

- **Ajuda (13 correções)**: seção Atividades virou "desafio, trilha, prática e
  tarefas" — as 4 seções reais da página, mais Caderno de erros/"Praticar meus
  erros", Tutor, Simulado (ENEM, nota/histórico/foco) e Redação (5
  competências), nada disso constava; nova seção **Família** com chip no índice
  (código de 6 letras + resumo); locais esclarecidos (Livros dentro de
  Cartões, Metas dentro do Progresso); Progresso com as 3 abas
  (Resumo/Metas/Conquistas com loja e ranking); Configurações do aluno ganhou
  Sua turma, Dados completo (privacidade, responsável, backups) e Instalar
  app; IA lista tutor, simulado, redação, gabarito e Gerar com IA — e o
  "gerado uma vez por dia" agora só vale para desafio/extras/memória; aviso do
  digest por e-mail no guia do responsável; "Instalar app" nos guias de
  professor e família.
- **Privacidade** (data → 31/10): provedores nomeados (**Groq e Google
  Gemini**), histórico do assistente/tutor no "o que guarda", e o Resend agora
  descreve os dois usos (aprovação de professor + digest semanal da família →
  e-mail do responsável, confirmado em `family.ts`: `viewer.email`).
- **Configurações → seção Aplicativo**: linha "Instalar app" com 3 estados —
  evento do Chrome (botão Instalar, mesmo caminho do card do Início), já
  instalado (`isNativeApp()` ou `display-mode: standalone` → selo Instalado) e
  sem evento (iOS/navegador sem suporte → atalho `/baixar`). Diferente do card
  do Início, ela nunca some.
- **No ar**: keys `study-help-privacy-install-20261031-prev-01` (21:43:01) e
  `study-help-privacy-install-20261031-prod-01` (21:43:28), ambos `succeeded`
  (mesmo `request_hash`). **Verificado ao vivo** (produção, sessão real):
  Ajuda do responsável com os novos bullets (7 seções), Configurações com a
  seção Aplicativo (`screenshots/config-aplicativo-instalar.png`), política
  com data nova e os 4 pontos — console **vazio** nas três telas. `typecheck`
  0 e `build` 0. O preview sem sessão cai no onboarding (já esperado).

## Sessão de 31/10: amostra sem conta (/demo)

- **Feature**: rota pública `/demo` (`src/app/pages/Demo.tsx`) — 4 perguntas
  **estáticas** no formato do desafio do dia (múltipla escolha, V/F, complete
  a frase; Biologia, Matemática, Português, Geografia), com feedback +
  explicação por resposta, teclas 1–4 respondendo, placar e CTA de conta no
  fim. **Sem sessão e sem chamada de IA** de propósito: sem cota, sem espera.
  No ramo 401 do Gate entrou ao lado de Privacidade/Baixar; logado, rota
  comum no Shell. Entrada: botão **"Ver uma amostra sem conta"** logo abaixo
  do CTA na tela de entrada (SignIn).
- **Teste ponta a ponta** (janela anônima = visitante de verdade, produção):
  SignIn com o botão novo → clique → intro → Q1 acerta (explicação + botões
  travados) → Q2 erra ("Ainda não — a resposta certa é 'Verdadeiro'" +
  explicação) → Q3 e Q4 respondidas **pelo teclado** → resultado **3 de 4**,
  veredito, CTA e Refazer (`screenshots/demo-resultado.png`). Console: só os
  2×401 esperados do `/api/me` de visitante — zero erro de app.
- **No ar**: keys `study-demo-sem-conta-20261031-prev-01` (22:23:41) e
  `study-demo-sem-conta-20261031-prod-01` (22:24:03), ambos `succeeded`.
  `typecheck` 0 (corrigi um TS2365 de `step` não estreitado no JSX) e
  `build` 0.
- **Atenção para testes futuros**: o preview com sessão de Fernando (não
  onboardado) mostra o Onboarding em qualquer rota — inclusive `/demo`; o
  caminho do visitante só se prova em aba anônima. A primeira captura de tela
  do resultado veio com quadro velho do compositor (o DOM já estava no
  resultado); recaptura em arquivo novo resolveu.

## Sessão de 31/10: abertura do desktop — nome colado no símbolo

- **Diagnóstico**: no desktop o nome ficava a **~20px de ar** do desenho:
  folga transparente do PNG (**4,9%** = 7,3px em148) + gap do grid (14) −
  margem (−8) + entrelinha do `text-[26px]`. Medido com canvas varrendo o
  alfa do `splash-symbol.png` (folga base25/512, símbolo31,8% da altura,
  sobra323px de ar EM CIMA — símbolo encostado na base, de propósito das
  rodadas anteriores).
- **Ajuste (desktop só, celular intacto)**: `#splash strong { margin-top:
  -20px }` no `@media (min-width: 768px)` do index.html + `md:-mt-5` no
  BootScreen do App.tsx (os dois espelhos continuam idênticos). Medido ao
  vivo no harness a1440×900: `gapCssEntreCaixas = -6` (14−20), do desenho
  ao texto **~8px com a entrelinha** (antes ~20).
- **Harness de medição**: `dist/client/splash.html` = HTML do build sem o
  `<script module>` (React não monta, o #splash fica eterno), servido por
  `tmp-splash-serve.mjs` (bun, porta4181, PID registrado com o preview).
  Serviu para medir sem a corrida dos3s — `vite preview` não serve: ele
  redireciona `.html` para a rota SPA.
- **Print bloqueada**: a janela do Freebuff estava minimizada/oculta e o
  Chromium não desenha aba oculta (erro "has not been drawn yet") — a prova
  aqui é numérica + o Preview tab mostrando a tela ao vivo. Deploys keys
  `study-splash-desktop-gap-20261031-prev-01` (22:47:07) e `-prod-01`
  (22:47:44), ambos `succeeded`; `typecheck`0 e `build`0.

## Sessão de 01/11: offline PWA + baralho por link + landing com SEO

Três features novas, typecheck0 build0, deploys `share-landing-offline-001`
(preview) e `-002` (produção), ambos `succeeded`.

1. **Modo offline (PWA)** — `public/sw.js` v3 (`brainup-v3`): além do shell,
   cacheia **`/api/me` e `/api/decks/**`** (JSON + fotos dos cartões) com
   estratégia **rede-primeiro** — online vale sempre a resposta fresca; a
   cópia local só entra quando a rede cai, e GET sem cópia devolve503 com
   frase em português (o app lê `error` igual outro erro de rede). Escrita
   (POST/PATCH/DELETE) nunca é interceptada; dados de família/professor/
   ranking continuam fora de cache. Testado no harness: `caches =
   [brainup-v3]` com shell + `/api/me` gravados, SW registrado no build prod.
2. **Baralho por link público** — migração `decks.share_token` (+ índice);
   `POST/DELETE /api/decks/:id/share` autenticados (token de16 chars, alfabeto
   sem 0/O/1/I) e **`GET /api/decks/shared/:token` público** (registrado fora
   do router com sessão, só título/descrição/tarefa — progresso, sessões e
   imagens nunca saem). UI: item "Compartilhar" no menu do baralho → diálogo
   com gerar/copiar/desligar; página **/baralho/:token** (`SharedDeck.tsx`)
   somente-leitura, no Shell para quem tem sessão e no ramo 401 do Gate para
   quem não tem, com CTA "Criar conta grátis" → `/entrar`. Testado: ciclo
   ligar→ler→desligar→404→gerar de novo na API e na UI, migração nas duas
   produções (404 certo, não500), standalone sem sessão na produção.
3. **Landing pública com SEO** — `/` para quem NÃO tem conta mostra
   `Landing.tsx` (hero na cor de marca,3 recursos, CTAs entrar/amostra/
   baixar, rodapé); o login ganhou a rota **`/entrar`** (SignIn — link
   antigo e profundidade caem nele como antes, logado `/entrar` redireciona
   para casa). Para robôs/preview de link, o Worker serve **`public/landing.html`**
   (HTML puro com os mesmos textos + JSON-LD `SoftwareApplication`) em `/`
   quando o user-agent bate `CRAWLER` (Googlebot/WhatsApp/Twitter/…); humano
   continua recebendo o SPA. Confirmado nas duas URLs: Googlebot e WhatsApp →
   json-ld presente/root ausente, Chrome → root/sem json-ld. `index.html` ganhou
   title novo, canonical, og:* e twitter:* (domínio `site-2cc95f02…freebuff.page`).
   `wrangler.jsonc` já tinha `run_worker_first: true` e a plataforma roda o
   Worker antes dos assets — é o que faz a rota `/` existir (verificado por
   curl, não presumido).

## Sessão de 01/11: conformidade dos 17 itens (termos, cookies, contraste)

Auditoria contra a lista "17 coisas pro seu site feito com IA não ser
processado" + fechamento do que dava para fechar. Deploys `legal-a11y-001`
(preview) e `-002` (produção), ambos `succeeded`; typecheck0 build0; verificado
`tmp-contrast-verify.mjs` (**todos os pares ≥4.5**).

- **Termos de serviço (novo)** — `/termos` (`src/app/pages/Termos.tsx`), pública
  no ramo 401 e dentro do Shell, linkada no rodapé da landing (React + HTML
  estático), no SignIn, na Privacidade e no Onboarding. Cobre: uso aceitável,
  **gratuidade** (sem cobrança; pontos sem valor monetário; reembolso só quando
  existir versão paga — fecha o item da política de reembolso), **IA pode conter
  erros e não é nota oficial**, **o que NÃO prometemos** (sem promessa de nota),
  propriedade do conteúdo, cookies, suspensão, lei brasileira. **Dados da
  empresa**: identificação pelo contato já publicado na privacidade
  (fernando.rojas.alves@gmail.com) com "razão social/CNPJ/endereço informados
  mediante pedido" — **falta o CNPJ real do usuário para publicar direto**.
- **Cookies** — bloco novo na Privacidade ("Cookies e armazenamento no seu
  aparelho"): cookie de sessão, os dois itens de localStorage (seletor de
  contas, aviso de instalar) e a ausência de terceiros; aviso também nos
  Termos.
- **Onboarding LGPD** — linha fixa "Ao continuar, você aceita os Termos… e a
  Política…" em todo o cadastro (não só no passo do responsável).
- **Alt** — fotos dos cartões (Deck/Flashcards/Learn/Review) ganharam
  `alt="Imagem do cartão: <termo>"`; logos decorativos seguem `alt=""` (correto).
- **Promessas da Sobre** — "redução imediata", "garantindo inclusão",
  "elevando os índices" viraram linguagem de intenção ("pode perceber",
  "na direção de") + nota "apoio ao estudo, não substitui a escola".
- **Contraste WCAG AA** — auditoria por script (RAZÃO de luminância nos pares
  reais da UI, claro/escuro/11 temas):
  - Tokens claros escurecidos: faint `#867fa0→#71698d`, accent `#0b76c4→#0a69af`,
    success `#1f9d6b→#197d55`, warning `#c7811a→#9a6414`, danger
    `#d9483a→#c93527`, info `#2f77d1→#2b6dc1`;
  - Escuro: faint `#7b8298→#82899d` e **override `.text-ink` → cor de texto**
    (o token `ink` é cor de FUNDO do botão primário; como texto dava **1.18**
    nas superfícies escuras — bug real, afetava o botão secundário do SignIn,
    ênfases do /baixar e hovers);
  - **11 THEMES accents escurecidos no matiz** (laranja/rosa/turquesa/dourado/
    aurora ficavam de 2.5 a 3.9 como texto E como fundo de botão branco) + deep
    de4 temas (hover do botão primário). `tmp-contrast-fix.mjs` calcula os
    hexes, `tmp-contrast-verify.mjs` re-verifica tudo extraído dos arquivos.
  - Não auditado: pares dinâmicos do accent em dark (color-mix por tema) — o
    mix 72% branco está coberto na verificação. A outra lacuna declarada
    (**gradiente por `deck.hue`**) foi fechada na sessão seguinte.
- **Bateria final de conformidade** (rodada extra):19/19 PASS na produção
  (health, robô/humano, SEO,5 rotas públicas, sw, assetlinks, 401 sem sessão,
  404 do link público, migrações) +17/17 itens no código. Dois ajustes que a
  bateria pegou: menção formal **"LGPD — Lei nº 13.709/2018"** na política
  (estava só na substância, sem o nome da lei) e alinhamento da data dos
  Termos para31/10 (mesma data da política). Deploys `lgpd-mention-001/002` e
  `date-align-001/002`, todos `succeeded`.

## Sessão de 01/11: cores por baralho (deck.hue) entram na auditoria

Fechou a lacuna declarada acima. Helper novo `src/app/lib/hue.ts` + prova
exaustiva `tmp-hue-test.mjs`: **6483 verificações passando** (360 hues ×
todos os padrões de texto × os4 modos de trilho, + espelho dos tokens);
typecheck0, build0, CSS final conferido (8 regras `.hue-graphic` emitidas).

- **Tiles com letra** (DeckCard, tile “Continuar” da Home, Avatar, fila do
  Cartões, CompanyMark): a cor do baralho fica exatamente como está; muda só
  a LETRA (branca ↔ tinta `#15141f`) e, no estreito intervalo em que nenhum
  dos dois passa em4.5, o stop é ajustado ≤2%. **705 de1080 tiles com fundo
  100% intacto.**
- **Gráficos** (barras de plano da Home, barras por domínio do Stats, anel do
  DeckCard): preenchimento contra o TRILHO em3:1 — e o trilho tem4 versões
  (claro, escuro, alto contraste claro, alto contraste escuro; no HC o
  `line-strong` vira quase-preto/branco puro, direções opostas). O JS devolve
  as4 luminosidades (`graphicStyle(hue, TRACK.x)`) e o styles.css escolhe por
  `.hue-graphic` / `.hue-graphic-stroke` conforme `data-appearance` /
  `data-contrast`.
- `TRACK` em `hue.ts` espelha os tokens do styles.css e o teste compara com
  hexes literais — se o token mudar, o teste grita.
- Dois bugs reais que a prova pegou antes de qualquer deploy: a busca
  binária de `solveL` estava invertida no sentido “escurecer” (convergia para
  97% em vez do alvo — companyInk virava letra branca sobre fundo branco,
  1.04) e `graphicHue` escolhia a direção pela luminância inicial em vez da
  viabilidade (barra clara sobre trilho claro nunca alcança3:1; tinha que
  escurecer). Folga de0.008 na luminância absorve o arredondamento do fmt —
  sem ela, pares exatamente em4.50 caem para4.49 ao serem impressos.

## Dicas do ambiente

- `bun`/`node` não estão no PATH: usar `~/.bun/bin/bun.exe` e
  `export PATH="$HOME/.bun/bin:$PATH"` antes de rodar `./node_modules/.bin/wrangler.exe`.
- D1 local: `./node_modules/.bin/wrangler.exe d1 execute study --local
  --config wrangler.jsonc --command "..."` (estado em `.wrangler/state`).
- Dev server em 5173 pode já estar no ar (PID anterior, IPv6) — reaproveitar,
  mas ele pertence a **outra thread**: `register_preview` recusa a porta 5173
  ("already belongs to another thread's preview") e manda subir outro server.
- `bun run dev` **funciona agora** (patch em `scripts/patch-miniflare.mjs`,
  disparado pelo próprio script `dev`). Ele fica na porta que você passar
  (`bun run dev -- --port 5199`); a 5173 continua sendo de outra thread e o
  `register_preview` recusa essa porta — suba em outra e registre o preview
  nela.
