import type { Env } from './env'

/** Autorização de conta de professor.
 *
 *  Enquanto `TEACHER_APPROVAL_EMAIL` existir, criar conta de professor passa a
 *  pedir autorização por e-mail: o pedido é enviado para o endereço configurado
 *  com um link de aprovação, e o painel só abre quando esse link é usado.
 *  Sem a variável, o comportamento é o antigo (conta de professor imediata).
 */

export function approvalEnabled(env: Env): boolean {
  return Boolean(env.TEACHER_APPROVAL_EMAIL?.trim())
}

export function approvalReady(env: Env): boolean {
  return approvalEnabled(env) && Boolean(env.RESEND_API_KEY?.trim())
}

/** Token de uso único para o link do e-mail (32 bytes aleatórios em hex). */
export function approvalToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function approvalUrl(env: Env, request: Request, token: string): string {
  const origin = env.APP_ORIGIN ?? new URL(request.url).origin
  return `${origin}/api/teacher/approve?token=${token}`
}

// Quanto uma mesma conta pode disparar pedido: 1 e-mail a cada 15 minutos e
// no máximo 5 por dia (janela móvel de 24h). Sem isso, qualquer pessoa logada
// repetiria o pedido à vontade e encheria a caixa de entrada do aprovador.
export const SEND_COOLDOWN_MS = 15 * 60_000
export const SEND_DAILY_LIMIT = 5
export const SEND_WINDOW_MS = 24 * 60 * 60_000

export type RateResult = { ok: true } | { ok: false; waitMs: number; limit: 'cooldown' | 'daily' }

/** Confere se a conta ainda pode pedir agora: resfriamento e teto diário. */
export async function approvalRateCheck(db: D1Database, owner: string, at = Date.now()): Promise<RateResult> {
  const rows = await db
    .prepare('SELECT sent_at FROM approval_sends WHERE owner_sub = ? AND sent_at > ? ORDER BY sent_at DESC')
    .bind(owner, at - SEND_WINDOW_MS)
    .all<{ sent_at: number }>()
  const sent = (rows.results ?? []).map((row) => Number(row.sent_at))
  const last = sent[0] ?? 0
  if (last > 0 && at - last < SEND_COOLDOWN_MS) return { ok: false, waitMs: SEND_COOLDOWN_MS - (at - last), limit: 'cooldown' }
  if (sent.length >= SEND_DAILY_LIMIT) {
    const oldest = sent[sent.length - 1] ?? at
    return { ok: false, waitMs: Math.max(1, oldest + SEND_WINDOW_MS - at), limit: 'daily' }
  }
  return { ok: true }
}

/** Registra um envio aceito (envio falho não conta) e descarta o histórico
 *  que saiu da janela de 24h. */
export async function approvalRateRecord(db: D1Database, owner: string, at = Date.now()): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM approval_sends WHERE sent_at <= ?').bind(at - SEND_WINDOW_MS),
    db.prepare('INSERT INTO approval_sends (owner_sub, sent_at) VALUES (?, ?)').bind(owner, at),
  ])
}

export type SendResult = { ok: true; mode: 'email' | 'development' } | { ok: false; mode: 'missing_key' | 'failed'; detail: string }

/** Envia o pedido de autorização para o administrador.
 *
 *  - com RESEND_API_KEY: chama a API do Resend (fetch puro, sem SDK);
 *  - sem chave rodando em desenvolvimento (origem de loopback): joga o link no
 *    log do servidor para conseguir testar o fluxo inteiro sem conta de e-mail;
 *  - sem chave em produção: recusa, para o pedido nunca ficar preso em silêncio.
 */
export async function sendApproval(env: Env, request: Request, token: string, requester: { name: string; email: string | null; registry: string; school: string }): Promise<SendResult> {
  const to = env.TEACHER_APPROVAL_EMAIL?.trim()
  if (!to) return { ok: true, mode: 'development' }

  const url = approvalUrl(env, request, token)
  const key = env.RESEND_API_KEY?.trim()

  if (!key) {
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname)
    if (loopback) {
      console.log(`[aprovação] pedido de conta de professor de ${requester.name} — link: ${url}`)
      return { ok: true, mode: 'development' }
    }
    return { ok: false, mode: 'missing_key', detail: 'RESEND_API_KEY ausente' }
  }

  const from = env.EMAIL_FROM?.trim() || `BrainUp <${to}>`
  const subject = 'Autorize a criação de uma conta de professor na BrainUp'
  const html = `
  <div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.5;color:#1c1c22;max-width:520px">
    <p><strong>${escapeHtml(requester.name || 'Alguém')}</strong> (${escapeHtml(requester.email ?? 'e-mail não informado')})
    pediu para criar uma <strong>conta de professor</strong> na BrainUp.</p>
    <p>Registro funcional informado: ${escapeHtml(requester.registry)}<br />
    Escola: ${escapeHtml(requester.school)}</p>
    <p>Se foi você, abra o link abaixo para liberar o painel da turma:</p>
    <p><a href="${url}" style="display:inline-block;background:#2b6cff;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Autorizar conta de professor</a></p>
    <p style="color:#6b6b76;font-size:13px">Se não foi você, ignore este e-mail — nada será liberado.
    O link funciona uma única vez.</p>
  </div>`

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        html,
        text: `${requester.name} (${requester.email}) pediu para criar uma conta de professor na BrainUp.\nRegistro: ${requester.registry}\nEscola: ${requester.school}\n\nAutorize aqui: ${url}\n\nSe não foi você, ignore este e-mail.`,
      }),
    })
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300)
      console.error(`approval: envio falhou (${response.status}) ${detail}`)
      return { ok: false, mode: 'failed', detail: `Resend ${response.status}` }
    }
    return { ok: true, mode: 'email' }
  } catch (error) {
    console.error('approval: envio falhou', error)
    return { ok: false, mode: 'failed', detail: String(error) }
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch)
}

/** Página simples devolvida ao clicar no link do e-mail. */
export function approvalPage(title: string, lines: string[], action?: { href: string; label: string }): string {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f7fb;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#1c1c22}
  main{max-width:460px;margin:16px;padding:32px;background:#fff;border-radius:18px;box-shadow:0 8px 30px rgba(20,24,40,.10);text-align:center}
  h1{font-size:22px;margin:0 0 12px}
  p{font-size:14.5px;line-height:1.6;color:#4b4f5c;margin:0 0 12px}
  a.btn{display:inline-block;margin-top:8px;padding:12px 22px;border-radius:12px;background:#2b6cff;color:#fff;text-decoration:none;font-weight:600}
</style></head>
<body><main><h1>${escapeHtml(title)}</h1>${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}${
    action ? `<a class="btn" href="${escapeHtml(action.href)}">${escapeHtml(action.label)}</a>` : ''
  }</main></body></html>`
}
