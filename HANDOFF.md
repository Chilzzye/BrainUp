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

## Pendente (importante)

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
