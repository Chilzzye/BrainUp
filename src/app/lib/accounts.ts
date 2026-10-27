/** Accounts used on this device, for the "Trocar de conta" panel (Roblox-style).
 *
 *  Display only: profile fields to render the list — never tokens, cookies or
 *  passwords (the Freebuff login is always re-done on the server side).
 *  Capped so the list cannot grow without bound. */

export interface KnownAccount {
  sub: string
  name?: string
  email?: string
  picture?: string
  lastUsed: number
}

const STORAGE_KEY = 'brainup.accounts'
const MAX_ACCOUNTS = 6

const clean = (value: unknown, max: number): string | undefined => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined)

export function listAccounts(): KnownAccount[] {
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
  try {
    const others = listAccounts().filter((item) => item.sub !== sub)
    localStorage.setItem(STORAGE_KEY, JSON.stringify([entry, ...others].slice(0, MAX_ACCOUNTS)))
  } catch {
    /* private mode: the panel simply starts empty */
  }
}

/** Drops an account from the list (it stays signed out only after Sair). */
export function forgetAccount(sub: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(listAccounts().filter((item) => item.sub !== sub)))
  } catch {
    /* ignore */
  }
}
