import { X } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useState } from 'react'

import { cx } from '../lib/cx'

/** Tutorial guiado: seis passos curtos com o destaque na navegação de verdade.
 *  Começa com `startTutorial()` (botão na Home e na Ajuda); ao concluir, grava
 *  o localStorage e some o cartão "Novo por aqui" via evento `brainup:tutorial-done`.
 *  Os alvos são os `data-tour` do Shell — sem eles (papel ou tela estreita, onde
 *  a barra muda) o card aparece centralizado e o passo continua legível. */

const DONE_KEY = 'brainup.tutorial'

export function startTutorial() {
  window.dispatchEvent(new CustomEvent('brainup:tutorial'))
}

export function tutorialDone() {
  return localStorage.getItem(DONE_KEY) === '1'
}

type Step = { target: string; title: string; body: string }

const STEPS: Step[] = [
  {
    target: 'nav-/',
    title: 'Início — seu painel do dia',
    body: 'Aqui ficam as missões do dia, que valem pontos, o plano de estudos com o % de cada área e o baralho para continuar de onde você parou. Quando não souber por onde começar, comece por aqui.',
  },
  {
    target: 'nav-/cartoes',
    title: 'Cartões — sua biblioteca',
    body: 'Aqui ficam os seus baralhos de estudo. Crie um do zero, colando um CSV ou uma planilha, ou deixe a IA gerar as perguntas — cada baralho tem a sua cor.',
  },
  {
    target: 'nav-/atividades',
    title: 'Atividades — prática e tarefas',
    body: 'Aqui ficam a Trilha do seu ano, a Prática com os seus erros e as tarefas enviadas pelo professor — tudo organizado em abas.',
  },
  {
    target: 'nav-/brincar',
    title: 'Brincar — fixe jogando',
    body: 'Jogos de memória e de associação feitos com os seus próprios baralhos — parece descanso, mas é uma revisão do conteúdo.',
  },
  {
    target: 'nav-/stats',
    title: 'Progresso — sua evolução',
    body: 'Veja as estatísticas por baralho, as metas da semana e as conquistas: os pontos que você ganha desbloqueiam temas e avatares na loja.',
  },
  {
    target: 'nav-/settings',
    title: 'Configurações — do seu jeito',
    body: 'Ajuste aqui o tema, o modo claro/escuro, o tamanho do texto, a leitura fácil, os dados do responsável, o backup e o aplicativo para celular e computador. O perfil também se ajusta por aqui.',
  },
]

/** Abre o tour de qualquer lugar: `startTutorial()` no onClick do botão. */
export function TutorialTour() {
  const [step, setStep] = useState(-1)
  const [rect, setRect] = useState<DOMRect | null>(null)

  useEffect(() => {
    const open = () => setStep(0)
    window.addEventListener('brainup:tutorial', open)
    return () => window.removeEventListener('brainup:tutorial', open)
  }, [])

  useEffect(() => {
    if (step < 0) return
    const measure = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${STEPS[step].target}"]`)
      setRect(el ? el.getBoundingClientRect() : null)
    }
    measure()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStep(-1)
    }
    window.addEventListener('resize', measure)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('keydown', onKey)
    }
  }, [step])

  if (step < 0) return null
  const current = STEPS[step]
  const last = step === STEPS.length - 1

  const finish = () => {
    localStorage.setItem(DONE_KEY, '1')
    window.dispatchEvent(new CustomEvent('brainup:tutorial-done'))
    setStep(-1)
  }

  // Spotlight: folga de8px em volta do alvo; alvo na barra lateral fica o card
  // à direita, qualquer outro embaixo — sempre clampado na viewport.
  const PAD = 8
  const CARD_W = 340
  const CARD_H = 250
  const spot = rect
    ? { left: rect.left - PAD, top: rect.top - PAD, right: rect.right + PAD, bottom: rect.bottom + PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }
    : null
  const beside = spot !== null && spot.left < 320
  const cardLeft = spot
    ? beside
      ? Math.min(spot.right + 16, window.innerWidth - CARD_W - 16)
      : Math.min(Math.max(spot.left, 16), window.innerWidth - CARD_W - 16)
    : Math.max((window.innerWidth - CARD_W) / 2, 16)
  const cardTop = spot
    ? Math.min(Math.max(beside ? spot.top : spot.bottom + 14, 16), window.innerHeight - CARD_H - 16)
    : Math.max((window.innerHeight - CARD_H) / 2, 16)

  return (
    <div className="fixed inset-0 z-[90]">
      {/* Véu + recorte: a sombra gigante faz o buraco; o card fica por cima. */}
      {spot ? (
        <div
          className="pointer-events-none fixed rounded-[14px] transition-all duration-300"
          style={{ left: spot.left, top: spot.top, width: spot.width, height: spot.height, boxShadow: '0 0 0 100vmax rgb(9 11 19 / 0.72)' }}
        />
      ) : (
        <div className="pointer-events-none fixed inset-0" style={{ background: 'rgb(9 11 19 / 0.72)' }} />
      )}

      <motion.div
        className="fixed w-[340px] rounded-card bg-surface p-5 shadow-dialog"
        style={{ left: cardLeft, top: cardTop }}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold tabular-nums text-faint">
            Passo {step + 1} de {STEPS.length}
          </span>
          <button
            type="button"
            aria-label="Fechar tutorial"
            onClick={() => setStep(-1)}
            className="grid size-7 place-items-center rounded-full text-muted transition-colors hover:bg-surface-2"
          >
            <X className="size-4" />
          </button>
        </div>
        <h3 className="mt-2 text-[15.5px] font-semibold tracking-tight">{current.title}</h3>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{current.body}</p>
        <div className="mt-4 flex items-center justify-between">
          <div className="flex gap-1.5" aria-hidden>
            {STEPS.map((s, i) => (
              <span key={s.target} className={cx('size-1.5 rounded-full transition-colors', i === step ? 'bg-accent' : 'bg-line-strong')} />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              disabled={step === 0}
              className="inline-flex h-9 items-center rounded-control border border-line-strong px-3.5 text-[13px] font-medium transition-colors hover:bg-surface-2 disabled:pointer-events-none disabled:opacity-40"
            >
              Anterior
            </button>
            <button
              type="button"
              onClick={() => (last ? finish() : setStep((s) => s + 1))}
              className="inline-flex h-9 items-center rounded-control bg-ink px-3.5 text-[13px] font-medium text-white transition-transform hover:-translate-y-px"
            >
              {last ? 'Concluir' : 'Próximo'}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
