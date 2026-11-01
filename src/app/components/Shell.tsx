import { ChartColumn, CircleHelp, Ellipsis, Flame, Gamepad2, HeartHandshake, House, Layers, ListChecks, Settings, School, Star, Users } from 'lucide-react'
import { Suspense, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'

import { AVATARS, BRAND } from '../../shared/types'
import { useMe, useRewards } from '../lib/api'
import { cx } from '../lib/cx'
import { Avatar, Dialog, Spinner } from './ui'
import { TutorialTour } from './Tour'

export function Logo({ className }: { className?: string }) {
  return (
    <Link to="/" className={cx('inline-flex items-center gap-2.5 text-[16px] font-semibold tracking-tight', className)}>
      <img src="/logo.png" alt="" width={32} height={32} className="size-8 rounded-[11px] object-cover" />
      {BRAND}
    </Link>
  )
}

const navItems = [
  { to: '/', label: 'Início', icon: House, end: true },
  { to: '/cartoes', label: 'Cartões', icon: Layers, end: false },
  { to: '/atividades', label: 'Atividades', icon: ListChecks, end: false },
  { to: '/brincar', label: 'Brincar', icon: Gamepad2, end: false },
  { to: '/stats', label: 'Progresso', icon: ChartColumn, end: false },
  { to: '/familia', label: 'Família', icon: HeartHandshake, end: false },
  { to: '/ajuda', label: 'Ajuda', icon: CircleHelp, end: false },
  { to: '/settings', label: 'Configurações', icon: Settings, end: false },
] as const

/** Navegação do professor: o painel é um site à parte — sem abas de estudo. */
const teacherNavItems = [
  { to: '/professor', label: 'Painel', icon: Users, end: true },
  { to: '/professor/turmas', label: 'Turmas', icon: School, end: false },
  { to: '/ajuda', label: 'Ajuda', icon: CircleHelp, end: false },
  { to: '/settings', label: 'Configurações', icon: Settings, end: false },
] as const

/** Navegação do responsável: só o acompanhamento do aluno conectado. */
const familyNavItems = [
  { to: '/familia', label: 'Acompanhamento', icon: HeartHandshake, end: true },
  { to: '/ajuda', label: 'Ajuda', icon: CircleHelp, end: false },
  { to: '/settings', label: 'Configurações', icon: Settings, end: false },
] as const

/** Fixed tabs on the mobile bar; every other tab lives in the "Mais" sheet. */

export function Shell() {
  const { data: me } = useMe()
  const { data: rewards } = useRewards()
  const items = me?.role === 'teacher' ? teacherNavItems : me?.role === 'family' ? familyNavItems : navItems
  const primaryNav = items.slice(0, 4)
  const secondaryNav = items.slice(4)
  // Só o aluno tem o que esconder na barra; professor (4) e responsável (3)
  // cabem todos fixos e nem ganham o botão "Mais".
  const hasMore = secondaryNav.length > 0
  const avatarEmoji = AVATARS.find((a) => a.id === rewards?.avatar)?.emoji
  const [moreOpen, setMoreOpen] = useState(false)
  const { pathname } = useLocation()
  const moreActive = secondaryNav.some(({ to }) => pathname.startsWith(to))
  const link = 'inline-flex h-10 items-center gap-2.5 rounded-control px-3 text-[14px] font-medium transition-colors'
  const bottomLink = 'flex h-12 flex-col items-center justify-center gap-0.5 rounded-control text-[11.5px] font-medium'

  return (
    <div className="min-h-screen">
      {/* Sidebar (desktop), styled after the tablet mockup. */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[236px] flex-col bg-[#0d1526] p-4 lg:flex">
        <Link to="/" className="inline-flex items-center gap-2.5 rounded-control px-2 py-1 text-[16px] font-semibold tracking-tight text-white">
          <img src="/logo.png" alt="" width={32} height={32} className="size-8 rounded-[11px] object-cover" />
          {BRAND}
        </Link>
        <nav className="mt-7 flex flex-col gap-1">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              data-tour={`nav-${to}`}
              className={({ isActive }) => cx(link, isActive ? 'bg-white/10 text-white' : 'text-white/55 hover:bg-white/5 hover:text-white')}
            >
              <Icon className="size-4" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto">
          {me && me.streak > 0 && (
            <Link to="/stats" className="mb-2 inline-flex h-8 items-center gap-1.5 rounded-tile bg-white/5 px-3 text-[12.5px] font-semibold text-warning">
              <Flame className="size-3.5" />
              {me.streak} {me.streak === 1 ? 'dia' : 'dias'}
            </Link>
          )}
          {rewards && (
            <Link to="/stats?secao=conquistas" className="mb-2 inline-flex h-8 items-center gap-1.5 rounded-tile bg-white/5 px-3 text-[12.5px] font-semibold text-[#f5c542]">
              <Star className="size-3.5 fill-current" />
              {rewards.points} {rewards.points === 1 ? 'ponto' : 'pontos'}
            </Link>
          )}
          <NavLink to="/settings" className={({ isActive }) => cx('flex items-center gap-2.5 rounded-control px-2 py-2 transition-colors', isActive ? 'bg-white/10' : 'hover:bg-white/5')}>
            <span className="shrink-0">
              {me && <Avatar name={me.user.name ?? me.user.email ?? 'Você'} hue={205} src={me.user.picture} size={34} />}
            </span>
            {avatarEmoji && (
              <span className="grid size-[26px] shrink-0 place-items-center rounded-full bg-white/10 text-[13px] leading-none ring-1 ring-white/15" title="Seu avatar de conquistas">
                {avatarEmoji}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-medium text-white">{me?.user.name ?? me?.user.email ?? 'Você'}</span>
              <span className="block text-[11.5px] text-white/45">Seu perfil</span>
            </span>
          </NavLink>
        </div>
      </aside>

      {/* Top bar (mobile/tablet). */}
      <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-xl lg:hidden">
        <div className="flex h-16 items-center justify-between px-5 sm:px-8">
          <Logo />
          <div className="flex items-center gap-2">
            {me && me.streak > 0 && (
              <Link to="/stats" className="inline-flex h-9 items-center gap-1.5 rounded-control bg-warning-soft px-3 text-[13.5px] font-semibold text-warning">
                <Flame className="size-4" />
                {me.streak}
              </Link>
            )}
            {rewards && (
              <Link to="/stats?secao=conquistas" className="inline-flex h-9 items-center gap-1.5 rounded-control bg-accent-soft px-3 text-[13.5px] font-semibold text-accent">
                <Star className="size-4 fill-current" />
                {rewards.points}
              </Link>
            )}
            <NavLink to="/settings" className="flex items-center gap-1">
              {me && <Avatar name={me.user.name ?? me.user.email ?? 'Você'} hue={205} src={me.user.picture} size={32} />}
              {avatarEmoji && (
                <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-surface text-[12px] leading-none shadow-card" title="Seu avatar de conquistas">
                  {avatarEmoji}
                </span>
              )}
            </NavLink>
          </div>
        </div>
      </header>

      <div className="lg:pl-[236px]">
        <main className="mx-auto max-w-[1120px] px-5 py-8 pb-24 sm:px-8 sm:py-10 lg:pb-10">
          {/* As páginas são lazy: o spinner fica SÓ no conteúdo, o menu continua
              de pé — sem isto a troca de rota mostraria a tela inteira em branco. */}
          <Suspense fallback={<div className="grid min-h-[50vh] place-items-center"><Spinner /></div>}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      {/* Bottom nav (mobile/tablet): 4 fixed tabs + "Mais", whose sheet opens upward. */}
      <nav
        className={cx(
          'fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-bg/90 p-1.5 backdrop-blur-xl lg:hidden',
          hasMore ? 'grid-cols-5' : items.length >= 4 ? 'grid-cols-4' : 'grid-cols-3',
        )}
      >
        {primaryNav.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} data-tour={`nav-${to}`} className={({ isActive }) => cx(bottomLink, isActive ? 'bg-surface text-accent shadow-card' : 'text-muted')}>
            <Icon className="size-4" />
            {/* w-full: sem ele o span vira max-content na coluna do flex e o
                truncate nunca corta — o label vaza para fora da célula e a
                tela corta o começo ("Acompanhamento" → "companhamento"). */}
            <span className="w-full truncate text-center">{label}</span>
          </NavLink>
        ))}
        {hasMore && (
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
            className={cx(bottomLink, moreActive ? 'bg-surface text-accent shadow-card' : 'text-muted')}
          >
            <Ellipsis className="size-4" />
            <span>Mais</span>
          </button>
        )}
      </nav>

      {/* Tutorial guiado — montado no Shell para funcionar de qualquer aba. */}
      <TutorialTour />

      {/* Só o que NÃO está fixo na barra: repetir aqui os itens já visíveis é
          o que fazia o menu parecer uma lista interminável. */}
      {hasMore && (
        <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title="Mais abas" width={560}>
          <div className="grid grid-cols-2 gap-1.5 landscape:grid-cols-3">
            {secondaryNav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMoreOpen(false)}
              className={({ isActive }) =>
                cx(
                  'flex h-12 items-center gap-2.5 rounded-tile px-3 text-[13.5px] font-medium transition-colors',
                  isActive ? 'bg-accent text-white' : 'bg-surface-2 text-muted hover:text-fg',
                )
              }
            >
              <Icon className="size-4 shrink-0" />
              <span className="min-w-0 truncate">{label}</span>
            </NavLink>
            ))}
          </div>
        </Dialog>
      )}
    </div>
  )
}

/** Full-screen frame for study modes: a slim header with a way out.
 *  `hideExit` some o "Sair" quando o corpo da tela já oferece a mesma saída —
 *  dois botões para o mesmo lugar na mesma tela é repetição (fim da sessão e
 *  os estados da revisão). O espaço fica reservado para o título não pular. */
export function StudyFrame({
  title,
  progress,
  onExit,
  children,
  right,
  hideExit,
}: {
  title: string
  progress?: number
  onExit: () => void
  children: React.ReactNode
  right?: React.ReactNode
  hideExit?: boolean
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 bg-bg/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[920px] items-center gap-4 px-5 sm:px-8">
          {hideExit ? (
            <span aria-hidden className="block min-w-[64px]" />
          ) : (
            <button type="button" onClick={onExit} className="inline-flex h-9 items-center rounded-control px-3 text-[14px] font-medium text-muted transition-colors hover:bg-surface hover:text-fg">
              Sair
            </button>
          )}
          <p className="min-w-0 flex-1 truncate text-center text-[14px] font-medium">{title}</p>
          <div className="flex min-w-[64px] justify-end">{right}</div>
        </div>
        {progress !== undefined && (
          <div className="mx-auto h-1 max-w-[920px] px-5 sm:px-8">
            <div className="h-full overflow-hidden rounded-[2px] bg-raised">
              <div className="h-full rounded-[2px] bg-accent transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        )}
      </header>
      <main className="mx-auto flex w-full max-w-[920px] flex-1 flex-col px-5 py-8 sm:px-8">{children}</main>
    </div>
  )
}
