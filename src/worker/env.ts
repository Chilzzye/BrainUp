import type { FreebuffUser } from '@freebuff/auth'

export interface Env {
  ASSETS: Fetcher
  // Attached by Freebuff Sites once provisioned (sites_add_storage). Optional so
  // the app can explain what is missing instead of crashing.
  DB?: D1Database
  FILES?: R2Bucket
  // Injected on deploy once Sign in with Freebuff is enabled (sites_enable_auth).
  FREEBUFF_CLIENT_ID?: string
  FREEBUFF_ISSUER?: string
  APP_ORIGIN?: string
  // Optional AI provider for the study assistant (Google Gemini via its
  // OpenAI-compatible endpoint; any OpenAI-compatible API works).
  // Set AI_API_KEY in Sites → Segredos; the feature explains itself when absent.
  AI_API_KEY?: string
  AI_ENDPOINT?: string
  AI_MODEL?: string
  // Alias used for the same key when it was saved under the project name.
  BRAINUP?: string
  // Secondary provider (Groq): tried whenever the primary fails, so one
  // provider being over quota or down never takes the AI features offline.
  GROQ?: string
  GROQ_ENDPOINT?: string
  GROQ_MODEL?: string
  // Comma-separated e-mails allowed to mint gift points (POST /rewards/gift).
  GIFT_ALLOW?: string
  // Workers AI (binding declarada em wrangler.jsonc para o dev local; nos
  // ambientes publicados só existe se a plataforma anexar a binding).
  // O app ainda usa o provedor externo acima — esta fica pronta para uso.
  AI?: Ai
}

export type Variables = {
  user: FreebuffUser
  db: D1Database
}

export type AppContext = { Bindings: Env; Variables: Variables }
