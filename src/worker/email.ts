import type { Env } from './env'

/** Envio de e-mail transacional pelo Resend (fetch puro, sem SDK).
 *
 *  Só texto que o servidor monta: nenhuma variável de ambiente vira conteúdo,
 *  e a falha nunca propaga — o chamador decide se ignora ou reporta. É o mesmo
 *  caminho do e-mail de autorização de professor (approval.ts), separado para
 *  não mexer no fluxo já testado em produção. */

export type EmailResult = { ok: true; mode: 'email' | 'skipped' } | { ok: false; detail: string }

export async function sendEmail(
  env: Env,
  input: { to: string; subject: string; html: string; text: string },
): Promise<EmailResult> {
  const to = input.to.trim()
  if (!to) return { ok: false, detail: 'sem destinatário' }
  const key = env.RESEND_API_KEY?.trim()
  if (!key) return { ok: false, detail: 'RESEND_API_KEY ausente' }
  const from = env.EMAIL_FROM?.trim() || 'BrainUp <onboarding@resend.dev>'
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: input.subject, html: input.html, text: input.text }),
    })
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300)
      console.error(`email: envio falhou (${response.status}) ${detail}`)
      return { ok: false, detail: `Resend ${response.status}` }
    }
    return { ok: true, mode: 'email' }
  } catch (error) {
    console.error('email: envio falhou', error)
    return { ok: false, detail: String(error) }
  }
}

/** Escapa texto colado dentro de HTML do e-mail. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch)
}
