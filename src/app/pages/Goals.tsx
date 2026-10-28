import { Check, Plus, Target } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { PageTabs, usePageTab } from '../components/PageTabs'
import { Button, Card, Checkbox, Input, useToast } from '../components/ui'
import { api, useApiMutation, useDecks, useMe } from '../lib/api'
import type { GoalStatus } from '../../shared/types'
import { Tarefas } from './Tarefas'

/** Goal ideas derived from what the student picked: interests and own decks. */
function suggestedGoals(interests: string[], deckTitles: string[], difficulties: string[], taken: string[]): string[] {
  const ideas = [
    ...interests.map((i) => `Criar um baralho de ${i}`),
    ...interests.map((i) => `Dominar 5 cartões de ${i}`),
    ...difficulties.map((s) => `Revisar ${s} por 15 minutos hoje`),
    ...deckTitles.slice(0, 2).map((t) => `Revisar ${t} 3 dias seguidos`),
    'Revisar cartões 5 dias seguidos',
    'Terminar uma sessão no modo Aprender',
    'Bater a sequência de 7 dias',
  ]
  const done = new Set(taken)
  return ideas.filter((idea) => !done.has(idea)).slice(0, 6)
}

const TABS = [
  { value: 'metas', label: '🎯 Metas' },
  { value: 'tarefas', label: '📋 Tarefas' },
]

/** Tira acento e caixa para casar "Matemática" com "matematica". */
const norm = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** A sequência atual de um baralho (dias de estudo seguidos, hoje ou ontem). */
function deckStreak(days: string[]): number {
  const set = new Set(days)
  let cursor = new Date()
  if (!set.has(cursor.toISOString().slice(0, 10))) cursor.setUTCDate(cursor.getUTCDate() - 1)
  let count = 0
  while (set.has(cursor.toISOString().slice(0, 10))) {
    count++
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }
  return count
}

/** Avalia uma meta com dado real. null = meta livre, continua à mão. */
function evaluateGoal(
  title: string,
  status: GoalStatus,
  streak: number,
  deckTitles: string[],
): { progress: string; done: boolean; auto: boolean } | null {
  const text = norm(title)
  const matches = (needle: string) => deckTitles.some((t) => norm(t).includes(needle))

  let match = /bater a sequência de (\d+) dias|revisar cartões (\d+) dias seguidos/.exec(text)
  if (match) {
    const target = Number(match[1] ?? match[2])
    return { progress: `${Math.min(streak, target)}/${target}`, done: streak >= target, auto: true }
  }
  if (text.includes('sessão no modo aprender') || text.includes('sessao no modo aprender')) {
    return { progress: status.learnSessions > 0 ? 'feita' : '0/1', done: status.learnSessions > 0, auto: true }
  }
  match = /criar um baralho de (.+)/.exec(text)
  if (match) {
    const done = matches(match[1].trim())
    return { progress: done ? 'feito' : '0/1', done, auto: true }
  }
  match = /dominar (\d+) cartões de (.+)/.exec(text)
  if (match) {
    const target = Number(match[1])
    const needle = norm(match[2].trim())
    const current = status.decks
      .filter((deck) => norm(`${deck.title} ${deck.interest ?? ''}`).includes(needle))
      .reduce((sum, deck) => sum + deck.mastered, 0)
    return { progress: `${Math.min(current, target)}/${target}`, done: current >= target, auto: true }
  }
  match = /revisar (.+?) por (\d+) minutos hoje/.exec(text)
  if (match) {
    const target = Number(match[2])
    const needle = norm(match[1].trim())
    const current = status.decks
      .filter((deck) => norm(`${deck.title} ${deck.interest ?? ''}`).includes(needle))
      .reduce((sum, deck) => sum + deck.minutesToday, 0)
    return { progress: `${Math.min(current, target)}/${target} min`, done: current >= target, auto: true }
  }
  match = /revisar (.+?) (\d+) dias seguidos/.exec(text)
  if (match) {
    const target = Number(match[2])
    const needle = norm(match[1].trim())
    const current = Math.max(0, ...status.decks.filter((deck) => norm(`${deck.title} ${deck.interest ?? ''}`).includes(needle)).map((deck) => deckStreak(deck.days)))
    return { progress: `${Math.min(current, target)}/${target}`, done: current >= target, auto: true }
  }
  return null
}

/** The goals tab: active goals, completed history and personalised suggestions. */
export function GoalsPage() {
  const { data: me } = useMe()
  const { data } = useDecks()
  const toast = useToast()
  const [draft, setDraft] = useState('')
  const { tab, setTab } = usePageTab(TABS)
  const goals = me?.goals ?? []
  const keys = ['me']
  const add = useApiMutation((title: string) => api('/me/goals', { method: 'POST', json: { title } }), keys, {
    onSuccess: () => {
      setDraft('')
      toast('Meta adicionada')
    },
  })
  const toggle = useApiMutation(
    ({ id, completed }: { id: string; completed: boolean }) => api(`/me/goals/${id}`, { method: 'PATCH', json: { completed } }),
    keys,
  )
  const active = goals.filter((g) => !g.completed)
  const finished = goals.filter((g) => g.completed)
  const suggestions = suggestedGoals(
    me?.interests ?? [],
    (data?.items ?? []).slice(0, 3).map((d) => d.title),
    me?.difficulties ?? [],
    goals.map((g) => g.title),
  )
  const deckTitles = (data?.items ?? []).flatMap((deck) => [deck.title, ...(deck.interest ? [deck.interest] : [])])
  const status = useQuery({ queryKey: ['goalStatus'], queryFn: () => api<GoalStatus>('/study/goals/status'), staleTime: 60_000 })

  // Metas com padrão conhecido se checam sozinhas — uma vez por meta, para
  // não disparar PATCH em loop enquanto a lista se re-renderiza.
  const checked = useRef(new Set<string>())
  const toggleRef = useRef(toggle)
  toggleRef.current = toggle
  const activeKey = active.map((goal) => `${goal.id}:${goal.title}`).join('|')
  useEffect(() => {
    if (!status.data || !me) return
    for (const goal of active) {
      if (goal.completed || checked.current.has(goal.id)) continue
      const evaluation = evaluateGoal(goal.title, status.data, me.streak ?? 0, deckTitles)
      if (evaluation?.done) {
        checked.current.add(goal.id)
        toggleRef.current.mutate({ id: goal.id, completed: true })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.data, me?.streak, activeKey])

  // Tarefas virou um segmento desta página — mesma aba do menu.
  if (tab === 'tarefas') {
    return (
      <div className="mx-auto max-w-[720px]">
        <PageTabs tabs={TABS} value={tab} onChange={setTab} />
        <Tarefas />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[720px]">
      <PageTabs tabs={TABS} value={tab} onChange={setTab} />
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Metas</h1>
      <p className="mt-1 text-[14.5px] text-muted">Pequenos objetivos para manter o estudo em dia — feitos para o seu perfil.</p>

      <Card className="mt-6 p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-[14px] font-semibold">
            <Target className="size-4 text-accent" />
            Em andamento
          </h2>
          {finished.length > 0 && (
            <span className="text-[12.5px] text-faint">
              {finished.length} concluída{finished.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {active.length === 0 && finished.length === 0 && !add.isPending && (
          <p className="mt-3 text-[13.5px] leading-relaxed text-muted">Nenhuma meta ainda — adoque uma sugestão abaixo ou crie a sua.</p>
        )}

        {active.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2">
            {active.map((goal) => {
              const evaluation = status.data ? evaluateGoal(goal.title, status.data, me?.streak ?? 0, deckTitles) : null
              return (
              <li key={goal.id} className="flex items-center gap-3 rounded-tile bg-surface-2 px-3 py-2.5">
                <Checkbox checked={false} onChange={() => toggle.mutate({ id: goal.id, completed: true })} aria-label={`Concluir: ${goal.title}`} />
                <span className="min-w-0 flex-1 text-[13.5px]">
                  {goal.title}
                  {evaluation && (
                    <span className="mt-0.5 block text-[11.5px] font-medium text-accent">se checa sozinha com os seus dados</span>
                  )}
                </span>
                {evaluation && (
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold tabular-nums ${evaluation.done ? 'bg-success-soft text-success' : 'bg-accent-soft text-accent'}`}>
                    {evaluation.progress}
                  </span>
                )}
              </li>
              )
            })}
          </ul>
        )}

        {finished.length > 0 && (
          <ul className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
            {finished.map((goal) => (
              <li key={goal.id} className="flex items-center gap-3 rounded-tile px-3 py-2.5 opacity-60">
                <Checkbox checked readOnly onChange={() => toggle.mutate({ id: goal.id, completed: false })} aria-label={`Reabrir: ${goal.title}`} />
                <span className="min-w-0 flex-1 text-[13.5px] line-through">{goal.title}</span>
                <Check className="size-4 text-success" />
              </li>
            ))}
          </ul>
        )}

        <form
          className="mt-4 flex gap-2 border-t border-line pt-4"
          onSubmit={(e) => {
            e.preventDefault()
            const title = draft.trim()
            if (title) add.mutate(title)
          }}
        >
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Criar uma meta sua…" aria-label="Nova meta" />
          <Button type="submit" variant="primary" disabled={!draft.trim() || add.isPending}>
            <Plus />
            Criar
          </Button>
        </form>
      </Card>

      {suggestions.length > 0 && (
        <Card className="mt-4 p-5">
          <h2 className="text-[14px] font-semibold">Sugestões para você</h2>
          <p className="mt-0.5 text-[12.5px] text-faint">
            Com base nos seus interesses
            {(me?.difficulties?.length ?? 0) > 0 ? ' e nas matérias com dificuldade' : ''}
            {me?.schoolYear ? ' e no seu ano escolar' : typeof me?.schoolLevel === 'string' ? ' e na sua etapa escolar' : ''}.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {suggestions.map((title) => (
              <button
                key={title}
                type="button"
                disabled={add.isPending}
                onClick={() => add.mutate(title)}
                className="inline-flex h-8 items-center gap-1.5 rounded-tile border border-line-strong bg-surface px-3 text-[12.5px] font-medium text-muted transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent"
              >
                <Plus className="size-3.5" />
                {title}
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
