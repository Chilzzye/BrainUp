// Gera o ícone do BrainUp a partir do lockup `public/logo.png`.
//
// O logo antigo (634x638, com "BRAINUP" e a tarja de slogan) virava ícone de
// PWA e splash do APK inteiro — texto minúsculo demais para ícone e uma tela
// branca com um PNG grande no meio. Aqui a gente tira só o símbolo (as três
// figuras) medindo a diferença contra o fundo do próprio logo, e cola num
// quadrado da cor de marca com margem de sobra (zona segura do Android: o
// mascaramento corta até 40% do raio).
//
//   bun scripts/make-icon.mjs
//
// Depende de `sharp`, que já vem no node_modules (dependência transitiva do
// wrangler/vite-plugin). Se faltar: `bun add -d sharp`.
import { mkdir, writeFile } from 'node:fs/promises'

import sharp from 'sharp'

const SRC = 'public/logo.png'
// Amostra do topo do gradiente do logo (1,81,176) — a cor de marca usada em
// ícone, splash e barra de status, para as três telas serem a mesma.
const BRAND = '#0151b0'
const BRAND_RGB = [1, 81, 176]

const { data, info } = await sharp(SRC).raw().toBuffer({ resolveWithObject: true })
const W = info.width
const H = info.height
const C = info.channels
const px = (x, y) => {
  const i = (y * W + x) * C
  return [data[i], data[i + 1], data[i + 2]]
}

// Fundo por linha: o gradiente é vertical, então a coluna da esquerda (fora do
// desenho) serve de referência para cada linha.
const rowBg = []
for (let y = 0; y < H; y++) {
  let r = 0
  let g = 0
  let b = 0
  for (let x = 0; x < 3; x++) {
    const [pr, pg, pb] = px(x, y)
    r += pr
    g += pg
    b += pb
  }
  rowBg.push([r / 3, g / 3, b / 3])
}

// Alfa = quanto o pixel difere do fundo da linha. Símbolo (branco/ciano
// brilhante) se destaca; o próprio fundo some.
const alpha = new Uint8Array(W * H)
const diffAt = new Uint8Array(W * H)
for (let y = 0; y < H; y++) {
  const [br, bg, bb] = rowBg[y]
  for (let x = 0; x < W; x++) {
    const [r, g, b] = px(x, y)
    const d = Math.max(Math.abs(r - br), Math.abs(g - bg), Math.abs(b - bb))
    diffAt[y * W + x] = Math.min(255, d)
    const a = Math.min(1, Math.max(0, (d - 16) / 44))
    alpha[y * W + x] = Math.round(a * 255)
  }
}

// O símbolo termina onde o texto começa. O brilho branco do desenho e as
// letras são ambos brancos, mas entre os dois existe um vão longo sem nenhum
// pixel branco (no logo medido: linhas 321..369) — cortamos na última linha
// desse vão, antes de "BRAINUP" começar em 375.
const whiteCount = (y) => {
  let n = 0
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * C
    if (data[i] >= 235 && data[i + 1] >= 235 && data[i + 2] >= 235) n++
  }
  return n
}
const onRow = (y, min) => {
  let n = 0
  for (let x = 0; x < W; x++) if (alpha[y * W + x] >= min) n++
  return n
}
const MIN_ALPHA = 90
const MIN_COUNT = Math.round(W * 0.004)
let y0 = -1
for (let y = 0; y < H; y++) {
  if (onRow(y, MIN_ALPHA) >= MIN_COUNT) {
    y0 = y
    break
  }
}
if (y0 < 0) throw new Error('não achei o desenho no logo')

// Maior vão sem branco na metade de baixo do logo = fronteira corpo/letra.
let gapStart = -1
let gapLen = 0
let bestStart = -1
let bestLen = 0
for (let y = Math.max(260, y0); y <= Math.min(H - 1, 520); y++) {
  if (whiteCount(y) === 0) {
    if (gapLen === 0) gapStart = y
    gapLen++
    if (gapLen > bestLen) {
      bestLen = gapLen
      bestStart = gapStart
    }
  } else {
    gapLen = 0
  }
}
const yCut = bestLen >= 12 ? bestStart + bestLen - 4 : Math.floor(H * 0.62)
console.log(`símbolo: linhas ${y0}..${yCut} (vão de ${bestLen} linhas sem branco em ${bestStart})`)

let x0 = W
let x1 = 0
for (let y = y0; y <= yCut; y++) {
  for (let x = 0; x < W; x++) {
    if (alpha[y * W + x] >= MIN_ALPHA) {
      if (x < x0) x0 = x
      if (x > x1) x1 = x
    }
  }
}
// Folga horizontal: o brilho/sombra do desenho fica de fora do bbox por limiar.
// Embaixo não damos folga nenhuma — é justamente onde o texto começa.
const pad = 10
x0 = Math.max(0, x0 - pad)
y0 = Math.max(0, y0 - pad)
x1 = Math.min(W - 1, x1 + pad)
const y1 = yCut
const cw = x1 - x0 + 1
const ch = y1 - y0 + 1
console.log(`símbolo em ${cw}x${ch} (x ${x0}-${x1}, y ${y0}-${y1}) de ${W}x${H}`)

// RGBA do símbolo recortado: cor original + alfa calculado.
const glyph = Buffer.alloc(cw * ch * 4)
for (let y = 0; y < ch; y++) {
  for (let x = 0; x < cw; x++) {
    const [r, g, b] = px(x0 + x, y0 + y)
    const a = alpha[(y0 + y) * W + (x0 + x)]
    const i = (y * cw + x) * 4
    glyph[i] = r
    glyph[i + 1] = g
    glyph[i + 2] = b
    glyph[i + 3] = a
  }
}

/** Canto que centraliza o NÚCLEO SÓLIDO do arte (alfa >= 180) no quadrado.
 *  Centrar pelo bbox inteiro desloca: o halo do desenho pesa mais de um lado
 *  e o símbolo fica “torto” em relação ao texto (medido: 15,5px num canvas de
 *  512 — 3,4px na tela de abertura). */
async function centeredLeftTop(art, size, bottomPad) {
  const { data: raw, info } = await sharp(art).raw().toBuffer({ resolveWithObject: true })
  const C = info.channels
  let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (raw[(y * info.width + x) * C + 3] >= 180) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < 0) return null
  const clamp = (n) => Math.max(0, Math.min(size - info.height, n))
  return {
    left: Math.max(0, Math.min(size - info.width, Math.round(size / 2 - (x0 + x1) / 2))),
    // `bottomPad` (só na tela de abertura): em vez de centrar na vertical,
    // encosta o núcleo na base do quadrado com essa folga. É o que tira o vão
    // entre o desenho e o nome — a logo passa a morar em cima do texto.
    top: bottomPad == null ? clamp(Math.round(size / 2 - (y0 + y1) / 2)) : clamp(size - bottomPad - y1),
  }
}

/** Quadrado da cor de marca com o símbolo centrado, na proporção dada. */
async function tile(size, symbolRatio) {
  const symbol = Math.round(size * symbolRatio)
  const art = await sharp(glyph, { raw: { width: cw, height: ch, channels: 4 } })
    .resize(symbol, Math.round((symbol * ch) / cw), { fit: 'inside', kernel: 'lanczos3' })
    .png()
    .toBuffer()
  const pos = (await centeredLeftTop(art, size)) ?? { left: Math.round((size - symbol) / 2), top: 0 }
  return sharp({
    create: { width: size, height: size, channels: 4, background: BRAND },
  })
    .composite([{ input: art, left: pos.left, top: pos.top }])
    .png({ compressionLevel: 9 })
    .toBuffer()
}

/** Splash do Android: o tile da cor de marca com o símbolo. Como o
 *  `backgroundColor` do TWA é o mesmo azul, as faixas que sobram em cima e
 *  embaixo do quadrado se misturam — e o halo da extração não aparece. */
async function splashArt(size, symbolRatio) {
  return tile(size, symbolRatio)
}

/** Símbolo sem fundo: é o que a tela de abertura web pinta sobre o azul da
 *  marca (mesmo azul do tile, então assenta sem emenda nenhuma). */
async function transparentSymbol(size, symbolRatio) {
  const symbol = Math.round(size * symbolRatio)
  const art = await sharp(glyph, { raw: { width: cw, height: ch, channels: 4 } })
    .resize(symbol, Math.round((symbol * ch) / cw), { fit: 'inside', kernel: 'lanczos3' })
    .png()
    .toBuffer()
  // Folga de 5% da base: no celular sobram ~6px e no desktop ~7px entre o
  // desenho e a borda do quadrado — com o gap do CSS o nome vem colado.
  const pos = (await centeredLeftTop(art, size, Math.round(size * 0.05))) ?? { left: Math.round((size - symbol) / 2), top: 0 }
  return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: art, left: pos.left, top: pos.top }])
    .png({ compressionLevel: 9 })
    .toBuffer()
}

const write = async (path, buf) => {
  await mkdir(path.replace(/\/[^/]+$/, ''), { recursive: true })
  await writeFile(path, buf)
  console.log('  ', path, buf.length, 'bytes')
}

// ---- Web (manifest, apple-touch-icon, tela de abertura) ----
console.log('web:')
await write('public/icon-512.png', await tile(512, 0.56))
await write('public/icon-192.png', await tile(192, 0.56))
await write('public/splash-symbol.png', await transparentSymbol(512, 0.56))

// ---- Android (mesmas dimensões dos assets que já existem) ----
console.log('launcher:')
for (const [dir, size] of [
  ['mdpi', 48],
  ['hdpi', 72],
  ['xhdpi', 96],
  ['xxhdpi', 144],
  ['xxxhdpi', 192],
]) {
  await write(`tools/twa/app/src/main/res/mipmap-${dir}/ic_launcher.png`, await tile(size, 0.6))
}
console.log('maskable:')
for (const [dir, size] of [
  ['mdpi', 82],
  ['hdpi', 123],
  ['xhdpi', 164],
  ['xxhdpi', 246],
  ['xxxhdpi', 328],
]) {
  await write(`tools/twa/app/src/main/res/mipmap-${dir}/ic_maskable.png`, await tile(size, 0.52))
}
console.log('splash:')
for (const [dir, size] of [
  ['mdpi', 300],
  ['hdpi', 450],
  ['xhdpi', 600],
  ['xxhdpi', 900],
  ['xxxhdpi', 1200],
]) {
  await write(`tools/twa/app/src/main/res/drawable-${dir}/splash.png`, await splashArt(size, 0.46))
}
console.log(`marca ${BRAND} (${BRAND_RGB.join(',')}), pronto.`)
