import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { useEffect, lazy, Suspense, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'

import { THEMES } from '../shared/types'

import { Shell } from './components/Shell'
import { Spinner, ToastProvider } from './components/ui'
import { ApiError, useMe } from './lib/api'
import { rememberAccount } from './lib/accounts'
// Ficam eager as que precisam aparecer INSTANTANEAMENTE: o ramo 401 do Gate
// mostra Privacidade/Baixar/SignIn logo após o /me responder, e é a primeira
// tela de quem chega sem conta — um lazy atrasaria a entrada.
// Onboarding e Teacher* saem sob demanda (a borda externa do App cobre).
import { Baixar } from './pages/Baixar'
import { Demo } from './pages/Demo'
// Landing é a primeira tela de quem chega SEM conta (ramo 401 de /), e o
// SharedDeck é o destino do link /baralho/<token> também sem sessão — as duas
// precisam aparecer junto com o /me responder, sem lazy.
import { Landing } from './pages/Landing'
import { Privacidade } from './pages/Privacidade'
import { SetupNeeded, SignIn } from './pages/SignIn'
import { SharedDeck } from './pages/SharedDeck'
// Termos é pública como a privacidade: quem ainda não entrou precisa ler
// as regras antes de criar conta.
import { Termos } from './pages/Termos'

/** Demais páginas: uma por rota, carregadas na primeira visita.
 *  Sem isto o build junta as 30 num único chunk de 842 kB e o Vite avisa toda
 *  vez que passa de 500 kB — não é só ruído, é o aluno baixando a página do
 *  professor junto com a própria. O import dinâmico é a única fronteira que o
 *  rolldown enxerga para dividir (o codeSplitting já vem ligado). */
const ActivitiesPage = lazy(() => import('./pages/Activities').then((m) => ({ default: m.ActivitiesPage })))
const About = lazy(() => import('./pages/About').then((m) => ({ default: m.About })))
const Deck = lazy(() => import('./pages/Deck').then((m) => ({ default: m.Deck })))
const Familia = lazy(() => import('./pages/Familia').then((m) => ({ default: m.Familia })))
const Flashcards = lazy(() => import('./pages/Flashcards').then((m) => ({ default: m.Flashcards })))
const Gabarito = lazy(() => import('./pages/Gabarito').then((m) => ({ default: m.Gabarito })))
const Review = lazy(() => import('./pages/Review').then((m) => ({ default: m.Review })))
const Help = lazy(() => import('./pages/Help').then((m) => ({ default: m.Help })))
const Home = lazy(() => import('./pages/Home').then((m) => ({ default: m.Home })))
const Learn = lazy(() => import('./pages/Learn').then((m) => ({ default: m.Learn })))
const Library = lazy(() => import('./pages/Library').then((m) => ({ default: m.Library })))
const Match = lazy(() => import('./pages/Match').then((m) => ({ default: m.Match })))
const PlayPage = lazy(() => import('./pages/Play').then((m) => ({ default: m.PlayPage })))
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })))
const StatsPage = lazy(() => import('./pages/Stats').then((m) => ({ default: m.StatsPage })))
const Onboarding = lazy(() => import('./pages/Onboarding').then((m) => ({ default: m.Onboarding })))
const TeacherHome = lazy(() => import('./pages/Teacher').then((m) => ({ default: m.TeacherHome })))
const TeacherClasses = lazy(() => import('./pages/Teacher').then((m) => ({ default: m.TeacherClasses })))
const TeacherPending = lazy(() => import('./pages/Teacher').then((m) => ({ default: m.TeacherPending })))

const client = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } } })

/** Paints the whole app with the student's palette and light/dark mode. */
function useTheme(themeId: string | undefined, appearance: string | undefined) {
  useEffect(() => {
    const theme = THEMES.find((t) => t.id === themeId) ?? THEMES[0]
    const dark = appearance === 'dark'
    const root = document.documentElement
    root.dataset.appearance = dark ? 'dark' : 'light'
    root.style.setProperty('--color-accent', theme.accent)
    root.style.setProperty('--color-accent-deep', theme.accentDeep)
    root.style.setProperty('--shadow-float', `0 20px 60px -24px ${theme.accent}59, 0 0 0 1px ${dark ? 'rgb(255 255 255 / 0.05)' : 'rgb(21 20 31 / 0.04)'}`)
    // The page tint and soft accent follow the palette in light mode only;
    // in dark mode the stylesheet computes them from the accent instead.
    if (dark) {
      root.style.removeProperty('--color-bg')
      root.style.removeProperty('--color-accent-soft')
    } else {
      root.style.setProperty('--color-bg', theme.bg)
      root.style.setProperty('--color-accent-soft', theme.accentSoft)
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f1117' : theme.bg)
  }, [themeId, appearance])
}

/** Acessibilidade (Configurações → Acessibilidade): tamanho do texto,
 *  fonte de leitura fácil e alto contraste — atributos no <html>, como o tema. */
function useAccessibility(textSize: string | undefined, easyRead: boolean | undefined, highContrast: boolean | undefined) {
  useEffect(() => {
    const root = document.documentElement
    root.dataset.textSize = textSize === 'large' || textSize === 'xlarge' ? textSize : 'normal'
    root.dataset.easyRead = easyRead ? '1' : '0'
    root.dataset.contrast = highContrast ? 'high' : 'normal'
  }, [textSize, easyRead, highContrast])
}

/** Abertura com duração mínima: a tela de carregamento fica pelo menos `ms`
 *  contados desde que a página começou a carregar — o download do JS já conta,
 *  então quem tem rede rápida espera só o que falta, e nunca 5s a mais do que
 *  a rede demorou. Vale uma vez por carga da página: a navegação interna não
 *  desmonta o Gate, então trocar de aba não repete a abertura. */
function useIntroMin(ms: number) {
  const [done, setDone] = useState(() => performance.now() >= ms)
  useEffect(() => {
    if (done) return
    const id = setTimeout(() => setDone(true), Math.max(0, ms - performance.now()))
    return () => clearTimeout(id)
  }, [done, ms])
  return done
}

/** Rotas antigas absorvidas por outra página: caem na seção certa mantendo o
 *  restante da query (?tab=, ?subject=…) que o link antigo trazia. */
function ToSection({ to, section }: { to: string; section: string }) {
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  params.delete('secao')
  params.set('secao', section)
  return <Navigate to={`${to}?${params.toString()}`} replace />
}

function Gate() {
  const me = useMe()
  // A tela de abertura fica pelo menos 3s: sem isto, em conexão rápida o /me
  // responde antes do primeiro paint do app e a tela de marca pisca.
  const introDone = useIntroMin(3_000)
  useTheme(me.data?.themeId, me.data?.appearance)
  useAccessibility(me.data?.textSize, me.data?.easyRead, me.data?.highContrast)
  // Remembers this device's accounts for the switcher panel (display only).
  useEffect(() => {
    const data = me.data
    if (data?.capabilities.auth === 'freebuff' && data.user.sub) {
      rememberAccount({ sub: data.user.sub, name: data.user.name, email: data.user.email, picture: data.user.picture })
    }
  }, [me.data])
  // Abertura do app: mesma tela do #splash do index.html (cor de marca, símbolo,
  // nome) para não piscar branco entre o JS carregar e o /me responder — e que
  // permanece o tempo mínimo mesmo quando os dados chegam antes disso.
  if (me.isLoading || !introDone) return <BootScreen />
  // A política de privacidade é pública: quem ainda não entrou precisa conseguir
  // ler antes de criar conta.
  if (me.error instanceof ApiError && me.error.status === 401) {
    const path = window.location.pathname
    // Privacidade e download do app são públicas: quem ainda não entrou
    // precisa conseguir ler e baixar sem criar conta.
    if (path === '/privacidade') return <Privacidade standalone />
    if (path === '/termos') return <Termos standalone />
    if (path === '/baixar') return <Baixar standalone />
    // Amostra sem conta: quem veio do SignIn experimenta a atividade antes
    // de criar conta — mesma regra das outras telas públicas.
    if (path === '/demo') return <Demo standalone />
    // Baralho por link público: quem abre sem ter conta vê o baralho direto.
    if (path.startsWith('/baralho/')) return <SharedDeck standalone />
    // A landing é a porta de / para quem ainda não entrou; o login ganha a
    // rota própria /entrar — quem chega por link antigo ou profundidade cai
    // no SignIn como antes.
    if (path === '/') return <Landing />
    if (path === '/entrar') return <SignIn />
    return <SignIn />
  }
  // Um erro de rede chega como Error comum ("Failed to fetch") — texto cru de
  // máquina não vai para a tela de quem abriu o app.
  if (me.error) {
    const message =
      me.error instanceof ApiError ? me.error.message : 'Não conseguimos carregar seus dados. Verifique sua conexão e tente de novo.'
    return <SetupNeeded message={message} />
  }
  // The welcome chat runs once, before the main interface.
  if (!me.data?.onboarded) return <Onboarding />
  // Conta de professor criada e ainda esperando a autorização por e-mail:
  // a tela de espera substitui o app inteiro até o link ser usado.
  if (me.data.role === 'teacher' && me.data.teacherPending) return <TeacherPending />
  // The monitor's calm mode turns off decorative movement app-wide.
  const isTeacher = me.data.role === 'teacher'
  const isFamily = me.data.role === 'family'
  return (
    <MotionConfig reducedMotion={me.data?.calm ? 'always' : 'user'}>
      <Routes>
        <Route element={<Shell />}>
          {isFamily ? (
            <>
              {/* Área do responsável: um espaço à parte, como o do professor.
                  Os alunos entram pelo código que cada um gera na aba Família. */}
              <Route index element={<Navigate to="/familia" replace />} />
              <Route path="familia" element={<Familia />} />
              {/* A fila de revisão é coisa do aluno. */}
              <Route path="revisar" element={<Navigate to="/familia" replace />} />
            </>
          ) : isTeacher ? (
            <>
              {/* Área do professor: um site à parte — só painel e turmas. */}
              <Route index element={<TeacherHome />} />
              <Route path="professor" element={<TeacherHome />} />
              <Route path="professor/turmas" element={<TeacherClasses />} />
              <Route path="settings" element={<Settings />} />
              <Route path="ajuda" element={<Help />} />
              <Route path="sobre" element={<About />} />
              {/* Todo o resto do app (cartões, atividades, simulado, família…
                  é área do aluno) cai no catch-all "*" lá embaixo, que já manda
                  para "/" — repetir aqui cada caminho só duplicava a entrada. */}
            </>
          ) : (
            <>
              <Route index element={<Home />} />
              <Route path="cartoes" element={<Library />} />
              <Route path="atividades" element={<ActivitiesPage />} />
              <Route path="decks/:id" element={<Deck />} />
              <Route path="stats" element={<StatsPage />} />
              {/* Mapa de progresso por tópico: virou seção de Atividades. */}
              <Route path="trilha" element={<ToSection to="/atividades" section="trilha" />} />
              {/* Correção por foto do cartão de resposta. */}
              <Route path="gabarito" element={<Gabarito />} />
              {/* Boletim da semana para o responsável acompanhar. */}
              <Route path="familia" element={<Familia />} />
              {/* Fila única: cartões vencidos de todos os baralhos. */}
              <Route path="revisar" element={<Review />} />
              <Route path="brincar" element={<PlayPage />} />
              <Route path="pratica" element={<ToSection to="/atividades" section="pratica" />} />
              {/* Abas antigas viram seções das páginas que as absorveram. */}
              <Route path="simulado" element={<Navigate to="/atividades?secao=pratica" replace />} />
              <Route path="redacao" element={<Navigate to="/atividades?secao=pratica&tab=redacao" replace />} />
              <Route path="ranking" element={<Navigate to="/stats?secao=conquistas&tab=ranking" replace />} />
              <Route path="tarefas" element={<Navigate to="/atividades?secao=tarefas" replace />} />
              <Route path="livros" element={<Navigate to="/cartoes?tab=livros" replace />} />
              <Route path="metas" element={<ToSection to="/stats" section="metas" />} />
              <Route path="conquistas" element={<ToSection to="/stats" section="conquistas" />} />
              {/* O painel do professor é área separada: aluno não entra. */}
              <Route path="professor/*" element={<Navigate to="/" replace />} />
            </>
          )}
          <Route path="settings" element={<Settings />} />
          <Route path="sobre" element={<About />} />
          <Route path="ajuda" element={<Help />} />
          {/* Aberta em qualquer papel (e fora do login, no ramo 401 acima). */}
          <Route path="privacidade" element={<Privacidade />} />
          <Route path="termos" element={<Termos />} />
          {/* Download do app de desktop, também pública. */}
          <Route path="baixar" element={<Baixar />} />
          {/* Amostra sem conta — pública nos dois sentidos. */}
          <Route path="demo" element={<Demo />} />
          {/* Baralho por link público, também para quem já tem sessão. */}
          <Route path="baralho/:token" element={<SharedDeck />} />
          {/* Quem já entrou não volta para a tela de login. */}
          <Route path="entrar" element={<Navigate to="/" replace />} />
        </Route>
        {!isTeacher && !isFamily && (
          <>
            <Route path="decks/:id/flashcards" element={<Flashcards />} />
            <Route path="decks/:id/learn" element={<Learn />} />
            <Route path="decks/:id/match" element={<Match />} />
          </>
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </MotionConfig>
  )
}

/** Faíscas da tela de abertura (só no desktop, como no #splash do HTML). */
const SPARKS = [
  { left: '10%', top: '14%', size: 13, delay: '0s' },
  { left: '22%', top: '33%', size: 8, delay: '0.9s' },
  { left: '34%', top: '9%', size: 9, delay: '1.6s' },
  { left: '53%', top: '6%', size: 7, delay: '0.4s' },
  { left: '66%', top: '19%', size: 12, delay: '1.2s' },
  { left: '78%', top: '9%', size: 8, delay: '2s' },
  { left: '88%', top: '27%', size: 10, delay: '0.6s' },
  { left: '15%', top: '56%', size: 7, delay: '1.9s' },
  { left: '85%', top: '58%', size: 9, delay: '1.4s' },
]

/** Tela de abertura — espelho do `#splash` do index.html (mesmo halo,
 *  slogan, flutuação do símbolo e pontos pulsando: a animação continua de um
 *  lado para o outro sem piscar). Celular azul um pouco mais claro; no
 *  desktop, gradiente + faíscas e logo maior. Keyframes no styles.css. */
function BootScreen() {
  return (
    <div
      role="status"
      aria-label="Carregando BrainUp"
      className="relative grid min-h-screen place-content-center justify-items-center gap-3.5 overflow-hidden bg-[#0f63d9] font-sans text-white [background-image:radial-gradient(circle_at_50%_36%,rgba(255,255,255,0.18),rgba(15,99,217,0)_60%)] md:pb-[10vh] md:[background-image:radial-gradient(circle_at_50%_34%,rgba(255,255,255,0.22),rgba(255,255,255,0)_55%),linear-gradient(180deg,#4d9ef8_0%,#1a6ade_58%,#125bcf_100%)]"
    >
      <span className="pointer-events-none absolute inset-0 hidden md:block" aria-hidden="true">
        {SPARKS.map((spark) => (
          <i
            key={`${spark.left}-${spark.top}`}
            className="absolute bg-white opacity-40 [animation:sparkle_2.8s_ease-in-out_infinite] [clip-path:polygon(50%_0%,61%_39%,100%_50%,61%_61%,50%_100%,39%_61%,0%_50%,39%_39%)] motion-reduce:[animation:none]"
            style={{ left: spark.left, top: spark.top, width: spark.size, height: spark.size, animationDelay: spark.delay }}
          />
        ))}
      </span>
      <img
        src="/splash-symbol.png"
        alt=""
        width={112}
        height={112}
        className="size-28 [animation:splash-float_3.6s_ease-in-out_infinite] [filter:drop-shadow(0_10px_24px_rgba(0,0,0,0.18))] motion-reduce:[animation:none] md:size-[148px]"
      />
      <strong className="-mt-2 text-[22px] font-bold tracking-[-0.01em] md:-mt-5 md:text-[26px]">BrainUp</strong>
      <span className="-mt-1 max-w-[340px] text-center text-[10.5px] font-medium uppercase leading-relaxed tracking-[0.15em] text-white/75 [text-wrap:balance]">
        Aprender do seu jeito, evoluir de verdade
      </span>
      <span className="mt-0.5 flex gap-1.5" aria-hidden="true">
        <i className="size-1.5 rounded-full bg-white opacity-70 [animation:splash-dot_1.1s_ease-in-out_infinite] motion-reduce:[animation:none]" />
        <i className="size-1.5 rounded-full bg-white opacity-70 [animation:splash-dot_1.1s_ease-in-out_infinite] [animation-delay:0.15s] motion-reduce:[animation:none]" />
        <i className="size-1.5 rounded-full bg-white opacity-70 [animation:splash-dot_1.1s_ease-in-out_infinite] [animation-delay:0.3s] motion-reduce:[animation:none]" />
      </span>
    </div>
  )
}

export function App() {
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <BrowserRouter>
          {/* Borda de segurança para as três rotas que ficam FORA do Shell
              (flashcards/learn/match). As do Shell têm a borda dentro dele,
              para que a troca de rota não piqual o menu lateral junto. */}
          <Suspense fallback={<div className="grid min-h-screen place-items-center"><Spinner /></div>}>
            <Gate />
          </Suspense>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  )
}
