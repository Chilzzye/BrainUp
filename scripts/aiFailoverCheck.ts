// Verificação local do failover de IA (roda com: bun scripts/aiFailoverCheck.ts)
// Sobe mocks HTTP e prova os caminhos do aiClient sem tocar em chaves reais.
import { callModel, callProvider, hasAi, providerInfo, type ProviderEnv } from '../src/worker/aiClient'

const OK_BODY = JSON.stringify({ choices: [{ message: { content: 'ok' } }] })
const JSON_HEADERS = { 'content-type': 'application/json' }

const good = Bun.serve({ port: 9291, fetch: () => new Response(OK_BODY, { headers: JSON_HEADERS }) })
const denied = Bun.serve({
  port: 9293,
  fetch: () => new Response(JSON.stringify({ error: { message: 'invalid api key' } }), { status: 401, headers: JSON_HEADERS }),
})
const busy = Bun.serve({
  port: 9294,
  fetch: () => new Response(JSON.stringify({ error: { message: 'rate limited' } }), { status: 429, headers: JSON_HEADERS }),
})

const DEAD = 'http://127.0.0.1:9/v1' // conexão recusada
const mock = (port: number) => `http://127.0.0.1:${port}/v1`

let pass = 0
let fail = 0
const check = (name: string, cond: boolean, extra = '') => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'} — ${name}${extra ? ` (${extra})` : ''}`)
}

// 1. Primário saudável: responde na primária.
{
  const env: ProviderEnv = { AI_API_KEY: 'fake', AI_ENDPOINT: mock(9291) }
  const r = await callModel(env, 'fake', { messages: [] })
  check('primário saudável responde', r.ok)
}

// 2. Primário fora do ar: a Groq (agora a primeira) responde na hora.
{
  const env: ProviderEnv = { AI_API_KEY: 'fake', AI_ENDPOINT: DEAD, GROQ: 'fake-groq', GROQ_ENDPOINT: mock(9291) }
  const r = await callModel(env, 'fake', { messages: [] })
  check('primário morto → Groq responde', r.ok)
}

// 3. Primário recusa a chave (401): a Groq nem precisa dele.
{
  const env: ProviderEnv = { AI_API_KEY: 'bad', AI_ENDPOINT: mock(9293), GROQ: 'fake-groq', GROQ_ENDPOINT: mock(9291) }
  const r = await callModel(env, 'bad', { messages: [] })
  check('primário 401 → Groq responde', r.ok)
}

// 3b. Sentido novo do failover: Groq morta → a primária assume.
{
  const env: ProviderEnv = { AI_API_KEY: 'fake', AI_ENDPOINT: mock(9291), GROQ: 'fake', GROQ_ENDPOINT: DEAD }
  const r = await callModel(env, 'fake', { messages: [] })
  check('Groq morta → primária assume', r.ok)
}

// 3c. Groq recusa a chave (401): a primária assume.
{
  const env: ProviderEnv = { AI_API_KEY: 'fake', AI_ENDPOINT: mock(9291), GROQ: 'bad', GROQ_ENDPOINT: mock(9293) }
  const r = await callModel(env, 'fake', { messages: [] })
  check('Groq 401 → primária assume', r.ok)
}

// 4. Só Groq configurado (sem chave primária): funciona mesmo assim.
{
  const env: ProviderEnv = { GROQ: 'fake-groq', GROQ_ENDPOINT: mock(9291) }
  const r = await callModel(env, undefined, { messages: [] })
  check('só Groq configurado funciona', r.ok)
}

// 5. Ambos fora do ar: falha com status registrada.
{
  const env: ProviderEnv = { AI_API_KEY: 'fake', AI_ENDPOINT: DEAD, GROQ: 'fake', GROQ_ENDPOINT: DEAD }
  const r = await callModel(env, 'fake', { messages: [] })
  check('ambos mortos → erro propagado', !r.ok)
}

// 6. Primário fora do ar e sem Groq: erro da primária chega intacto.
{
  const env: ProviderEnv = { AI_API_KEY: 'fake', AI_ENDPOINT: mock(9294) }
  const r = await callModel(env, 'fake', { messages: [] })
  check('429 do primário sem secundário → 429', !r.ok && r.status === 429, `status=${!r.ok ? r.status : 'ok'}`)
}

// 7. hasAi: qualquer chave configura o app.
check('hasAi sem chave = false', hasAi({}) === false)
check('hasAi só GROQ = true', hasAi({ GROQ: 'k' }) === true)
check('hasAi só AI_API_KEY = true', hasAi({ AI_API_KEY: 'k' }) === true)

// 8. callProvider (caminho do diagnóstico /api/ai/providers).
{
  const r = await callProvider({ AI_API_KEY: 'x', AI_ENDPOINT: mock(9291) }, 'primary', { messages: [] })
  check('callProvider primário direto', r.ok)
}
{
  const r = await callProvider({}, 'groq', { messages: [] })
  check('callProvider sem chave → 401', !r.ok && r.status === 401)
}
{
  const info = providerInfo({ AI_API_KEY: 'super-secret' }, 'primary')
  check('providerInfo não expõe a chave', !JSON.stringify(info).includes('super-secret'))
}

good.stop()
denied.stop()
busy.stop()
console.log(`\n${pass} passaram, ${fail} falharam`)
process.exit(fail > 0 ? 1 : 0)
