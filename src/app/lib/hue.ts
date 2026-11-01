/** Contraste das cores vindo de `deck.hue`.
 *
 *  A hue é o hash do título (0–359, arbitrária): o amarelo (hue ~60) é o pior
 *  caso — com os valores atuais o branco chega a 1.40 lá. Em vez de escurecer
 *  as cores (o que deixaria o amarelo lodo), a regra é:
 *
 *  - TILES com letra (DeckCard, Home, Avatar, Cartões): a cor fica EXATAMENTE
 *    como está; a LETRA vira branca ou tinta (#15141f) conforme a luminância
 *    da cor, e só no intervalo estreito em que nenhum dos dois passa em 4.5 a
 *    luminância do stop é ajustada uma pizca (≤ ~2%, imperceptível).
 *  - GRÁFICOS (barras de progresso, anel): são trilho+preenchimento — pedem
 *    3:1 contra o TRILHO, que muda com o modo e com o alto contraste. O JS
 *    devolve as quatro luminosidades seguras e o styles.css escolhe a do
 *    modo atual pela classe `.hue-graphic`.
 *  - CompanyMark: letra escura sobre fundo claro — só escurece a letra.
 */

import type { CSSProperties } from 'react'

/** Limite de luminância para branco passar em 4.5: (1.05/4.5) − 0.05.
 *  A folga de 0.008 absorve o arredondamento do `fmt` (hue inteira, l com
 *  0,1%): sem ela, um resultado exatamente em 4.50 cai para 4.49 ao ser
 *  impresso. */
const SLACK = 0.008
const WHITE_MAX = 0.1833 - SLACK
const INK = '#15141f'
/** Luminância mínima da cor para o texto tinta passar em 4.5 contra o INK. */
let INK_MIN = 0.205
{
  const s = INK.slice(1)
  const rgb = [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16))
  const lin = rgb.map((v) => {
    v /= 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  const inkLum = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
  INK_MIN = 4.5 * (inkLum + 0.05) - 0.05 + SLACK
}

/** h em graus; s e l em 0..1. */
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hh = (((h % 360) + 360) % 360) / 60
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs((hh % 2) - 1))
  const m = l - c / 2
  const seg = hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x]
  return [(seg[0] + m) * 255, (seg[1] + m) * 255, (seg[2] + m) * 255]
}

function relLum(h: number, s: number, l: number): number {
  const lin = hslToRgb(h, s, l).map((v) => {
    const x = v / 255
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}

export function hexLum(hex: string): number {
  const s = hex.replace('#', '')
  const lin = [0, 2, 4]
    .map((i) => parseInt(s.slice(i, i + 2), 16))
    .map((v) => {
      const x = v / 255
      return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
    })
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}

/** Ajusta `l` (busca binária — a luminância cresce monotônica com l) até a
 *  luminância da cor atingir `target` vindo da direção certa. */
function solveL(h: number, s: number, l: number, target: number): number {
  let lo = 0.02
  let hi = 0.97
  const down = relLum(h, s, l) > target
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2
    // Escurecendo: mid ainda claro demais ⇒ desce (hi). Clareando: mid ainda
    // escuro demais ⇒ sobe (lo). Trocar os lados faz a busca subir até 0.97
    // em vez de convergir no alvo.
    if (down ? relLum(h, s, mid) <= target : relLum(h, s, mid) < target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

const fmt = (h: number, s: number, l: number) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${(Math.round(l * 1000) / 10).toFixed(1)}%)`

type Stop = [h: number, s: number, l: number]

/** Cor da letra + cores dos stops para uma tile de qualquer tamanho de gradiente.
 *  Escolhe o lado de MENOR ajuste (branco escurecendo um stop ou tinta
 *  clareando outro) e só mexe no que estiver fora da faixa. */
export function tile(stops: Stop[]): { background: string; color: string } {
  const lums = stops.map(([h, s, l]) => relLum(h, s, l))
  if (lums.every((l) => l <= WHITE_MAX)) return { background: paint(stops), color: '#ffffff' }
  if (lums.every((l) => l >= INK_MIN)) return { background: paint(stops), color: INK }
  const whiteCost = lums.reduce((sum, l) => sum + Math.max(0, l - WHITE_MAX), 0)
  const inkCost = lums.reduce((sum, l) => sum + Math.max(0, INK_MIN - l), 0)
  const white = whiteCost <= inkCost
  const fixed = stops.map(([h, s, l], i) => {
    const ok = white ? lums[i] <= WHITE_MAX : lums[i] >= INK_MIN
    return [h, s, ok ? l : solveL(h, s, l, white ? WHITE_MAX : INK_MIN)] as Stop
  })
  return { background: paint(fixed), color: white ? '#ffffff' : INK }
}

function paint(stops: Stop[]): string {
  const colors = stops.map(([h, s, l]) => fmt(h, s, l))
  return colors.length === 1 ? colors[0] : `linear-gradient(135deg, ${colors.join(', ')})`
}

/** Tile do card/baralho: 70% S, stops 60% → 48% (+30°), como no design. */
export function deckTile(hue: number) {
  return tile([
    [hue, 0.7, 0.6],
    [hue + 30, 0.7, 0.48],
  ])
}

/** Tile do avatar: 60% S, stops 62% → 48% (+35°). */
export function avatarTile(hue: number) {
  return tile([
    [hue, 0.6, 0.62],
    [hue + 35, 0.6, 0.48],
  ])
}

/** Tile sólida (letra sozinha, ex.: fila de revisão do Cartões). */
export function solidTile(hue: number) {
  return tile([[hue, 0.7, 0.55]])
}

/** Gráfico de progresso (barra/anel): preenchimento precisa de `min` (3.0)
 *  contra o TRILHO, que tem uma cor por modo e por alto contraste. Devolve as
 *  quatro luminosidades para o CSS escolher pela classe `.hue-graphic`
 *  (`--l`, `--l-dark`, `--l-hc`, `--l-hc-dark`). */
export type GraphicTracks = [light: string, dark: string, hcLight: string, hcDark: string]

export function graphicHue(hue: number, tracks: GraphicTracks, min = 3): { h: number; l: number; lDark: number; lHc: number; lHcDark: number } {
  const solve = (track: string): number => {
    const t = hexLum(track)
    const c = relLum(hue, 0.7, 0.55)
    const ok = (bar: number) => (Math.max(bar, t) + 0.05) / (Math.min(bar, t) + 0.05) >= min + 0.06
    if (ok(c)) return 0.55
    // Só uma direção costuma ser fisicamente possível: contra o trilho claro
    // a barra só passa mais ESCURA; contra o trilho escuro, mais CLARA. Quando
    // as duas dão, fica a que passa perto do original (menos mudança visual).
    const down = (t + 0.05) / (min + 0.06) - 0.05
    const up = (min + 0.06) * (t + 0.05) - 0.05
    const options = [down >= 0.02 ? down : null, up <= 0.97 ? up : null].filter((v): v is number => v !== null)
    if (!options.length) return c > t ? 0.02 : 0.97 // impossível com min ≤ 3
    const target = options.length === 2 && Math.abs(c - options[1]) < Math.abs(c - options[0]) ? options[1] : options[0]
    return Math.round(solveL(hue, 0.7, 0.55, target) * 1000) / 1000
  }
  const [light, dark, hcLight, hcDark] = tracks
  return {
    h: Math.round(hue),
    l: solve(light),
    lDark: solve(dark),
    lHc: solve(hcLight),
    lHcDark: solve(hcDark),
  }
}

/** Espelho dos tokens de `styles.css` (`@theme` + modo escuro + alto
 *  contraste): cada entrada é `[claro, escuro, alto contraste claro, alto
 *  contraste escuro]` do trilho correspondente. */
export const TRACK = {
  /** `--color-raised` — trilho do anel de progresso. */
  raised: ['#e6e6ef', '#262b38', '#e8e8ee', '#1e1e25'],
  /** `--color-line-strong` — trilho das barras de plano (Home). */
  lineStrong: ['#d4d4e0', '#383e4d', '#15141f', '#ffffff'],
  /** `--color-surface-2` — trilho das barras de domínio (Stats). */
  surface2: ['#f0f0f6', '#1e222d', '#f2f2f5', '#141419'],
} satisfies Record<string, GraphicTracks>

/** Vars CSS prontas para `.hue-graphic` / `.hue-graphic-stroke`. */
export function graphicStyle(hue: number, tracks: GraphicTracks): CSSProperties {
  const g = graphicHue(hue, tracks)
  return {
    '--h': String(g.h),
    '--l': String(g.l),
    '--l-dark': String(g.lDark),
    '--l-hc': String(g.lHc),
    '--l-hc-dark': String(g.lHcDark),
  } as CSSProperties
}

/** Letra do CompanyMark: fundo claro fixo, escurece a letra até 4.5. */
export function companyInk(hue: number): string {
  const bg = relLum(hue, 0.55, 0.94)
  const current = relLum(hue, 0.5, 0.38)
  const bound = (bg + 0.05) / 4.5 - 0.05 - SLACK
  if (current <= bound) return fmt(hue, 0.5, 0.38)
  return fmt(hue, 0.5, solveL(hue, 0.5, 0.38, bound))
}
