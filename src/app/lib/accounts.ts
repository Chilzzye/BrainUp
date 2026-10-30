/** Accounts used on this device, for the "Trocar de conta" panel (Roblox-style).
 *
 *  Display only: profile fields to render the list — never tokens, cookies or
 *  passwords (the Freebuff login is always re-done on the server side).
 *  Capped so the list cannot grow without bound.
 *
 *  Onde a lista mora:
 *  - **App de desktop (Electron):** no processo principal, em
 *    `userData/accounts.json`, lida por esta ponte. Cada conta do app vive na
 *    SUA partição do Electron (cookies isolados), então um `localStorage` só
 *    enxergaria a conta da janela atual — daí a lista ficar fora do site.
 *    Neste caso trocar de conta NÃO pede login de novo: a sessão de cada uma
 *    está salva na partição dela.
 *  - **Navegador:** `localStorage`, como sempre. */

export interface KnownAccount {
  sub: string
  name?: string
  email?: string
  picture?: string
  lastUsed: number
}

/** Ponte exposta por `app/preload.js`. Só existe dentro do app. */
interface BrainupBridge {
  isApp: true
  state(): { current?: string | null; accounts?: KnownAccount[] }
  report(account: { sub: string; name?: string; email?: string; picture?: string }): Promise<unknown>
  switchTo(sub: string): Promise<unknown>
  startAdd(): Promise<unknown>
  forget(sub: string): Promise<unknown>
}

declare global {
  interface Window {
    brainup?: BrainupBridge
  }
}

const STORAGE_KEY = 'brainup.accounts'
const MAX_ACCOUNTS = 6

const clean = (value: unknown, max: number): string | undefined => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined)

const bridge = (): BrainupBridge | undefined => (typeof window === 'undefined' ? undefined : window.brainup)

/** True quando roda dentro do app de desktop (aí as contas são salvas lá). */
export function isNativeApp(): boolean {
  return Boolean(bridge())
}

export function listAccounts(): KnownAccount[] {
  const app = bridge()
  if (app) {
    try {
      return app.state()?.accounts ?? []
    } catch {
      return []
    }
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is KnownAccount => Boolean(item) && typeof (item as KnownAccount).sub === 'string')
      .slice(0, MAX_ACCOUNTS)
  } catch {
    return []
  }
}

/** Adds/refreshes the signed-in account (most recent first). */
export function rememberAccount(account: { sub: string; name?: string; email?: string; picture?: string }): void {
  const sub = clean(account.sub, 128)
  if (!sub) return
  const entry: KnownAccount = {
    sub,
    name: clean(account.name, 80),
    email: clean(account.email, 120),
    picture: clean(account.picture, 512),
    lastUsed: Date.now(),
  }

  const app = bridge()
  if (app) {
    // No app quem grava é o processo principal (junto com a partição da conta).
    void app.report({ sub: entry.sub, name: entry.name, email: entry.email, picture: entry.picture }).catch(() => {})
    return
  }

  try {
    const others = listAccounts().filter((item) => item.sub !== sub)
    localStorage.setItem(STORAGE_KEY, JSON.stringify([entry, ...others].slice(0, MAX_ACCOUNTS)))
  } catch {
    /* private mode: the panel simply starts empty */
  }
}

/** Drops an account from the list (it stays signed out only after Sair).
 *  No app, esquecer também apaga a sessão guardada na partição da conta. */
export function forgetAccount(sub: string): void {
  const app = bridge()
  if (app) {
    void app.forget(sub).catch(() => {})
    return
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(listAccounts().filter((item) => item.sub !== sub)))
  } catch {
    /* ignore */
  }
}

/** Troca para uma conta já salva. No app a janela muda de partição (sem login);
 *  no navegador devolve `undefined` e quem chama cai no link de login. */
export function switchToAccount(sub: string): Promise<unknown> | undefined {
  return bridge()?.switchTo(sub)
}

/** Abre o caminho para entrar com uma conta NOVA, em partição limpa. */
export function addAccount(): Promise<unknown> | undefined {
  return bridge()?.startAdd()
}
