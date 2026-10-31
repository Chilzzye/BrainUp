// One hardened call path for every AI feature (assistant chat, card generation
// and the base decks created during onboarding).
//
// Two providers: Groq and the primary (Google Gemini through its
// OpenAI-compatible endpoint). `callModel` tries **Groq first** (stable ~250 ms
// vs the Gemini free tier's 4–28 s queue, measured in production) and falls
// back to the primary whenever Groq fails, because one provider can be over
// quota or down while the other still answers — the routes only care that
// SOME provider replied. (`callVision` still leads with Gemini: image work is
// its strength.)

export type ProviderResult =
  | { ok: true; data: { choices?: { message?: { content?: string } }[] } | null }
  | { ok: false; status: number; detail: string }

export type ProviderName = 'primary' | 'groq'

// 503 UNAVAILABLE ("The model is overloaded") is Gemini's documented transient
// failure: the official guidance is retry-with-backoff, and — because the
// overload can be model-specific — to try another model before giving up.
export const RETRYABLE = new Set([429, 500, 502, 503, 504])

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export interface ProviderEnv {
  AI_API_KEY?: string
  BRAINUP?: string
  /** Nomes de segredo criados no painel (aliases dos dois acima). */
  GEMINI_API?: string
  OPEN_AI_API?: string
  AI_ENDPOINT?: string
  AI_MODEL?: string
  /** Secondary provider (Groq): key, with optional endpoint/model overrides. */
  GROQ?: string
  /** Alias criado no painel para a mesma chave da Groq. */
  GROQ_AI_API?: string
  GROQ_ENDPOINT?: string
  GROQ_MODEL?: string
}

export const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1'
export const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/openai'
export const OPENAI_ENDPOINT = 'https://api.openai.com/v1'
// Model ids as listed by the project's own key (GET /models): the Llama chat
// models are not on every plan, while gpt-oss-120b and qwen3.8 are available.
export const GROQ_MODEL = 'openai/gpt-oss-120b'
export const GROQ_MODEL_ALT = 'qwen/qwen3.8-27b'

/** Chave da primária em qualquer um dos nomes aceitos. */
export const primaryKeyOf = (env: ProviderEnv): string | undefined =>
  env.AI_API_KEY ?? env.BRAINUP ?? env.GEMINI_API ?? env.OPEN_AI_API

/** Chave da reserva (Groq) em qualquer um dos nomes aceitos. */
export const groqKeyOf = (env: ProviderEnv): string | undefined => env.GROQ ?? env.GROQ_AI_API

const geminiKeyOf = (env: ProviderEnv): string | undefined => env.AI_API_KEY ?? env.BRAINUP ?? env.GEMINI_API

/** True when at least one provider has a key: the AI features work either way. */
export const hasAi = (env: ProviderEnv): boolean => Boolean(primaryKeyOf(env) ?? groqKeyOf(env))

/** Shared 503 body for routes when no provider key exists at all.
 *  Nome de variável e de segredo não vão para a tela de quem estuda: quem
 *  cuida do app acha os nomes no README, no .dev.vars.example e no HANDOFF. */
export const AI_NOT_CONFIGURED =
  'A IA ainda não foi ativada neste app. Quem administra liga ela em Sites → Segredos, adicionando a chave da Gemini ou da Groq — o segredo é lido na hora, sem novo deploy.'

type Plan = { endpoint: string; key: string; models: [string, string] }

/** Endpoint, key and model sequence for one provider (null = not configured). */
function planFor(env: ProviderEnv, which: ProviderName): Plan | null {
  if (which === 'primary') {
    const geminiKey = geminiKeyOf(env)
    if (geminiKey) {
      const endpoint = (env.AI_ENDPOINT ?? GEMINI_ENDPOINT).replace(/\/+$/, '')
      // 3.6 na frente: nas sondagens ao vivo a 3.8 estourou o tempo de 20 s
      // duas vezes (chamada de 44 s no total) e 3.6 respondeu na hora. A 3.8
      // fica como reserva, por ordem de modelo mais capaz.
      const primary = env.AI_MODEL ?? 'gemini-3.6-flash'
      const fallback = primary === 'gemini-3.6-flash' ? 'gemini-3.8-flash' : 'gemini-3.6-flash'
      return { endpoint, key: geminiKey, models: [primary, fallback] }
    }
    // Sem chave da Gemini, a da OpenAI assume a primária — com o endpoint e
    // os modelos dela (AI_ENDPOINT/AI_MODEL continuam valendo por cima).
    const openaiKey = env.OPEN_AI_API
    if (openaiKey) {
      const endpoint = (env.AI_ENDPOINT ?? OPENAI_ENDPOINT).replace(/\/+$/, '')
      const model = env.AI_MODEL ?? 'gpt-4o-mini'
      const alt = model === 'gpt-4o-mini' ? 'gpt-4.1-mini' : 'gpt-4o-mini'
      return { endpoint, key: openaiKey, models: [model, alt] }
    }
    return null
  }
  const groqKey = groqKeyOf(env)
  if (!groqKey) return null
  const endpoint = (env.GROQ_ENDPOINT ?? GROQ_ENDPOINT).replace(/\/+$/, '')
  const model = env.GROQ_MODEL ?? GROQ_MODEL
  // With no explicit choice, the second slot is a second chance: model access
  // varies by key (404 above), and attempt() jumps slots on 404 without sleeping.
  const alt = env.GROQ_MODEL ? env.GROQ_MODEL : model === GROQ_MODEL ? GROQ_MODEL_ALT : GROQ_MODEL
  return { endpoint, key: groqKey, models: [model, alt] }
}

/** What one provider would use — for diagnostics; never includes the key. */
export function providerInfo(env: ProviderEnv, which: ProviderName): { configured: boolean; endpoint: string; model: string } {
  const plan = planFor(env, which)
  if (plan) return { configured: true, endpoint: plan.endpoint, model: plan.models[0] }
  // Sem plano: mostra o que SERIA usado — a OpenAI só vira a primária quando
  // não existe chave da Gemini.
  const openaiOnly = !geminiKeyOf(env) && Boolean(env.OPEN_AI_API)
  return {
    configured: false,
    endpoint: which === 'primary' ? (env.AI_ENDPOINT ?? (openaiOnly ? OPENAI_ENDPOINT : GEMINI_ENDPOINT)) : GROQ_ENDPOINT,
    model: which === 'primary' ? (env.AI_MODEL ?? (openaiOnly ? 'gpt-4o-mini' : 'gemini-3.6-flash')) : (env.GROQ_MODEL ?? GROQ_MODEL),
  }
}

/** The original retry ladder: model, model again, then the sibling model.
 *  404 = model not offered here: jump straight to the fallback model.
 *  400/401/403… are configuration problems; retrying cannot fix them. */
async function attempt(plan: Plan, payload: Record<string, unknown>, timeoutMs: number): Promise<ProviderResult> {
  const sequence = [plan.models[0], plan.models[0], plan.models[1]]
  let last: { status: number; detail: string } = { status: 0, detail: '' }

  for (let i = 0; i < sequence.length; i++) {
    let response: Response | null = null
    try {
      response = await fetch(`${plan.endpoint}/chat/completions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${plan.key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ...payload, model: sequence[i] }),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch {
      response = null
    }
    if (response?.ok) {
      const data = (await response.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null
      return { ok: true, data }
    }
    if (!response) {
      // Timeout or network failure — worth another attempt.
      last = { status: 0, detail: '' }
    } else {
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null
      last = { status: response.status, detail: body?.error?.message ?? '' }
      if (response.status === 404) {
        if (i < sequence.length - 1) continue
        break
      }
      if (!RETRYABLE.has(response.status)) return { ok: false, ...last }
    }
    if (i < sequence.length - 1) await sleep(i === 0 ? 1000 : 2000)
  }
  return { ok: false, ...last }
}

/** Calls exactly ONE provider (no failover) — the diagnostics route uses it
 *  to show which IA answers right now. */
export async function callProvider(env: ProviderEnv, which: ProviderName, payload: Record<string, unknown>, timeoutMs = 20_000): Promise<ProviderResult> {
  const plan = planFor(env, which)
  if (!plan) return { ok: false, status: 401, detail: which === 'primary' ? 'chave primária não configurada' : 'Groq não configurada' }
  return attempt(plan, payload, timeoutMs)
}

/** Modelo da Groq que aceita imagem — o plano já o lista como disponível
 *  (qwen3.8 é multimodal; ver docs do Groq "Images and Vision"). */
export const GROQ_VISION_MODEL = 'qwen/qwen3.8-27b'

/** Chamada com imagem: mesma ida e volta dos provedores, mas o secundário
 *  troca para o modelo multimodal (o padrão só lê texto). O payload leva
 *  content em partes: [{type:"text"}, {type:"image_url"}]. */
export async function callVision(
  env: ProviderEnv,
  key: string | null | undefined,
  payload: Record<string, unknown>,
  timeoutMs = 45_000,
): Promise<ProviderResult> {
  const plan = planFor(env, 'primary')
  let primary: ProviderResult
  if (plan) primary = await attempt({ ...plan, key: key ?? plan.key }, payload, timeoutMs)
  else primary = { ok: false, status: 401, detail: 'chave primária não configurada' }
  if (primary.ok) return primary
  const groq = planFor(env, 'groq')
  if (groq) return attempt({ ...groq, models: [GROQ_VISION_MODEL, GROQ_VISION_MODEL] }, payload, timeoutMs)
  return primary
}

/** The app's single call path: **Groq first, primary (Gemini) as reserve**.
 *  Invertido em 31/10 depois de medir na produção: a Groq responde em
 *  226–334 ms toda vez, a Gemini free tier em 3,8–28,4 s (mediana ~10 s, com
 *  timeout de 20 s acontecendo de verdade) — o aluno ficava esperando por uma
 *  fila do Google. Qualquer falha da Groq (429, 503, timeout, sem chave) cai
 *  na primária na hora, então os dois provedores continuam se segurando —
 *  agora nos dois sentidos. `callVision` segue com a Gemini na frente (a
 *  imagem continua sendo o forte dela). */
export async function callModel(
  env: ProviderEnv,
  key: string | null | undefined,
  payload: Record<string, unknown>,
  timeoutMs = 25_000,
): Promise<ProviderResult> {
  const groq = planFor(env, 'groq')
  if (groq) {
    const secondary = await attempt(groq, payload, timeoutMs)
    if (secondary.ok) return secondary
  }
  const plan = planFor(env, 'primary')
  let primary: ProviderResult
  if (plan) primary = await attempt({ ...plan, key: key ?? plan.key }, payload, timeoutMs)
  else primary = { ok: false, status: 401, detail: 'chave primária não configurada' }
  return primary
}
