const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const compact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 })

export const money = (value: number) => currency.format(value)
export const moneyCompact = (value: number) => compact.format(value)

export function relativeTime(ts: number, now = Date.now()): string {
  const diff = now - ts
  const minutes = Math.round(diff / 60_000)
  if (Math.abs(minutes) < 1) return 'agora mesmo'
  if (Math.abs(minutes) < 60) return minutes > 0 ? `há ${minutes} min` : `em ${-minutes} min`
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return hours > 0 ? `há ${hours} h` : `em ${-hours} h`
  const days = Math.round(hours / 24)
  if (Math.abs(days) < 7) {
    if (days === 1) return 'há 1 dia'
    if (days === -1) return 'em 1 dia'
    return days > 0 ? `há ${days} dias` : `em ${-days} dias`
  }
  return new Date(ts).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })
}

export function shortDate(value: number | string | null | undefined): string {
  if (!value) return ''
  const date = typeof value === 'string' ? new Date(`${value}T00:00:00`) : new Date(value)
  return date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })
}

export function longDate(value: number | string | null | undefined): string {
  if (!value) return ''
  const date = typeof value === 'string' ? new Date(`${value}T00:00:00`) : new Date(value)
  return date.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

export function dueLabel(dueAt: number | null): { label: string; tone: 'danger' | 'warning' | 'muted' } {
  if (!dueAt) return { label: 'Sem data', tone: 'muted' }
  const now = Date.now()
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const dayEnd = start.getTime() + 86_400_000
  if (dueAt < now) return { label: 'Atrasado', tone: 'danger' }
  if (dueAt < dayEnd) return { label: 'Hoje', tone: 'warning' }
  if (dueAt < dayEnd + 86_400_000) return { label: 'Amanhã', tone: 'muted' }
  return { label: shortDate(dueAt), tone: 'muted' }
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export const toDateInput = (ts: number | null) => (ts ? new Date(ts - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10) : '')
export const fromDateInput = (value: string) => (value ? new Date(`${value}T09:00:00`).getTime() : null)
