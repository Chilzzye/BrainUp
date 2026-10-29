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
  // Nomes de segredo criados no painel para a mesma finalidade (aliases).
  GEMINI_API?: string
  OPEN_AI_API?: string
  AI_ENDPOINT?: string
  AI_MODEL?: string
  // Alias used for the same key when it was saved under the project name.
  BRAINUP?: string
  // Secondary provider (Groq): tried whenever the primary fails, so one
  // provider being over quota or down never takes the AI features offline.
  GROQ?: string
  GROQ_AI_API?: string
  GROQ_ENDPOINT?: string
  GROQ_MODEL?: string
  // Comma-separated e-mails allowed to mint gift points (POST /rewards/gift).
  GIFT_ALLOW?: string
  // Segredo do upload do app de desktop (Sites → Segredos): quem sobe o artefato
  // para o bucket R2 apresenta este token; o download é público.
  APP_BUILD_TOKEN?: string
  // Autorização de conta de professor (opcional): quando definido, criar a conta
  // de professor pede autorização por e-mail para este endereço antes de abrir o
  // painel. RESEND_API_KEY é a chave da API de e-mail (Sites → Segredos);
  // EMAIL_FROM é o remetente (padrão: o próprio endereço de autorização).
  TEACHER_APPROVAL_EMAIL?: string
  RESEND_API_KEY?: string
  EMAIL_FROM?: string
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
