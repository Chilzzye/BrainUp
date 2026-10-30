// Faz o Miniflare usar o undici INSTALADO em vez do built-in do Bun.
//
// Por quê: o Bun resolve o specifier "undici" para o módulo embutido, cujo
// `fetch` é nativo e IGNORA a opção `dispatcher` (documentado em
// bun.sh/docs/runtime/module-resolution; issue oven-sh/bun#36098). O Miniflare
// depende justamente desse dispatcher para reescrever `http://localhost` — sem
// porta — para a origem real do runtime. Sem ele a requisição vai para a
// porta 80 e o `bun run dev` morre com ECONNREFUSED antes de subir.
//
// Idempotente: roda a cada `bun run dev` (ver package.json) e sai na hora se o
// patch já estiver aplicado, inclusive depois de um `bun install` novo.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Acha toda cópia instalada do Miniflare (o wrangler pode trazer uma aninhada). */
function acharMiniflares(raiz, profundidade = 0) {
  const achados = []
  if (profundidade > 4 || !existsSync(raiz)) return achados
  for (const nome of readdirSync(raiz)) {
    if (nome === '.bin' || nome.startsWith('.')) continue
    const caminho = join(raiz, nome)
    if (nome === 'miniflare') {
      const dist = join(caminho, 'dist', 'src', 'index.js')
      if (existsSync(dist)) achados.push(dist)
      continue
    }
    let ehDiretorio = false
    try {
      ehDiretorio = statSync(caminho).isDirectory()
    } catch {
      continue
    }
    if (ehDiretorio) achados.push(...acharMiniflares(caminho, profundidade + 1))
  }
  return achados
}

const destinos = acharMiniflares('node_modules')

if (destinos.length === 0) {
  console.log('[patch-miniflare] miniflare não instalado; nada a fazer')
  process.exit(0)
}

const helper = `"use strict";
/* brainup: o Bun embute o undici e esse built-in ignora a opção \`dispatcher\`,
   que o Miniflare usa para reescrever a origem do dispatchFetch. Aponta as
   chamadas para o pacote instalado em node_modules. */
const __brainupUndici = (() => {
  try {
    return require.resolve("undici/package.json").replace(/package\\.json$/, "index.js")
  } catch {
    return "undici"
  }
})()
`

let alterados = 0
for (const destino of destinos) {
  const fonte = readFileSync(destino, 'utf8')
  if (fonte.includes('__brainupUndici')) continue // já aplicado nesta cópia

  const chamadas = fonte.match(/require\("undici"\)/g)?.length ?? 0
  if (chamadas === 0) {
    console.log(`[patch-miniflare] sem chamadas em ${destino}; versão inesperada`)
    continue
  }

  const saida = fonte
    .replace(/"use strict";/, helper)
    .replace(/require\("undici"\)/g, 'require(__brainupUndici)')

  writeFileSync(destino, saida)
  alterados += 1
}

if (alterados > 0) {
  console.log(`[patch-miniflare] undici real ligado ao Miniflare em ${alterados} cópia(s)`)
}
