import { Hono } from 'hono'

import type { AppContext } from '../env'

/**
 * Download do app de desktop (BrainUp para Windows).
 *
 * O arquivo tem ~110 MB e não cabe no limite de assets do deploy, então ele
 * mora no bucket R2, fatiado em partes de 8 MB (o corpo de uma única requisição
 * também tem teto) e remontado em streaming no GET. O upload é protegido por
 * segredo (APP_BUILD_TOKEN, Sites → Segredos); o download é público de
 * propósito.
 *
 * O **manifesto** decide o que é servido: hoje o instalador
 * `BrainUp-Setup.exe`, e manifestos antigos (sem esse campo) continuam caindo
 * no zip — trocar o artefato é subir um novo manifesto, sem mexer na rota.
 */

const BASE = 'app/build'
const ZIP_NAME = 'BrainUp-win32-x64.zip'
const partKey = (n: number) => `${BASE}/${ZIP_NAME}.part.${String(n).padStart(3, '0')}`
const MANIFEST_KEY = `${BASE}/${ZIP_NAME}.json`
/** Teto defensivo: 500 × 8 MB = 4 GB, muito acima do que a conta permite. */
const MAX_PARTS = 500

/** Fallback para manifesto antigo (publicado quando o artefato era o zip). */
const DEFAULT_FILENAME = ZIP_NAME
const DEFAULT_TYPE = 'application/zip'
/** Lista branca: o tipo vem de quem sobe o arquivo, então não aceitamos qualquer valor. */
const ALLOWED_TYPES = new Set([
  'application/zip',
  'application/octet-stream',
  'application/vnd.microsoft.portable-executable',
])

/** Nome seguro para ir entre aspas no Content-Disposition: só o nome, sem
 *  caminho, sem barra e sem aspas. */
function safeFilename(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const name = value.trim()
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(name) ? name : undefined
}

type Manifest = {
  parts: number
  size: number
  builtAt: number
  version?: string
  /** Nome entregue ao navegador. Manifesto antigo não tem: cai no zip. */
  filename?: string
  /** Content-Type do download, só se estiver na lista branca. */
  contentType?: string
}

export const appBuild = new Hono<AppContext>()

/** Comparação em tempo constante: o segredo nunca vira timing oracle. */
function authorized(env: { APP_BUILD_TOKEN?: string }, given: string | undefined): boolean {
  const expected = env.APP_BUILD_TOKEN
  if (!expected || !given || given.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i)
  return diff === 0
}

async function readManifest(files: R2Bucket): Promise<Manifest | null> {
  const object = await files.get(MANIFEST_KEY)
  if (!object) return null
  const parsed = (await object.json().catch(() => null)) as Manifest | null
  if (!parsed || typeof parsed.parts !== 'number' || typeof parsed.size !== 'number') return null
  return parsed
}

/** Tamanho e disponibilidade — a página de download usa para mostrar o peso. */
appBuild.get('/info', async (c) => {
  if (!c.env.FILES) return c.json({ available: false, reason: 'storage_missing' })
  const manifest = await readManifest(c.env.FILES)
  if (!manifest) return c.json({ available: false, name: DEFAULT_FILENAME })
  return c.json({
    available: true,
    name: safeFilename(manifest.filename) ?? DEFAULT_FILENAME,
    size: manifest.size,
    parts: manifest.parts,
    builtAt: manifest.builtAt,
    version: manifest.version ?? null,
  })
})

/** O próprio arquivo, montado parte a parte em streaming. */
appBuild.get('/file', async (c) => {
  if (!c.env.FILES) return c.json({ error: 'Arquivo indisponível no momento.' }, 503)
  const manifest = await readManifest(c.env.FILES)
  if (!manifest || manifest.parts < 1) return c.json({ error: 'Arquivo ainda não publicado.' }, 404)
  const files = c.env.FILES
  const filename = safeFilename(manifest.filename) ?? DEFAULT_FILENAME
  const contentType =
    manifest.contentType && ALLOWED_TYPES.has(manifest.contentType) ? manifest.contentType : DEFAULT_TYPE
  let index = 1
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (index > manifest.parts) {
          controller.close()
          return
        }
        const part = await files.get(partKey(index))
        if (!part) throw new Error(`parte ${index} ausente`)
        // Uma parte por vez na memória (8 MB) — nunca o zip inteiro.
        controller.enqueue(new Uint8Array(await part.arrayBuffer()))
        index += 1
      } catch (error) {
        controller.error(error)
      }
    },
  })
  return c.body(body, 200, {
    'Content-Type': contentType,
    'Content-Length': String(manifest.size),
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'public, max-age=3600',
  })
})

/** Uma fatia do arquivo (PUT com o segredo). */
appBuild.put('/part/:n', async (c) => {
  if (!c.env.FILES) return c.json({ error: 'Arquivo indisponível no momento.' }, 503)
  if (!authorized(c.env, c.req.header('x-build-token'))) return c.json({ error: 'Negado.' }, 403)
  const index = Number(c.req.param('n'))
  if (!Number.isInteger(index) || index < 1 || index > MAX_PARTS) return c.json({ error: 'Parte inválida.' }, 400)
  const body = c.req.raw.body
  if (!body) return c.json({ error: 'Corpo vazio.' }, 400)
  await c.env.FILES.put(partKey(index), body, { httpMetadata: { contentType: 'application/octet-stream' } })
  return c.json({ ok: true, part: index })
})

/** Fecha a publicação: diz quantas partes existem e quanto elas somam. */
appBuild.post('/manifest', async (c) => {
  if (!c.env.FILES) return c.json({ error: 'Arquivo indisponível no momento.' }, 503)
  if (!authorized(c.env, c.req.header('x-build-token'))) return c.json({ error: 'Negado.' }, 403)
  const input = await c.req
    .json<{ parts?: unknown; size?: unknown; version?: unknown; filename?: unknown; contentType?: unknown }>()
    .catch(() => ({}) as never)
  const parts = Number(input.parts)
  const size = Number(input.size)
  if (!Number.isInteger(parts) || parts < 1 || parts > MAX_PARTS || !Number.isFinite(size) || size < 1) {
    return c.json({ error: 'Manifesto inválido.' }, 400)
  }
  const filename = safeFilename(input.filename)
  const contentType =
    typeof input.contentType === 'string' && ALLOWED_TYPES.has(input.contentType) ? input.contentType : undefined
  const manifest: Manifest = {
    parts,
    size,
    builtAt: Date.now(),
    version: typeof input.version === 'string' ? input.version.slice(0, 40) : undefined,
    ...(filename ? { filename } : {}),
    ...(contentType ? { contentType } : {}),
  }
  await c.env.FILES.put(MANIFEST_KEY, JSON.stringify(manifest), { httpMetadata: { contentType: 'application/json' } })
  return c.json({ ok: true, manifest })
})

/** Troca de versão: apaga as fatias antigas antes de subir as novas. */
appBuild.delete('/build', async (c) => {
  if (!c.env.FILES) return c.json({ error: 'Arquivo indisponível no momento.' }, 503)
  if (!authorized(c.env, c.req.header('x-build-token'))) return c.json({ error: 'Negado.' }, 403)
  const listed = await c.env.FILES.list({ prefix: `${BASE}/` })
  await Promise.all(listed.objects.map((object) => c.env.FILES!.delete(object.key)))
  return c.json({ ok: true, removed: listed.objects.length })
})
