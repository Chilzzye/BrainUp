import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { ArrowRight, Medal, PenLine, ClipboardList, ListTodo } from 'lucide-react'
import { Link } from 'react-router'

import { AssistantChat } from '../components/AssistantChat'
import { DeckCard } from '../components/DeckCard'
import { Button, Card, Skeleton, useToast } from '../components/ui'
import { api, useApiMutation, useDecks, useMe, useMissions } from '../lib/api'
import { cx } from '../lib/cx'
import { deckTile, graphicStyle, TRACK } from '../lib/hue'
import { startTutorial, tutorialDone } from '../components/Tour'
import { INTERESTS } from '../../shared/types'

/** Missões do dia: progresso vindo do servidor + resgate dos pontos. */
function MissionsCard() {
  const { data } = useMissions()
  const toast = useToast()
  const claim = useApiMutation(
    (missionId: string) => api<{ points: number }>('/study/missions/claim', { method: 'POST', json: { missionId } }),
    ['missions', 'rewards'],
    { onSuccess: (result) => toast(`+${result.points} pontos resgatados!`) },
  )
  if (!data) return null
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[14px] font-semibold">Missões do dia 🚩</h2>
        <span className="text-[12px] text-faint">{data.missions.filter((m) => m.done).length} de {data.missions.length} concluídas</span>
      </div>
      <ul className="mt-3 flex flex-col gap-2.5">
        {data.missions.map((mission) => {
          const pct = mission.target > 0 ? Math.min(100, Math.round((mission.value / mission.target) * 100)) : 0
          return (
            <li key={mission.id} className="flex items-center gap-3">
              <span className={cx('grid size-9 shrink-0 place-items-center rounded-tile text-[16px]', mission.done ? 'bg-success-soft' : 'bg-surface-2')}>
                {mission.emoji}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13.5px] font-medium">
                    {mission.title}
                    {mission.weekly && <span className="ml-1.5 rounded-full bg-accent-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-accent">semanal</span>}
                  </span>
                  <span className="shrink-0 text-[11.5px] tabular-nums text-faint">
                    {mission.value}/{mission.target} · +{mission.points}
                  </span>
                </span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <span className="block h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
                </span>
              </span>
              {mission.done && !mission.claimed && (
                <Button variant="primary" disabled={claim.isPending} onClick={() => claim.mutate(mission.id)}>
                  Resgatar
                </Button>
              )}
              {mission.claimed && <span className="shrink-0 text-[12px] font-semibold text-success">✓ feita</span>}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

/** Atalhos das ferramentas novas, sempre visíveis no Início. */
function QuickLinks() {
  const links = [
    { to: '/simulado', label: 'Simulado', emoji: '📝', icon: ClipboardList },
    { to: '/redacao', label: 'Redação', emoji: '✍️', icon: PenLine },
    { to: '/ranking', label: 'Ranking', emoji: '🏆', icon: Medal },
    { to: '/atividades?secao=tarefas', label: 'Tarefas', emoji: '📋', icon: ListTodo },
  ]
  return (
    <div className="mt-5 flex flex-wrap gap-2">
      {links.map(({ to, label }) => (
        <Link
          key={to}
          to={to}
          className="inline-flex h-10 items-center gap-2 rounded-control bg-surface px-4 text-[13.5px] font-medium shadow-card transition-colors hover:bg-surface-2"
        >
          {label} <span aria-hidden>{label === 'Simulado' ? '📝' : label === 'Redação' ? '✍️' : label === 'Ranking' ? '🏆' : '📋'}</span>
        </Link>
      ))}
    </div>
  )
}

/** Same hash as the Worker's hueFor, so a theme keeps its colour everywhere. */
function hueFor(text: string): number {
  let h = 0
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

/** Evento do Chrome que permite instalar o PWA (não existe no tipo padrão do
 *  TS; o iOS Safari não dispara — lá o caminho continua o menu do navegador). */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** Botão "Instalar app": renderiza só quando o navegador oferece a
 *  instalação, e some depois que o aluno aceita ou recusa (a recusa fica
 *  gravada para não perturar de novo). */
/** Convite ao tour guiado — some quando o tutorial é concluído (evento) ou
 *  quando a pessoa fecha o aviso (localStorage). */
function TutorialCard() {
  const [hidden, setHidden] = useState(() => tutorialDone() || localStorage.getItem('brainup-tutorial-dismissed') === '1')
  useEffect(() => {
    const done = () => setHidden(true)
    window.addEventListener('brainup:tutorial-done', done)
    return () => window.removeEventListener('brainup:tutorial-done', done)
  }, [])
  if (hidden) return null
  return (
    <div className="mt-4 flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-card">
      <span className="text-[20px]" aria-hidden>
        ✨
      </span>
      <span className="min-w-0 flex-1 text-[13px] leading-snug">
        <b className="font-semibold">Novo por aqui?</b> — faça o tour de 1 minuto e veja o que cada aba faz.
      </span>
      <button
        type="button"
        onClick={startTutorial}
        className="inline-flex h-9 shrink-0 items-center rounded-control bg-ink px-3.5 text-[13px] font-medium text-white transition-transform hover:-translate-y-px"
      >
        Começar tour
      </button>
      <button
        type="button"
        aria-label="Fechar aviso"
        onClick={() => {
          localStorage.setItem('brainup-tutorial-dismissed', '1')
          setHidden(true)
        }}
        className="grid size-8 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-surface-2"
      >
        ✕
      </button>
    </div>
  )
}

function InstallApp() {
  const [evt, setEvt] = useState<InstallPromptEvent | null>(null)
  const [hidden, setHidden] = useState(() => localStorage.getItem('brainup-install-dismissed') === '1')
  useEffect(() => {
    if (hidden) return
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setEvt(e as InstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [hidden])
  if (hidden || !evt) return null
  return (
    <div className="mt-4 flex items-center gap-3 rounded-card border border-accent/30 bg-accent-soft px-4 py-3">
      <span className="text-[20px]" aria-hidden>
        📲
      </span>
      <span className="min-w-0 flex-1 text-[13px] leading-snug">
        <b className="font-semibold">Instalar o BrainUp</b> — abre como app no seu celular, sem barra do navegador.
      </span>
      <button
        type="button"
        className="shrink-0 rounded-control bg-accent px-3.5 py-2 text-[13px] font-semibold text-white"
        onClick={async () => {
          await evt.prompt()
          const { outcome } = await evt.userChoice
          if (outcome !== 'accepted') localStorage.setItem('brainup-install-dismissed', '1')
          setEvt(null)
        }}
      >
        Instalar
      </button>
      <button
        type="button"
        aria-label="Dispensar"
        className="shrink-0 text-faint"
        onClick={() => {
          localStorage.setItem('brainup-install-dismissed', '1')
          setHidden(true)
        }}
      >
        ✕
      </button>
    </div>
  )
}

/** The student dashboard: greeting, study plan, resume, assistant and recommendations. */
export function Home() {
  const { data: me } = useMe()
  const { data, isLoading } = useDecks()
  const decks = data?.items ?? []
  const first = me?.user.name?.split(' ')[0]
  const interests = me?.interests ?? []

  const next = decks.find((d) => d.dueCount > 0) ?? decks[0]
  const recommended = decks.filter((d) => d.interest && interests.includes(d.interest))

  const plan = INTERESTS.filter((name) => decks.some((d) => d.interest === name)).map((name) => {
    const items = decks.filter((d) => d.interest === name)
    return {
      name,
      hue: hueFor(name),
      mastery: Math.round(items.reduce((n, d) => n + d.mastery, 0) / items.length),
      count: items.length,
    }
  })

  const due = next?.dueCount ?? 0
  const minutes = next ? Math.max(2, Math.ceil((due || next.cardCount) / 5)) : 0
  const openGoals = me?.goals.filter((g) => !g.completed).length ?? 0

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">
        Olá, {first ?? 'aluno'}! <span aria-hidden>👋</span>
      </h1>
      <p className="mt-1 text-[14.5px] text-muted">Pronto para aprender algo novo hoje?</p>

      <TutorialCard />

      <InstallApp />

      <QuickLinks />

      <div className="mt-3">
        <MissionsCard />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.3fr_1fr]">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">Seu plano de estudos</h2>
            <span className="text-[12.5px] text-faint">{plan.length > 0 ? `${plan.length} ${plan.length === 1 ? 'área' : 'áreas'}` : ''}</span>
          </div>
          {isLoading && (
            <div className="mt-4 flex flex-col gap-3.5">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-10 rounded-tile" />
              ))}
            </div>
          )}
          {!isLoading && plan.length === 0 && (
            <p className="mt-4 text-[13.5px] leading-relaxed text-muted">
              Seu plano aparece aqui quando os baralhos têm um tema.{' '}
              <Link to="/cartoes" className="font-medium text-accent">
                Vá para Cartões
              </Link>{' '}
              e etiquete os seus — ou refaça o chat de boas-vindas.
            </p>
          )}
          <ul className="mt-4 flex flex-col gap-4">
            {plan.map((row) => (
              <li key={row.name}>
                <div className="flex items-center justify-between text-[13.5px]">
                  <span className="font-medium">{row.name}</span>
                  <span className="tabular-nums text-muted">
                    {row.mastery}% <span className="text-[12px] text-faint">· {row.count} {row.count === 1 ? 'baralho' : 'baralhos'}</span>
                  </span>
                </div>
                <span className="mt-1.5 block h-2 overflow-hidden rounded-[4px] bg-line-strong">
                  <motion.span
                    className="hue-graphic block h-full rounded-[4px]"
                    style={graphicStyle(row.hue, TRACK.lineStrong)}
                    initial={{ width: 0 }}
                    animate={{ width: `${row.mastery}%` }}
                    transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </Card>

        {/* Inline background: Card always carries bg-surface, and .bg-surface is
            emitted after .bg-ink in the stylesheet, so the class alone loses and
            the tile turns white — hiding its white text in light mode. */}
        <Card className="flex flex-col gap-4 bg-ink p-5 text-white" style={{ background: 'var(--color-ink)' }}>
          <h2 className="text-[13px] font-medium text-white/60">Continue aprendendo</h2>
          {next ? (
            <>
              <div className="flex items-center gap-4">
                <span
                  className="grid size-12 shrink-0 place-items-center rounded-[15px] text-[18px] font-bold"
                  style={{ ...deckTile(next.hue) }}
                >
                  {next.title[0]?.toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[17px] font-semibold">{next.title}</p>
                  <p className="mt-0.5 text-[13px] text-white/60">
                    {due > 0 ? `${due} cartões para revisar` : `${next.cardCount} cartões`}, cerca de {minutes} minutos
                  </p>
                </div>
              </div>
              <Link
                to={`/decks/${next.id}/learn`}
                className="mt-auto inline-flex h-10 w-fit items-center gap-2 rounded-control bg-white px-4 text-[13.5px] font-medium text-[#15141f] transition-transform hover:-translate-y-0.5"
              >
                Continuar <ArrowRight className="size-4" />
              </Link>
            </>
          ) : (
            <p className="text-[13.5px] text-white/60">Nenhum baralho ainda — crie o primeiro em Cartões.</p>
          )}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <AssistantChat />
        <Card className="flex flex-col p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">Seu perfil</h2>
            <Link to="/settings" className="text-[12.5px] font-medium text-accent">
              Ajustar
            </Link>
          </div>
          <div className="mt-4 flex flex-col gap-3">
            <div>
              <p className="text-[12px] font-medium text-faint">Interesses</p>
              <p className="mt-1 text-[13.5px]">{interests.length > 0 ? interests.join(', ') : 'Nenhum escolhido ainda'}</p>
            </div>
            <div>
              <p className="text-[12px] font-medium text-faint">Dificuldades</p>
              <p className="mt-1 text-[13.5px]">{me?.difficulties?.length ? me.difficulties.join(', ') : 'Nenhuma informada'}</p>
            </div>
            <div>
              <p className="text-[12px] font-medium text-faint">Metas em andamento</p>
              <p className="mt-1 text-[13.5px]">
                {openGoals > 0 ? `${openGoals} em aberto` : 'Nenhuma meta em aberto'}{' '}
                <Link to="/stats?secao=metas" className="font-medium text-accent">
                  Ver metas
                </Link>
              </p>
            </div>
          </div>
        </Card>
      </div>

      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-semibold text-muted">Recomendado para você</h2>
            {interests.length > 0 && <p className="mt-0.5 text-[12.5px] text-faint">No seu perfil: {interests.join(', ')}</p>}
          </div>
          <Link to="/cartoes" className="text-[13px] font-medium text-accent">
            Ver todos os cartões
          </Link>
        </div>
        {isLoading && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-[168px] rounded-card" />
            ))}
          </div>
        )}
        {!isLoading && recommended.length > 0 && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recommended.slice(0, 6).map((d, i) => (
              <DeckCard key={d.id} deck={d} index={i} />
            ))}
          </div>
        )}
        {!isLoading && recommended.length === 0 && decks.length > 0 && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {decks.slice(0, 3).map((d, i) => (
              <DeckCard key={d.id} deck={d} index={i} />
            ))}
          </div>
        )}
        {!isLoading && decks.length === 0 && (
          <p className="mt-3 text-[13.5px] text-muted">
            Seus recomendações aparecem aqui assim que existir pelo menos um baralho.{' '}
            <Link to="/cartoes" className="font-medium text-accent">
              Criar o primeiro
            </Link>
          </p>
        )}
      </section>
    </div>
  )
}
