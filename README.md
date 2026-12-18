# BrainUp

Plataforma de estudos com baralhos de flashcards, repetição espaçada e acompanhamento de progresso.

## O que o sistema faz

- **Três modos de estudo:** flashcards tradicionais, modo *Aprender* (múltipla escolha) e jogo de combinação por tempo.
- **Revisão inteligente:** controle de domínio por carta com agendamento leve de repetição espaçada.
- **Acompanhamento:** sequência diária (*streak*), heatmap de atividade e histórico de acertos.
- **Cartões com imagem:** upload e exibição de imagens nos cards usando armazenamento R2.
- **Visual e acessibilidade:** temas claro, escuro e alto contraste, opção de fonte OpenDyslexic e layout adaptado para desktop e celular.

## Telas

| Desktop | Tema Escuro |
| :---: | :---: |
| ![Tela inicial desktop](screenshots/abertura-nova-desktop.png) | ![Tema escuro](screenshots/hue-escuro.png) |

| Tema Claro | Mobile |
| :---: | :---: |
| ![Tema claro](screenshots/hue-claro.png) | ![Tela inicial mobile](screenshots/abertura-nova-celular.png) |

## Tecnologias

- **Frontend:** React 19, TypeScript, React Router, TanStack Query, Tailwind CSS 4, Vite
- **Backend / Infra:** Hono, Cloudflare Workers, D1 (SQLite na borda) e R2 (imagens)
- **Runtime:** Bun

## Como rodar localmente

```sh
bun install
bun run dev        # sobe em http://localhost:5173 com D1 e R2 locais
bun run build      # gera dist/client e dist/study/index.js
```

> Em ambiente local sem `FREEBUFF_CLIENT_ID`, a aplicação entra automaticamente com um usuário de desenvolvimento e cria três baralhos de exemplo (que podem ser restaurados ou limpos nas configurações).

## Estrutura básica

- `src/app/` — interface React (`Flashcards.tsx`, `Learn.tsx`, `Match.tsx`, resumo de sessão e componentes base).
- `src/worker/` — API em Hono (`db.ts`, `auth.ts`, `seed.ts` e rotas de baralhos, cartas, imagens e conta).
- `src/styles.css` — tokens visuais e temas.
