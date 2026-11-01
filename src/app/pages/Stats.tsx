import { motion } from 'motion/react'
import { Check, Flame } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'

import { PageTabs } from '../components/PageTabs'
import { Card, Skeleton } from '../components/ui'
import { GoalsPage } from './Goals'
import { RewardsPage } from './Rewards'
import { useMe, useStats } from '../lib/api'
import { cx } from '../lib/cx'
import { relativeTime } from '../lib/format'
import { graphicStyle, TRACK } from '../lib/hue'
import { EXTRA_TITLE, MODE_LABEL } from '../../shared/types'

const GAME_LABEL: Record<string, string> = { memory: 'Memória', sequence: 'Sequência', shapes: 'Cores e formas', columns: 'Colunas' }
const SOURCE_LABEL: Record<string, string> = { emojis: 'Emojis', terms: 'Termos e significados', topic: 'Assunto à escolha' }
const contentLabel = (source: string, topic: string) => (source === 'topic' && topic ? topic : SOURCE_LABEL[source] ?? source)

/** Progresso é uma página só com as três abas antigas do menu — o resumo de
 *  números, as Metas e as Conquistas. O seletor mora em `?secao=` para não
 *  brigar com os `?tab=` internos de cada seção (tarefas, ranking…), e trocar
 *  de seção limpa a aba interna da anterior. */
const SECTIONS = [
  { value: 'resumo', label: '📊 Resumo' },
  { value: 'metas', label: '🎯 Metas' },
  { value: 'conquistas', label: '🏆 Conquistas' },
]

export function StatsPage() {
  const [search, setSearch] = useSearchParams()
  const raw = search.get('secao')
  const section = raw && SECTIONS.some((item) => item.value === raw) ? raw : SECTIONS[0].value
  const setSection = (value: string) =>
    setSearch(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('tab')
        if (value === SECTIONS[0].value) next.delete('secao')
        else next.set('secao', value)
        return next
      },
      { replace: true },
    )
  return (
    <div>
      <PageTabs tabs={SECTIONS} value={section} onChange={setSection} />
      {section === 'metas' ? <GoalsPage /> : section === 'conquistas' ? <RewardsPage /> : <StatsBody />}
    </div>
  )
}

/** O resumo de números (a aba "Resumo" de cima). */
function StatsBody() {
  const { data, isLoading } = useStats()
  const { data: me } = useMe()

  if (isLoading || !data) {
    return (
      <div className="grid gap-3 sm:grid-cols-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-[104px] rounded-card" />
        ))}
      </div>
    )
  }

  const kpis = [
    { label: 'Sequência atual', value: `${data.streak}`, unit: data.streak === 1 ? 'dia' : 'dias', icon: <Flame className="size-4 text-warning" /> },
    { label: 'Maior sequência', value: `${data.longestStreak}`, unit: 'dias' },
    { label: 'Cartões dominados', value: `${data.cardsMastered}`, unit: `de ${data.cardsTotal}` },
    { label: 'Tempo estudado', value: `${data.minutes}`, unit: 'minutos' },
    {
      label: 'Desafios concluídos',
      value: `${data.activities.challenges}`,
      unit:
        data.activities.total > 0
          ? `${data.activities.correct} de ${data.activities.total} acertos`
          : data.activities.challenges === 1
            ? 'desafio'
            : 'desafios',
    },
  ]

  const weeks: typeof data.days[] = []
  for (let i = 0; i < data.days.length; i += 7) weeks.push(data.days.slice(i, i + 7))
  const maxSessions = Math.max(1, ...data.days.map((d) => d.sessions))
  const accuracyDays = data.days.slice(-28)
  const today = new Date().toLocaleDateString('en-CA')
  const formatDay = (day: string) => (day === today ? 'Hoje' : new Date(`${day}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }))
  const goals = me?.goals ?? []
  const completedGoals = goals.filter((g) => g.completed)
  // Challenges and extra activities (Associar/Ordenar/Classificar) in one list.
  const activityRows = [
    ...data.activityHistory.map((a) => ({ day: a.day, type: 'Desafio diário', correct: a.correct, total: a.total, subjects: a.subjects, key: `c-${a.day}` })),
    ...data.extraHistory.map((e) => ({ day: e.day, type: EXTRA_TITLE[e.kind], correct: e.correct, total: e.total, subjects: e.subject ? [e.subject] : [], key: `e-${e.day}-${e.kind}` })),
  ]
    .sort((a, b) => (a.day === b.day ? 0 : a.day < b.day ? 1 : -1))
    .slice(0, 7)
  const activitiesDone = data.activities.challenges + data.activities.extras

  // Semana vs semana: os últimos 7 dias contra os 7 anteriores.
  const summarize = (week: typeof data.days) => {
    const dias = week.filter((d) => d.sessions > 0 || d.activityAccuracy !== null).length
    const minutos = week.reduce((sum, d) => sum + d.minutes, 0)
    const accs = week.map((d) => d.accuracy ?? d.activityAccuracy).filter((a): a is number => a !== null)
    return { dias, minutos, acertos: accs.length ? Math.round(accs.reduce((a, b) => a + b, 0) / accs.length) : null }
  }
  const prevWeek = summarize(data.days.slice(-14, -7))
  const lastWeek = summarize(data.days.slice(-7))
  const weekRows: { label: string; prev: number | null; now: number | null; unit: string }[] = [
    { label: 'Dias de estudo', prev: prevWeek.dias, now: lastWeek.dias, unit: '' },
    { label: 'Minutos estudados', prev: prevWeek.minutos, now: lastWeek.minutos, unit: ' min' },
    { label: 'Acerto médio', prev: prevWeek.acertos, now: lastWeek.acertos, unit: '%' },
  ]

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Progresso</h1>
      <p className="mt-1 text-[14.5px] text-muted">
        {data.sessions} sessões de estudo até agora
        {data.activities.challenges > 0
          ? ` · ${data.activities.challenges} ${data.activities.challenges === 1 ? 'desafio concluído' : 'desafios concluídos'}`
          : ''}
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {kpis.map((k) => (
          <Card key={k.label} className="flex h-[104px] flex-col justify-between p-4">
            <p className="flex items-center gap-1.5 text-[13px] text-muted">
              {k.icon}
              {k.label}
            </p>
            <p className="text-[26px] font-bold tracking-tight tabular-nums">
              {k.value} <span className="text-[13px] font-medium text-faint">{k.unit}</span>
            </p>
          </Card>
        ))}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">Atividade</h2>
            <span className="text-[12.5px] text-faint">Últimas 12 semanas</span>
          </div>
          <div className="mt-4 grid grid-flow-col grid-rows-7 gap-1.5" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
            {weeks.map((week, wi) =>
              week.map((day, di) => (
                <motion.span
                  key={day.date}
                  title={`${day.date}: ${day.sessions} ${day.sessions === 1 ? 'sessão' : 'sessões'}${day.activityAccuracy !== null ? ` · desafio ${day.activityAccuracy}%` : ''}`}
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: (wi * 7 + di) * 0.006 }}
                  className="aspect-square rounded-[5px]"
                  style={{
                    background:
                      day.sessions === 0 && day.activityAccuracy === null
                        ? 'var(--color-surface-2)'
                        : day.sessions === 0
                          ? 'color-mix(in srgb, var(--color-accent) 45%, white)'
                          : `color-mix(in srgb, var(--color-accent) ${35 + (day.sessions / maxSessions) * 65}%, white)`,
                  }}
                />
              )),
            )}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">Precisão</h2>
            <span className="text-[12.5px] text-faint">Últimas 4 semanas</span>
          </div>
          <div className="mt-4 flex h-[128px] items-end gap-1">
            {accuracyDays.map((d) => {
              // A day can be a study day without sessions: the daily challenge counts.
              const acc = d.accuracy ?? d.activityAccuracy
              return (
                <div key={d.date} className="flex h-full flex-1 flex-col justify-end" title={acc === null ? d.date : `${d.date}: ${acc}%`}>
                  <motion.div
                    initial={{ height: 0 }}
                    animate={{ height: `${acc ?? 4}%` }}
                    transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                    className={cx('rounded-[4px]', acc === null ? 'bg-surface-2' : acc >= 80 ? 'bg-success' : acc >= 50 ? 'bg-warning' : 'bg-danger')}
                  />
                </div>
              )
            })}
          </div>
        </Card>
      </div>

      <Card className="mt-3 p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-semibold">Semana vs semana</h2>
          <span className="text-[12.5px] text-faint">Últimos 14 dias</span>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {weekRows.map((row) => {
            const delta = row.prev === null || row.now === null ? null : row.now - row.prev
            return (
              <div key={row.label} className="rounded-tile bg-surface-2 p-3">
                <p className="text-[11.5px] text-faint">{row.label}</p>
                <p className="mt-1 text-[20px] font-bold tabular-nums">
                  {row.now ?? '—'}
                  {row.now !== null && <span className="text-[11.5px] font-medium text-faint">{row.unit}</span>}
                </p>
                <p
                  className={cx(
                    'mt-0.5 text-[12px] font-medium',
                    delta === null || delta === 0 ? 'text-faint' : delta > 0 ? 'text-success' : 'text-danger',
                  )}
                >
                  {delta === null
                    ? 'Sem dado na semana anterior'
                    : delta === 0
                      ? `Igual à semana anterior (${row.prev}${row.unit})`
                      : `${delta > 0 ? '▲ +' : '▼ '}${delta}${row.unit} vs. semana anterior (${row.prev}${row.unit})`}
                </p>
              </div>
            )
          })}
        </div>
      </Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        {/* Atividades: every challenge AND extra activity, newest first, with its type. */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">Atividades</h2>
            <span className="text-[12.5px] text-faint">{activitiesDone} no total</span>
          </div>
          {activityRows.length === 0 && (
            <p className="mt-3 text-[13px] leading-relaxed text-muted">Os desafios e as atividades extras (Associar, Ordenar, Classificar) aparecem aqui, com data, tipo, acerto e matéria.</p>
          )}
          <ul className="mt-3 flex flex-col gap-2">
            {activityRows.map((a) => {
              const pct = a.total > 0 ? Math.round((a.correct / a.total) * 100) : 0
              return (
                <li key={a.key} className="rounded-tile bg-surface-2 px-3 py-2.5">
                  <div className="flex items-center gap-2 text-[13px]">
                    <span className={cx('size-2 shrink-0 rounded-full', pct >= 80 ? 'bg-success' : pct >= 50 ? 'bg-warning' : 'bg-danger')} />
                    <span className="font-medium">{formatDay(a.day)}</span>
                    <span className="ml-auto tabular-nums text-muted">{a.correct} de {a.total}</span>
                    <span className="w-10 text-right tabular-nums text-faint">{pct}%</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-white">{a.type}</span>
                    {a.subjects.map((subject) => (
                      <span key={subject} className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                        {subject}
                      </span>
                    ))}
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>

        {/* Metas cumpridas: the full history of completed goals. */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">Metas cumpridas</h2>
            <span className="text-[12.5px] text-faint">{completedGoals.length} de {goals.length}</span>
          </div>
          {completedGoals.length === 0 && (
            <p className="mt-3 text-[13px] leading-relaxed text-muted">Nenhuma meta cumprida ainda — crie metas na aba Metas e marque quando concluir.</p>
          )}
          {completedGoals.length > 0 && (
            <ul className="mt-3 flex flex-col">
              {completedGoals.slice(0, 10).map((goal) => (
                <li key={goal.id} className="flex items-center gap-2.5 border-b border-line py-2 text-[13.5px] last:border-b-0">
                  <Check className="size-4 shrink-0 text-success" />
                  <span className="min-w-0 flex-1 truncate">{goal.title}</span>
                </li>
              ))}
            </ul>
          )}
          {completedGoals.length > 10 && (
            <p className="mt-2 text-[12.5px] text-faint">e mais {completedGoals.length - 10} concluída{completedGoals.length - 10 === 1 ? '' : 's'}</p>
          )}
        </Card>

        {/* Brincar: rounds by game, contents/subjects used, longest sequence. */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">Brincar</h2>
            <span className="text-[12.5px] text-faint">{data.play.rounds} {data.play.rounds === 1 ? 'rodada' : 'rodadas'}</span>
          </div>
          {data.play.rounds === 0 && (
            <p className="mt-3 text-[13px] leading-relaxed text-muted">As partidas da aba Brincar aparecem aqui: o jogo, o conteúdo/assunto usado e a sua maior sequência.</p>
          )}
          {data.play.rounds > 0 && (
            <>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {([['memory', 'Memória'], ['sequence', 'Sequência'], ['shapes', 'Formas'], ['columns', 'Colunas']] as const).map(([id, label]) => (
                  <div key={id} className="rounded-tile bg-surface-2 p-2.5 text-center">
                    <p className="truncate text-[11.5px] text-faint">{label}</p>
                    <p className="mt-0.5 text-[18px] font-bold tabular-nums">{data.play.byGame[id]}</p>
                  </div>
                ))}
              </div>
              {data.play.bestSequence > 1 && (
                <p className="mt-2.5 text-[12.5px] text-muted">
                  Maior sequência acertada: <span className="font-semibold text-fg">{data.play.bestSequence} passos</span>
                </p>
              )}
              {data.play.contents.length > 0 && (
                <ul className="mt-3 flex flex-col gap-1.5">
                  {data.play.contents.slice(0, 4).map((content) => (
                    <li key={`${content.source}-${content.topic}`} className="flex items-center gap-2 text-[13px]">
                      <span className="min-w-0 flex-1 truncate text-muted">{contentLabel(content.source, content.topic)}</span>
                      <span className="tabular-nums text-faint">{content.plays}×</span>
                    </li>
                  ))}
                </ul>
              )}
              <ul className="mt-3 flex flex-col gap-1.5 border-t border-line pt-2.5">
                {data.play.recent.slice(0, 4).map((play, i) => (
                  <li key={`${play.day}-${play.game}-${i}`} className="flex items-center gap-2 text-[12.5px]">
                    <span className="shrink-0 font-medium">{GAME_LABEL[play.game] ?? play.game}</span>
                    {play.source || play.topic ? (
                      <span className="min-w-0 flex-1 truncate text-muted">· {contentLabel(play.source, play.topic)}</span>
                    ) : (
                      <span className="flex-1" />
                    )}
                    <span className="tabular-nums text-faint">{play.plays}×</span>
                    <span className="w-14 text-right text-faint">{formatDay(play.day)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-[14px] font-semibold">Baralhos</h2>
          <ul className="mt-4 flex flex-col gap-3.5">
            {data.decks.map((d) => (
              <li key={d.id}>
                <Link to={`/decks/${d.id}`} className="grid grid-cols-[1fr_auto] items-center gap-3 text-[13.5px]">
                  <span className="truncate font-medium">{d.title}</span>
                  <span className="tabular-nums text-muted">{d.mastery}%</span>
                  <span className="col-span-2 h-2 overflow-hidden rounded-[4px] bg-surface-2">
                    <motion.span className="hue-graphic block h-full rounded-[4px]" style={graphicStyle(d.hue, TRACK.surface2)} initial={{ width: 0 }} animate={{ width: `${d.mastery}%` }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <h2 className="text-[14px] font-semibold">Sessões recentes</h2>
          <ul className="mt-2 divide-y divide-line">
            {data.recent.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2.5 text-[13.5px]">
                <span className={cx('round size-2 shrink-0 rounded-full', s.accuracy >= 80 ? 'bg-success' : s.accuracy >= 50 ? 'bg-warning' : 'bg-danger')} />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{s.deckTitle ?? 'Baralho'}</span>
                  <span className="text-muted"> em {MODE_LABEL[s.mode]}</span>
                </span>
                <span className="tabular-nums text-muted">{s.accuracy}%</span>
                <span className="w-16 text-right tabular-nums text-faint">{relativeTime(s.createdAt)}</span>
              </li>
            ))}
            {data.recent.length === 0 && <li className="py-6 text-center text-[13px] text-muted">Nenhuma sessão ainda</li>}
          </ul>
        </Card>
      </div>
    </div>
  )
}
