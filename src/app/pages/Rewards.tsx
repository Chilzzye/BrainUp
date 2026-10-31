import { Check, Lock, ShoppingBag, Star } from 'lucide-react'

import { AVATARS, THEMES } from '../../shared/types'
import { PageTabs, usePageTab } from '../components/PageTabs'
import { Button, Card, Skeleton, useToast } from '../components/ui'
import { api, useApiMutation, useMe, useRewards } from '../lib/api'
import { cx } from '../lib/cx'
import { Ranking } from './Ranking'

/** Conquistas → loja de pontos: milestones that pay points, and what to buy. */
const TABS = [
  { value: 'conquistas', label: '🏆 Conquistas' },
  { value: 'ranking', label: '📊 Ranking' },
]

export function RewardsPage() {
  const { data, isLoading } = useRewards()
  const { data: me } = useMe()
  const toast = useToast()
  const { tab, setTab } = usePageTab(TABS)

  const equip = useApiMutation((itemId: string) => api<{ avatar: string }>('/rewards/equip', { method: 'POST', json: { itemId } }), ['rewards'], {
    onSuccess: () => toast('Avatar atualizado'),
  })
  const pickTheme = useApiMutation((themeId: string) => api<{ themeId: string }>('/me/theme', { method: 'PUT', json: { themeId } }), ['me'], {
    onSuccess: () => toast('Tema aplicado'),
  })
  const buy = useApiMutation(
    (input: { itemId: string; kind: 'theme' | 'avatar' | 'shield' }) => api<{ points: number }>('/rewards/buy', { method: 'POST', json: { itemId: input.itemId } }),
    ['rewards', 'me'],
    {
      onSuccess: (result, input) => {
        toast(`Comprado — restam ${result.points} pontos`)
        // Bought things are applied right away (the shield needs no equip).
        if (input.kind === 'theme') pickTheme.mutate(input.itemId)
        else if (input.kind === 'avatar') equip.mutate(input.itemId)
      },
    },
  )

  // O Ranking virou um segmento desta página — mesma aba do menu.
  if (tab === 'ranking') {
    return (
      <div>
        <PageTabs tabs={TABS} value={tab} onChange={setTab} />
        <Ranking />
      </div>
    )
  }

  if (isLoading || !data) {
    return (
      <div>
        <PageTabs tabs={TABS} value={tab} onChange={setTab} />
        <Skeleton className="h-9 w-56" />
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[140px] rounded-card" />
          ))}
        </div>
      </div>
    )
  }

  const owned = new Set(data.items.filter((item) => item.owned).map((item) => item.id))
  const shield = data.items.find((item) => item.id === 'streak-shield')
  const doneCount = data.achievements.filter((a) => a.done).length
  const premiumThemes = THEMES.filter((theme) => (theme.price ?? 0) > 0)

  return (
    <div>
      <PageTabs tabs={TABS} value={tab} onChange={setTab} />
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Conquistas</h1>
      <p className="mt-1 text-[14.5px] text-muted">Estude, cumpra metas e desafios para ganhar pontos — e troque por temas e avatares na loja.</p>

      <Card className="mt-6 flex items-center gap-4 p-5">
        <span className="grid size-14 shrink-0 place-items-center rounded-tile bg-warning-soft text-warning">
          <Star className="size-7 fill-current" />
        </span>
        <div className="min-w-0">
          <p className="text-[28px] font-bold tracking-tight tabular-nums">
            {data.points} <span className="text-[14px] font-medium text-muted">{data.points === 1 ? 'ponto' : 'pontos'}</span>
          </p>
          <p className="mt-0.5 text-[13px] text-muted">
            {data.earned} ganhos · {data.spent} gastos · {doneCount} de {data.achievements.length} conquistas
          </p>
        </div>
      </Card>

      <h2 className="mt-8 text-[17px] font-semibold tracking-tight">Suas conquistas</h2>
      <p className="mt-1 text-[13.5px] text-muted">Cada conquista paga uma vez — os pontos entram sozinhos quando você chega nela.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.achievements.map((a) => {
          const pct = a.target > 0 ? Math.min(100, Math.round((a.value / a.target) * 100)) : 0
          return (
            <div key={a.id} className={cx('rounded-card bg-surface p-4 shadow-card', a.done && 'ring-1 ring-success/40')}>
              <div className="flex items-start gap-3">
                <span className={cx('grid size-10 shrink-0 place-items-center rounded-tile text-[19px]', a.done ? 'bg-success-soft' : 'bg-surface-2')}>
                  {a.emoji}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">{a.title}</p>
                  <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{a.description}</p>
                </div>
                <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[11.5px] font-semibold text-accent">+{a.points}</span>
              </div>
              <div className="mt-3">
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11.5px]">
                  <span className="tabular-nums text-faint">
                    {a.value} de {a.target}
                  </span>
                  {a.done && (
                    <span className="inline-flex items-center gap-1 font-semibold text-success">
                      <Check className="size-3.5" />
                      Conquistada
                    </span>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <h2 className="mt-8 text-[17px] font-semibold tracking-tight">Loja de pontos</h2>
      <p className="mt-1 text-[13.5px] text-muted">Temas e avatares que destravam com os seus pontos — uma vez comprados, são seus.</p>

      {shield && (
        <div className="mt-3 flex items-center gap-3 rounded-card bg-surface p-4 shadow-card">
          <span className="grid size-11 shrink-0 place-items-center rounded-tile bg-accent-soft text-[22px]" aria-hidden>
            🛡️
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold">{shield.name}</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-muted">Segura a sua sequência: com o escudo, um dia sem estudar não zera a sua sequência.</p>
          </div>
          {shield.owned ? (
            <span className="shrink-0 rounded-control bg-success-soft px-3 py-2 text-[12.5px] font-semibold text-success">Adquirido</span>
          ) : (
            <Button
              variant="primary"
              disabled={shield.price > data.points || buy.isPending}
              onClick={() => buy.mutate({ itemId: shield.id, kind: 'shield' })}
            >
              <ShoppingBag className="size-4" />
              {shield.price > data.points ? `Faltam ${shield.price - data.points} pts` : `Comprar por ${shield.price} pts`}
            </Button>
          )}
        </div>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {premiumThemes.map((theme) => {
          const price = theme.price ?? 0
          const has = owned.has(theme.id)
          const active = me?.themeId === theme.id
          const missing = price - data.points
          return (
            <div key={theme.id} className="rounded-card bg-surface p-4 shadow-card">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-tile text-[13px] font-bold text-white" style={{ background: theme.accent }}>
                  A
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-[14px] font-semibold">
                    {theme.name}
                    {!has && <Lock className="size-3.5 shrink-0 text-warning" />}
                  </p>
                  <span className="mt-1 flex gap-1" aria-hidden>
                    <span className="size-2.5 rounded-full" style={{ background: theme.accentSoft }} />
                    <span className="size-2.5 rounded-full" style={{ background: theme.accent }} />
                    <span className="size-2.5 rounded-full" style={{ background: theme.accentDeep }} />
                  </span>
                </div>
              </div>
              <div className="mt-3">
                {has ? (
                  <Button variant={active ? 'secondary' : 'primary'} disabled={active || pickTheme.isPending} onClick={() => pickTheme.mutate(theme.id)}>
                    {active ? 'Em uso' : 'Usar'}
                  </Button>
                ) : (
                  <Button variant="primary" disabled={missing > 0 || buy.isPending} onClick={() => buy.mutate({ itemId: theme.id, kind: 'theme' })}>
                    <ShoppingBag className="size-4" />
                    {missing > 0 ? `Faltam ${missing} pts` : `Comprar por ${price} pts`}
                  </Button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <h3 className="mt-6 text-[14px] font-semibold text-muted">Avatares</h3>
      {/* 2 colunas no celular: com 3, a célula de 103px não cabe o botão
          "Faltam N pts" (115px) e a linha estourava 4px a tela. */}
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {AVATARS.map((avatar) => {
          const price = avatar.price
          const has = price === 0 || owned.has(avatar.id)
          const active = data.avatar === avatar.id
          const missing = price - data.points
          return (
            <div key={avatar.id} className={cx('rounded-card bg-surface p-3 text-center shadow-card', active && 'ring-2 ring-accent')}>
              <span className="block text-[30px] leading-none" aria-hidden>
                {avatar.emoji}
              </span>
              <p className="mt-2 truncate text-[12.5px] font-medium">{avatar.name}</p>
              <div className="mt-2">
                {has ? (
                  <Button variant={active ? 'secondary' : 'primary'} disabled={active || equip.isPending} onClick={() => equip.mutate(avatar.id)}>
                    {active ? 'Em uso' : 'Usar'}
                  </Button>
                ) : (
                  <Button variant="primary" disabled={missing > 0 || buy.isPending} onClick={() => buy.mutate({ itemId: avatar.id, kind: 'avatar' })}>
                    {missing > 0 ? `Faltam ${missing} pts` : `${price} pts`}
                  </Button>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <p className="mt-3 text-[12.5px] text-faint">
        {data.avatar
          ? 'Seu avatar aparece ao lado da sua foto no menu lateral e no topo do celular.'
          : 'Escolha um avatar para ele aparecer ao lado da sua foto no menu lateral e no topo do celular.'}
      </p>
    </div>
  )
}
