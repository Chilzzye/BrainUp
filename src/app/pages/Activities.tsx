import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { Check, PartyPopper, RotateCcw, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button, Spinner } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { cx } from '../lib/cx'
import { ExtraPlayer, ExtraSection } from './Extras'
import type { ActivityDay, ExtraActivityKind } from '../../shared/types'

/** The daily challenge: 8 AI-generated questions, Duolingo style. */
export function ActivitiesPage() {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['activity'], queryFn: () => api<ActivityDay>('/activities/today'), retry: 1 })
  const [playing, setPlaying] = useState(false)
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [results, setResults] = useState<boolean[]>([])
  const [saving, setSaving] = useState(false)
  const [extra, setExtra] = useState<ExtraActivityKind | null>(null)

  const questions = query.data?.questions ?? []
  const total = questions.length
  const question = questions[index]
  const correct = results.filter(Boolean).length
  const finished = playing && total > 0 && index >= total

  async function saveScore(finalCorrect: number) {
    setSaving(true)
    try {
      await api('/activities/score', { method: 'POST', json: { correct: finalCorrect, total } })
      await client.invalidateQueries({ queryKey: ['activity'] })
    } catch {
      // The run stays on screen even if the save fails; the next try re-sends.
    } finally {
      setSaving(false)
    }
  }

  function pick(option: number) {
    if (picked !== null || !question) return
    const next = [...results, option === question.answer]
    setPicked(option)
    setResults(next)
    if (index + 1 >= total) void saveScore(next.filter(Boolean).length)
  }

  function nextQuestion() {
    setPicked(null)
    setIndex((i) => i + 1)
  }

  function restart() {
    setPlaying(true)
    setIndex(0)
    setPicked(null)
    setResults([])
  }

  // Number keys answer, as in the Aprender mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!playing || picked !== null) return
      const n = Number(e.key)
      if (n >= 1 && n <= (questions[index]?.options.length ?? 0)) pick(n - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const dayLabel = query.data ? new Date(`${query.data.day}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }) : ''

  if (query.isLoading) {
    return (
      <div className="grid min-h-[50vh] place-items-center">
        <Spinner />
      </div>
    )
  }

  if (query.error) {
    return (
      <div>
        <h1 className="text-[26px] font-bold tracking-[-0.02em]">Atividades</h1>
        <div className="mt-6 rounded-[24px] bg-surface p-8 text-center shadow-card">
          <p className="text-[14.5px] text-danger">{query.error instanceof ApiError ? query.error.message : 'Não consegui carregar o desafio.'}</p>
          <Button variant="primary" className="mt-4" onClick={() => query.refetch()}>
            <RotateCcw />
            Tentar de novo
          </Button>
        </div>
      </div>
    )
  }

  const pct = total ? Math.round((correct / total) * 100) : 0
  const summary = pct === 100 ? 'Perfeito! Você acertou todas.' : pct >= 75 ? 'Muito bem! Quase perfeito.' : pct >= 50 ? 'Bom trabalho! Continue praticando.' : 'Sem problema: amanhã tem desafio novo.'
  const best = query.data?.score

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em]">Atividades</h1>
          <p className="mt-1 text-[14.5px] text-muted">{dayLabel ? `Desafio do dia — ${dayLabel}. ` : ''}Perguntas geradas para o seu ano e as suas matérias.</p>
        </div>
        {best && !playing && (
          <span className="inline-flex items-center gap-1.5 rounded-control bg-accent-soft px-3 py-1.5 text-[13px] font-semibold text-accent">
            <Check className="size-3.5" />
            Melhor de hoje: {best.correct}/{best.total}
          </span>
        )}
      </div>

      {extra ? (
        <ExtraPlayer kind={extra} onBack={() => setExtra(null)} />
      ) : finished ? (
        <div className="mt-6 rounded-[28px] bg-surface p-8 text-center shadow-float">
          <div className="mx-auto grid size-16 place-items-center rounded-full bg-accent-soft text-accent">
            <PartyPopper className="size-7" />
          </div>
          <p className="mt-4 text-[42px] font-bold tracking-tight tabular-nums">
            {correct}
            <span className="text-muted">/{total}</span>
          </p>
          <p className="mt-1 text-[15px] text-muted">{summary}</p>
          {saving && <p className="mt-2 text-[12.5px] text-faint">Salvando resultado…</p>}
          <Button variant="primary" className="mt-5" onClick={restart}>
            <RotateCcw />
            Refazer o desafio
          </Button>
        </div>
      ) : !playing ? (
        <div className="mt-6 rounded-[28px] bg-surface p-8 text-center shadow-float">
          <div className="mx-auto grid size-16 place-items-center rounded-full bg-accent-soft text-accent">
            <Check className="size-7" />
          </div>
          <p className="mt-4 text-[22px] font-bold tracking-tight">{best ? 'Quer treinar de novo?' : 'Seu desafio de hoje está pronto'}</p>
          <p className="mx-auto mt-2 max-w-[420px] text-balance text-[14.5px] text-muted">
            {total} perguntas de verdadeiro ou falso, múltipla escolha e lacunas, com explicação depois de cada resposta. Leva cerca de 2 minutos.
          </p>
          <Button variant="primary" className="mt-5" onClick={() => setPlaying(true)}>
            {best ? 'Praticar de novo' : 'Começar desafio'}
          </Button>
        </div>
      ) : (
        <div className="mt-6">
          <div className="flex items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-raised">
              <div className="h-full rounded-full bg-accent transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ width: `${(index / total) * 100}%` }} />
            </div>
            <span className="text-[13px] font-medium tabular-nums text-muted">
              {Math.min(index + 1, total)}/{total}
            </span>
          </div>

          <AnimatePresence mode="wait">
            {question && (
              <motion.div
                key={`${question.prompt}-${index}`}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="mt-4"
              >
                <div className="rounded-[28px] bg-surface p-6 shadow-float sm:p-8">
                  <div className="flex items-center gap-2">
                    {question.subject && <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[11.5px] font-semibold text-accent">{question.subject}</span>}
                    <span className="text-[12px] text-faint">{question.kind === 'tf' ? 'Verdadeiro ou falso' : question.kind === 'fill' ? 'Complete a frase' : 'Múltipla escolha'}</span>
                  </div>
                  <p className="mt-3 text-balance text-[20px] font-semibold leading-snug tracking-tight sm:text-[24px]">{question.prompt}</p>
                </div>

                <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                  {question.options.map((option, i) => {
                    const isAnswer = i === question.answer
                    const isPicked = picked === i
                    const state = picked === null ? 'idle' : isAnswer ? 'correct' : isPicked ? 'wrong' : 'dim'
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => pick(i)}
                        disabled={picked !== null}
                        className={cx(
                          'flex min-h-[64px] items-center gap-3 rounded-[18px] border-2 bg-surface px-4 py-3 text-left text-[15px] leading-snug shadow-card transition-[border-color,background-color,opacity] duration-200',
                          state === 'idle' && 'border-transparent hover:border-accent/50 hover:bg-accent-soft/40',
                          state === 'correct' && 'border-success bg-success-soft',
                          state === 'wrong' && 'border-danger bg-danger-soft',
                          state === 'dim' && 'border-transparent opacity-50',
                        )}
                      >
                        <span className={cx('grid size-7 shrink-0 place-items-center rounded-[9px] text-[12.5px] font-semibold', state === 'correct' ? 'bg-success text-white' : state === 'wrong' ? 'bg-danger text-white' : 'bg-surface-2 text-muted')}>
                          {state === 'correct' ? <Check className="size-4" /> : state === 'wrong' ? <X className="size-4" /> : i + 1}
                        </span>
                        <span className="flex-1">{option}</span>
                      </button>
                    )
                  })}
                </div>

                {picked !== null && (
                  <div className={cx('mt-4 rounded-[18px] p-4', picked === question.answer ? 'bg-success-soft' : 'bg-danger-soft')}>
                    <p className={cx('text-[14.5px] font-semibold', picked === question.answer ? 'text-success' : 'text-danger')}>
                      {picked === question.answer ? 'Isso mesmo!' : `Resposta certa: ${question.options[question.answer]}`}
                    </p>
                    {question.explanation && <p className="mt-1 text-[14px] text-muted">{question.explanation}</p>}
                    <Button variant="primary" className="mt-3" onClick={nextQuestion}>
                      {index + 1 >= total ? 'Ver resultado' : 'Continuar'}
                    </Button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {!extra && <ExtraSection onPlay={setExtra} />}
    </div>
  )
}
