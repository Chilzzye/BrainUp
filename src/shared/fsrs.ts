/**
 * Revisão espaçada com a curva FSRS (Free Spaced Repetition Scheduler).
 *
 * Porte direto da implementação de referência do algoritmo (19 parâmetros
 * aprendidos, valores padrão publicados). Em vez da heurística antiga
 * (2^acertos, teto de 30 dias), cada cartão ganha uma **estabilidade** S (dias
 * até a probabilidade de lembrar cair de 90%) e uma **dificuldade** D (1–10),
 * e a próxima revisão é o dia em que a curva de esquecimento atinge a retenção
 * alvo — é isso que faz os intervalos crescerem devagar para o que já se sabe
 * e voltarem rápido para o que se errou.
 *
 * Curva: R(t) = (1 + (19/81)·t/S)^-0.5 — com retenção alvo 0.9, o intervalo
 * calculado coincide com S (por construção, 1/0.9² − 1 = 19/81).
 */

/** Avaliação do aluno no cartão: 1 esqueci · 2 difícil · 3 bom · 4 fácil.
 *  A interface do app só tem certo/errado — errado vira 1, certo vira 3. */
export type Grade = 1 | 2 | 3 | 4

/** Parâmetros padrão do FSRS (19 valores aprendidos). */
const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605,
  2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
]

/** Constantes da curva de esquecimento (power-law do FSRS). */
const F = 19 / 81
const C = -0.5

/** Revisão acontece quando a memória projeta 90% de chance de lembrar. */
export const TARGET_RETENTION = 0.9
/** Teto do intervalo: calendário escolar não espera meses entre revisões. */
export const MAX_INTERVAL_DAYS = 180
const DAY_MS = 86_400_000

export type MemoryState = { stability: number; difficulty: number }

/** Probabilidade de lembrar t dias depois da última revisão. */
function retrievability(elapsedDays: number, stability: number): number {
  return Math.pow(1 + (F * elapsedDays) / Math.max(stability, 0.1), C)
}

/** Dias até a retenção cair até o alvo (0.9 → igual a S). */
function intervalFor(retention: number, stability: number): number {
  return (stability / F) * (Math.pow(retention, 1 / C) - 1)
}

const clampDifficulty = (d: number) => Math.min(10, Math.max(1, d))

/** Estado da primeira avaliação: S = w[G-1], D = w4 − e^{w5(G−1)} + 1. */
function initialState(grade: Grade): MemoryState {
  return {
    stability: Math.max(0.1, W[grade - 1]),
    difficulty: clampDifficulty(W[4] - Math.exp(W[5] * (grade - 1)) + 1),
  }
}

/** Estabilidade depois de acertar: cresce mais devagar quanto maior a
 *  dificuldade e a estabilidade atual, e mais quanto mais perto do esquecimento
 *  a revisão aconteceu (R baixo = mais espaço para consolidar). */
function stabilityOnSuccess(d: number, s: number, r: number, grade: Grade): number {
  const tD = 11 - d
  const tS = Math.pow(s, -W[9])
  const tR = Math.exp(W[10] * (1 - r)) - 1
  const hardPenalty = grade === 2 ? W[15] : 1
  const easyBonus = grade === 4 ? W[16] : 1
  const alpha = 1 + tD * tS * tR * hardPenalty * easyBonus * Math.exp(W[8])
  return s * alpha
}

/** Estabilidade depois de errar: cai, com queda mais forte para cartões
 *  difíceis — e nunca acima da estabilidade atual. */
function stabilityOnFailure(d: number, s: number, r: number): number {
  const dF = Math.pow(d, -W[12])
  const sF = Math.pow(s + 1, W[13]) - 1
  const rF = Math.exp(W[14] * (1 - r))
  return Math.min(dF * sF * rF * W[11], s)
}

/** Dificuldade da n-ésima avaliação: ΔD(G) com reversão à média de D₀(fácil). */
function nextDifficulty(d: number, grade: Grade): number {
  const deltaD = -W[6] * (grade - 3)
  const dp = d + deltaD * ((10 - d) / 9)
  return clampDifficulty(W[7] * (W[4] - Math.exp(W[5] * 3) + 1) + (1 - W[7]) * dp)
}

/** Calcula o próximo estado e o intervalo de dias de uma revisão.
 *  `elapsedDays` é o tempo desde a última revisão (0 na primeira). */
export function schedule(
  previous: MemoryState | null,
  grade: Grade,
  elapsedDays: number,
): { state: MemoryState; intervalDays: number } {
  let stability: number
  let difficulty: number
  if (!previous || !Number.isFinite(previous.stability) || previous.stability <= 0) {
    const initial = initialState(grade)
    stability = initial.stability
    difficulty = initial.difficulty
  } else {
    const r = retrievability(Math.max(0, elapsedDays), previous.stability)
    stability = grade === 1 ? stabilityOnFailure(previous.difficulty, previous.stability, r) : stabilityOnSuccess(previous.difficulty, previous.stability, r, grade)
    difficulty = nextDifficulty(previous.difficulty, grade)
  }
  const days = Math.max(1, Math.min(MAX_INTERVAL_DAYS, Math.round(intervalFor(TARGET_RETENTION, stability))))
  return { state: { stability, difficulty }, intervalDays: days }
}

/** Converte o resultado de uma questão em avaliação FSRS: errou = esqueceu. */
export const gradeFor = (correct: boolean): Grade => (correct ? 3 : 1)

/** Dias decorridos desde a última revisão (0 se nunca viu). */
export const elapsedSince = (lastSeen: number | null | undefined, at: number): number =>
  lastSeen && lastSeen > 0 ? Math.max(0, (at - lastSeen) / DAY_MS) : 0
