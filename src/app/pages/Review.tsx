import { AnimatePresence, motion } from 'motion/react'
import { Check, RotateCcw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'

import { StudyFrame } from '../components/Shell'
import { Button, Spinner } from '../components/ui'
import { api, recordSession, useInvalidate } from '../lib/api'
import { cx } from '../lib/cx'
import type { ReviewCard, SessionResult } from '../../shared/types'

/** Resposta com o baralho de origem — a sessão é gravada por baralho no fim,
 *  então cada um continua com o próprio domínio e a própria repetição. */
type Answered = SessionResult & { deckId: string }

/**
 * Fila única de revisão: cartões vencidos de TODOS os baralhos, do mais
 * atrasado para o menos (os nunca vistos vêm por último). O aluno não precisa
 * escolher baralho — é o "por onde eu começo?" resolvido.
 */
export function Review() {
  const navigate = useNavigate()
  const invalidate = useInvalidate()
  const { data, isLoading } = useQuery({
    queryKey: ['review'],
    queryFn: () => api<{ items: ReviewCard[] }>('/study/review'),
    staleTime: 15_000,
  })

  const [index, setIndex] = useState(0)
  const cards = data?.items ?? []
  const [flipped, setFlipped] = useState(false)
  const [direction, setDirection] = useState<1 | -1>(1)
  const [answers, setAnswers] = useState<Answered[]>([])
  const [startedAt, setStartedAt] = useState(Date.now())
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  const card: ReviewCard | undefined = cards[index]
  const done = Boolean(data) && index >= cards.length
  const known = answers.filter((a) => a.correct).length

  function answer(correct: boolean) {
    // Trava durante a troca de cartão: um clique rápido não pode responder duas
    // vezes o mesmo cartão (inflaria o placar da sessão).
    if (!card || answers.length !== index) return
    setDirection(correct ? 1 : -1)
    setAnswers((list) => [...list, { cardId: card.id, deckId: card.deckId, correct }])
    setFlipped(false)
    window.setTimeout(() => setIndex((i) => i + 1), 40)
  }

  function restart() {
    setIndex(0)
    setAnswers([])
    setFlipped(false)
    setSaved('idle')
    setStartedAt(Date.now())
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (done) return
      if (e.key === ' ' || e.key === 'Enter') (e.preventDefault(), setFlipped((f) => !f))
      if (e.key === 'ArrowRight') answer(true)
      if (e.key === 'ArrowLeft') answer(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Uma sessão por baralho: o progresso (domínio e próxima revisão) continua
  // sendo de cada baralho, como se o aluno tivesse aberto um a um.
  useEffect(() => {
    if (!done || answers.length === 0 || saved !== 'idle') return
    setSaved('saving')
    const groups = new Map<string, SessionResult[]>()
    for (const a of answers) {
      const list = groups.get(a.deckId) ?? []
      list.push({ cardId: a.cardId, correct: a.correct })
      groups.set(a.deckId, list)
    }
    const durationMs = Date.now() - startedAt
    void Promise.all([...groups].map(([deckId, results]) => recordSession(deckId, 'flashcards', results, durationMs)))
      .then(() => {
        setSaved('saved')
        void invalidate('deck', 'decks', 'stats', 'me')
      })
      .catch(() => setSaved('error'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done])

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Spinner />
      </div>
    )
  }

  if (!isLoading && cards.length === 0) {
    // O corpo já tem "Ir para Cartões", o mesmo destino do Sair do topo: um
    // botão só para esta saída (StudyFrame.hideExit).
    return (
      <StudyFrame title="Revisão de hoje" progress={0} onExit={() => navigate('/cartoes')} hideExit>
        <div className="mx-auto flex w-full max-w-[460px] flex-1 flex-col items-center justify-center text-center">
          <p className="text-[44px]">🎉</p>
          <h1 className="mt-4 text-[26px] font-bold tracking-tight">Nada para revisar hoje</h1>
          <p className="mt-2 text-[14.5px] text-muted">
            Todos os cartões estão em dia. Volte amanhã ou estude um baralho novo pela aba Cartões.
          </p>
          <div className="mt-6 flex gap-2">
            <Button onClick={() => navigate('/cartoes')}>Ir para Cartões</Button>
            <Button variant="primary" onClick={() => window.location.reload()}>
              Atualizar
            </Button>
          </div>
        </div>
      </StudyFrame>
    )
  }

  if (done) {
    const accuracy = answers.length ? Math.round((known / answers.length) * 100) : 0
    const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60_000))
    // O corpo já tem "Voltar a Cartões" (mesmo destino do Sair) e "Revisar de
    // novo": dois botões de saída aqui, o do topo só repetiria um deles.
    return (
      <StudyFrame title="Revisão de hoje" progress={1} onExit={() => navigate('/cartoes')} hideExit>
        <div className="mx-auto flex w-full max-w-[520px] flex-1 flex-col items-center justify-center text-center">
          <h1 className="text-[28px] font-bold tracking-[-0.02em]">
            {accuracy === 100 ? 'Rodada perfeita' : accuracy >= 80 ? 'Muito bem' : accuracy >= 50 ? 'Quase lá' : 'Continue assim'}
          </h1>
          <p className="mt-2 text-[15px] text-muted">
            {known} de {answers.length} corretas em {minutes} {minutes === 1 ? 'minuto' : 'minutos'}
          </p>
          <p className="mt-1 text-[13px] text-faint">
            Cada baralho guardou a sua sessão — domínio e próxima revisão continuam valendo por baralho.
          </p>
          <p className="mt-4 h-5 text-[13px]">
            {saved === 'saving' ? (
              <span className="text-faint">Salvando progresso…</span>
            ) : saved === 'saved' ? (
              <span className="text-success">Progresso salvo</span>
            ) : saved === 'error' ? (
              <span className="text-danger">Não deu para salvar — tente de novo</span>
            ) : null}
          </p>
          <div className="mt-6 grid w-full grid-cols-2 gap-2">
            <Button onClick={() => navigate('/cartoes')}>Voltar a Cartões</Button>
            <Button variant="primary" onClick={restart}>
              Revisar de novo
            </Button>
          </div>
        </div>
      </StudyFrame>
    )
  }

  return (
    <StudyFrame
      title="Revisão de hoje"
      progress={cards.length ? Math.min(1, index / cards.length) : 0}
      onExit={() => navigate('/cartoes')}
      right={<span className="text-[13px] tabular-nums text-muted">{Math.min(index + 1, cards.length)} de {cards.length}</span>}
    >
      <div className="flex flex-1 flex-col">
        <div className="flex items-center justify-between text-[13px] font-medium">
          <span className="inline-flex h-7 items-center rounded-[9px] bg-danger-soft px-2.5 tabular-nums text-danger">
            {answers.length - known} ainda aprendendo
          </span>
          <span className="inline-flex h-7 items-center rounded-[9px] bg-success-soft px-2.5 tabular-nums text-success">
            {known} que eu sei
          </span>
        </div>

        <div className="relative mt-5 flex-1 [perspective:1600px]" style={{ minHeight: 360 }}>
          <AnimatePresence initial={false} custom={direction} mode="popLayout">
            {card && (
              <motion.button
                key={card.id}
                type="button"
                custom={direction}
                onClick={() => setFlipped((f) => !f)}
                variants={{ exit: (d: number) => ({ opacity: 0, x: d * 160, rotate: d * 4, transition: { duration: 0.3 } }) }}
                initial={{ opacity: 0, x: 0, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit="exit"
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="preserve-3d absolute inset-0 w-full cursor-pointer text-left"
                aria-label="Virar cartão"
              >
                <motion.div animate={{ rotateY: flipped ? 180 : 0 }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }} className="preserve-3d relative size-full">
                  <Face label={card.deckTitle} className="bg-surface">
                    {card.hasImage && (
                      <img src={`/api/decks/${card.deckId}/cards/${card.id}/image`} alt={`Imagem do cartão: ${card.term}`} className="mb-6 max-h-[180px] rounded-[16px] object-cover" />
                    )}
                    <p className="text-balance text-center text-[32px] font-bold tracking-tight sm:text-[40px]">{card.term}</p>
                  </Face>
                  <Face label={card.deckTitle} className="bg-ink text-white [transform:rotateY(180deg)]">
                    <p className="text-balance text-center text-[22px] font-medium leading-snug sm:text-[28px]">{card.definition}</p>
                  </Face>
                </motion.div>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <button
            type="button"
            onClick={() => answer(false)}
            className="inline-flex h-14 items-center justify-center gap-2 rounded-[16px] border-2 border-danger/30 bg-danger-soft text-[15px] font-semibold text-danger transition-colors hover:border-danger"
          >
            <X className="size-5" />
            Ainda aprendendo
          </button>
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            aria-label="Virar"
            className="grid size-14 place-items-center rounded-[16px] border border-line-strong bg-surface text-muted transition-colors hover:text-fg"
          >
            <RotateCcw className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => answer(true)}
            className="inline-flex h-14 items-center justify-center gap-2 rounded-[16px] border-2 border-success/30 bg-success-soft text-[15px] font-semibold text-success transition-colors hover:border-success"
          >
            <Check className="size-5" />
            Acertei
          </button>
        </div>
        <p className="mt-3 text-center text-[12.5px] text-faint">Espaço vira a carta, as setas respondem</p>
        <p className="mt-1 text-center text-[12.5px] text-faint">
          <Link to="/cartoes" className="text-accent transition-colors hover:underline">
            Ver a fila completa em Cartões →
          </Link>
        </p>
      </div>
    </StudyFrame>
  )
}

function Face({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cx('backface-hidden absolute inset-0 flex flex-col items-center justify-center rounded-[28px] p-8 shadow-float sm:p-12', className)}>
      <span className="absolute left-6 top-5 max-w-[70%] truncate text-[12.5px] font-medium opacity-50">{label}</span>
      {children}
    </div>
  )
}
