import { Medal } from 'lucide-react'
import { useState } from 'react'

import { Card, Skeleton } from '../components/ui'
import { useRanking } from '../lib/api'
import { cx } from '../lib/cx'

/** Ranking dos últimos 7 dias: turma (nomes reais) ou global (anônimo). */
export function Ranking() {
  const [scope, setScope] = useState<'class' | 'global'>('class')
  const { data, isLoading } = useRanking(scope)

  const entries = data?.entries ?? []
  const podium = entries.slice(0, 3)
  const rest = entries.slice(3)
  const medal = ['🥇', '🥈', '🥉']

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em]">Ranking 🏆</h1>
          <p className="mt-1 text-[14.5px] text-muted">Últimos 7 dias — quem estuda mais fica por cima.</p>
        </div>
        <div className="flex gap-1.5 rounded-control bg-surface-2 p-1">
          {(['class', 'global'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setScope(value)}
              className={cx(
                'h-9 rounded-[10px] px-4 text-[13px] font-medium transition-colors',
                scope === value ? 'bg-surface text-accent shadow-card' : 'text-muted hover:text-ink',
              )}
            >
              {value === 'class' ? 'Minha turma' : 'Global'}
            </button>
          ))}
        </div>
      </div>

      {isLoading && (
        <div className="mt-6 grid gap-3">
          <Skeleton className="h-[120px] rounded-card" />
          <Skeleton className="h-[240px] rounded-card" />
        </div>
      )}

      {!isLoading && entries.length === 0 && (
        <p className="mt-6 rounded-card bg-surface p-5 text-[13.5px] text-muted shadow-card">
          {scope === 'class'
            ? 'Você ainda não está em nenhuma turma — entre com o código em Configurações → Sua turma.'
            : 'Nesta semana ninguém registrou atividade ainda.'}
        </p>
      )}

      {!isLoading && entries.length > 0 && (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {podium.map((entry, i) => (
              <Card
                key={entry.key}
                className={cx('p-4 text-center', entry.you && 'ring-2 ring-accent')}
              >
                <span className="block text-[26px] leading-none" aria-hidden>
                  {medal[i]}
                </span>
                <p className="mt-2 truncate text-[14.5px] font-semibold">{entry.name}</p>
                <p className="mt-1 text-[12.5px] text-muted tabular-nums">
                  {entry.sessions} sessões · {entry.minutes} min · 🔥 {entry.streak}
                </p>
              </Card>
            ))}
          </div>

          <Card className="mt-3 p-0">
            <ul className="divide-y divide-line">
              {rest.map((entry, i) => (
                <li key={entry.key} className={cx('flex items-center gap-3 px-4 py-3', entry.you && 'bg-accent-soft')}>
                  <span className="w-7 shrink-0 text-[13px] font-bold tabular-nums text-faint">{i + 4}</span>
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-[13px] font-bold">
                    {entry.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{entry.name}</span>
                  <span className="shrink-0 text-[12.5px] text-muted tabular-nums">
                    {entry.sessions} sessões · {entry.minutes} min · 🔥 {entry.streak}
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-faint">
            <Medal className="size-3.5" />
            {data?.total ? `${data.total} participantes` : ''} · posicao calculada por sessões, depois sequência.
          </p>
        </>
      )}
    </div>
  )
}
