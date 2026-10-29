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

## Pendente (importante)

- **Commits e deploys**: `063419f` (32 arquivos, +2779) + `aad9820` (registro)
  no ar desde 28/10 23:41 UTC; reempacotamento idêntico em 29/10 00:09 UTC
  (key `study-redeploy-20261028-04`, receipt `succeeded`, `published: true`,
  bundle `index-UvYuRlF6.js`, bindings D1/R2/BRAINUP/GROQ preservados).
  No ar: `/trilha` e `/gabarito` 200, `auth/status` com `ai:true`,
  `/api/me` 401, POST sem origem 403, zero erro de console nas rotas.
  **Testado no público (29/10)**: conta virada para aluna, correção por foto
  com a IA real (4/4, dois `POST /gabarito` 200) e geração de desafio com
  foco (8/8 com `topic`); depois restaurada para professora com todos os
  campos conferidos contra a captura pré-troca (mesmos 5 baralhos, 365 pontos).
  **403 do console**: só aparece quando o papel muda com a página aberta (troca
  na mesma sessão). Em carga normal de aluno o guard do App.tsx nem monta a
  página de professor, então não há chamada de professor — não é bug de aluno.
  A secret `OUTRA_IA_TEZTE` (28/10) não é referenciada em nenhum código.

- **Ideias aprovadas e ainda não feitas** (lotes C/D): baralho da turma
  (professor publica para os alunos); resumo combinado de todos os filhos no
  responsável; prova cronometrada no simulado; chips de conteúdo por matéria +
  histórico de semanas; print do boletim + PWA; notificação/lembrete (pesquisar
  serviço antes de integrar). *Feitos em 29/10: **caderno de erros** (abaixo)
  e já existia o desafio do dia com matéria escolhida.*
- **Último commit `aad9820`**: o caderno de erros (29/10) **foi publicado no
  preview** (deploy de 29/10) mas seguiu **sem commit**; as correções de 30/10
  (régua de dias, resumo da família, baralho 404, placar do dia) também estão
  no working tree, **não commitadas**.

- **Production nunca implantada**: o site `484019bc-34b4-4cb7-a33d-2e6394062498`
  tem só o preview publicado; o ambiente `production` nunca teve deploy e
  também está sem auth/D1/R2 provisionados (precisa `sites_enable_auth` +
  `sites_add_storage` antes de qualquer publicação lá).
- Ideias em aberto (não implementadas): sugestões de conteúdo por matéria no
  lugar do texto livre; tópicos do "caderno de erros" discutidos antes;
  filtrar/rotular o "melhor simulado" do professor por foco (agora há dado
  para isso).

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

## Dicas do ambiente

- `bun`/`node` não estão no PATH: usar `~/.bun/bin/bun.exe` e
  `export PATH="$HOME/.bun/bin:$PATH"` antes de rodar `./node_modules/.bin/wrangler.exe`.
- D1 local: `./node_modules/.bin/wrangler.exe d1 execute study --local
  --config wrangler.jsonc --command "..."` (estado em `.wrangler/state`).
- Dev server em 5173 pode já estar no ar (PID anterior, IPv6) — reaproveitar,
  mas ele pertence a **outra thread**: `register_preview` recusa a porta 5173
  ("already belongs to another thread's preview") e manda subir outro server.
- `bun run dev` quebra neste ambiente com ECONNREFUSED em
  `http://localhost/__vite_plugin_cloudflare_get_export_types__` (porta 80),
  problema pré-existente, não das mudanças — ou seja, hoje não dá para subir
  um segundo dev server próprio; testes locais foram feitos contra o 5173 já
  no ar (API) e a conferência visual contra o preview publicado.
