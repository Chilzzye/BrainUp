import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { Camera, Check, PartyPopper, RotateCcw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { PageTabs } from '../components/PageTabs'
import { Button, Card, Field, Select, Spinner } from '../components/ui'
import { api, ApiError, useMe, useMistakes } from '../lib/api'
import { cx } from '../lib/cx'
import { ExtraPlayer, ExtraSection } from './Extras'
import type { ActivityDay, ExtraActivityKind } from '../../shared/types'
import { subjectsForYear } from '../../shared/types'
import { Pratica } from './Pratica'
import { Tarefas } from './Tarefas'
import { Trilha } from './Trilha'

/** Atividades é o porto de estudo do aluno, com quatro seções: o desafio do dia
 *  (o conteúdo original desta página), o mapa da Trilha, a Prática (simulado +
 *  redação) e as Tarefas da turma. Mesmo padrão do Progresso: seletor em
 *  ?secao=, abas internas em ?tab= — e a matéria escolhida (?subject) viaja
 *  junto para os dois lados. */
const SECTIONS = [
  { value: 'desafio', label: '🎯 Desafio' },
  { value: 'trilha', label: '🗺️ Trilha' },
  { value: 'pratica', label: '📝 Prática' },
  { value: 'tarefas', label: '📋 Tarefas' },
]

export function ActivitiesPage() {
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
      {section === 'trilha' ? <Trilha /> : section === 'pratica' ? <Pratica /> : section === 'tarefas' ? <Tarefas /> : <ActivitiesBody />}
    </div>
  )
}

/** The daily challenge: 8 AI-generated questions, Duolingo style. */
function ActivitiesBody() {
  const client = useQueryClient()
  const { data: me } = useMe()
  // Matéria escolhida: cada foco tem o seu conjunto por dia (cache no servidor).
  // Quem chega da Trilha (?subject=...) já abre no foco pedido.
  const [search] = useSearchParams()
  const [subject, setSubject] = useState(() => search.get('subject') ?? '')
  const query = useQuery({
    queryKey: ['activity', subject],
    queryFn: () => api<ActivityDay>(`/activities/today${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`),
    retry: 1,
  })
  const [playing, setPlaying] = useState(false)
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [results, setResults] = useState<boolean[]>([])
  // O que ele marcou em cada questão (índice) — nas erradas isso vai para o
  // caderno de erros junto do enunciado.
  const [picks, setPicks] = useState<number[]>([])
  const [saving, setSaving] = useState(false)
  const [extra, setExtra] = useState<ExtraActivityKind | null>(null)

  const questions = query.data?.questions ?? []
  const total = questions.length
  const question = questions[index]
  const correct = results.filter(Boolean).length
  const finished = playing && total > 0 && index >= total
  // O servidor ainda está montando o conjunto do dia (primeira carga ou troca
  // de matéria): a tela já está desenhada, só falta o conteúdo.
  const building = !query.data && !query.error

  async function saveScore(finalCorrect: number) {
    setSaving(true)
    try {
      // Por questão (matéria/tópico/acerto): alimenta o mapa da Trilha.
      // Nas erradas vai também enunciado, alternativas, o que ele marcou e a
      // resposta certa — é isso que o caderno de erros guarda no servidor.
      const items = questions.map((q, i) => ({
        subject: q.subject,
        topic: q.topic,
        ok: results[i] === true,
        ...(results[i] === true
          ? {}
          : { prompt: q.prompt, options: q.options, chosen: picks[i] ?? -1, answer: q.answer, explanation: q.explanation }),
      }))
      await api('/activities/score', { method: 'POST', json: { correct: finalCorrect, total, items } })
      await client.invalidateQueries({ queryKey: ['activity'] })
      await client.invalidateQueries({ queryKey: ['mistakes'] })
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
    setPicks((p) => [...p, option])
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
    setPicks([])
  }

  /** Troca a matéria e volta para a tela inicial do desafio. */
  function pickSubject(next: string) {
    if (next === subject) return
    setSubject(next)
    setPlaying(false)
    setIndex(0)
    setPicked(null)
    setResults([])
    setPicks([])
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
          <p className="mt-1 text-[14.5px] text-muted">{dayLabel ? `Desafio do dia — ${dayLabel}. ` : 'Desafio do dia. '}Perguntas geradas para o seu ano e as suas matérias.</p>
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
          {/* Sem tela branca com spinner: enquanto o servidor gera as
              perguntas, o card avisa o que está sendo feito. */}
          {building ? (
            <>
              <div className="mx-auto grid size-16 place-items-center rounded-full bg-accent-soft text-accent">
                <Spinner className="size-6" />
              </div>
              <p className="mt-4 text-[22px] font-bold tracking-tight">Montando seu desafio…</p>
              <p className="mx-auto mt-2 max-w-[440px] text-balance text-[14.5px] text-muted">
                Estamos preparando as perguntas com base no seu ano, nas suas matérias e no que você já estuda — leva só um instante.
              </p>
            </>
          ) : (
            <>
          <div className="mx-auto grid size-16 place-items-center rounded-full bg-accent-soft text-accent">
            <Check className="size-7" />
          </div>
          <p className="mt-4 text-[22px] font-bold tracking-tight">{best ? 'Quer treinar de novo?' : 'Seu desafio de hoje está pronto'}</p>
          <p className="mx-auto mt-2 max-w-[420px] text-balance text-[14.5px] text-muted">
            {total} perguntas de verdadeiro ou falso, múltipla escolha e lacunas, com explicação depois de cada resposta. Leva cerca de 2 minutos.
          </p>

          {/* Matéria do desafio: o servidor guarda um conjunto por matéria,
              então trocar de foco não repete as perguntas de hoje. */}
          <div className="mx-auto mt-5 flex max-w-[360px] items-end gap-2 text-left">
            <Field label="Matéria" className="flex-1">
              <Select value={subject} onChange={(e) => pickSubject(e.target.value)} aria-label="Matéria do desafio">
                <option value="">Como o app já escolhe</option>
                {subjectsForYear(me?.schoolYear ?? null).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {query.data?.focus.subject && (
            <p className="mt-2 text-[12.5px] text-accent">Desafio só de {query.data.focus.subject} — outro foco hoje é outro conjunto.</p>
          )}

          <Button variant="primary" className="mt-5" onClick={() => setPlaying(true)} disabled={query.isFetching || total === 0}>
            {query.isFetching ? 'Montando…' : best ? 'Praticar de novo' : 'Começar desafio'}
          </Button>

          {/* Prova de papel: o cartão de resposta fotografado, corrigido na hora. */}
          <div className="mx-auto mt-6 flex max-w-[520px] items-center justify-between gap-3 rounded-card bg-surface px-4 py-3.5 text-left shadow-card">
            <span className="min-w-0">
              <span className="block text-[13.5px] font-medium">Prova de papel?</span>
              <span className="block text-[12.5px] text-muted">Fotografe o cartão de resposta e veja a correção por foto.</span>
            </span>
            <Link
              to="/gabarito"
              className="inline-flex h-9 shrink-0 items-center gap-2 rounded-control border border-line-strong bg-surface px-3.5 text-[13px] font-medium text-muted transition-colors hover:border-accent hover:text-accent"
            >
              <Camera className="size-4" />
              Corrigir por foto
            </Link>
          </div>
            </>
          )}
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

      {!extra && (finished || !playing) && <MistakesSection />}
      {!extra && <ExtraSection onPlay={setExtra} />}
    </div>
  )
}

/** Caderno de erros: o que ele errou no desafio, com a resposta certa — e o
 *  atalho para um simulado montado a partir desses mesmos erros. */
function MistakesSection() {
  const client = useQueryClient()
  const { data, isLoading } = useMistakes()
  const items = data?.items ?? []
  const topics = data?.topics ?? []
  if (isLoading || items.length === 0) return null

  async function remove(id: string) {
    try {
      await api(`/study/mistakes/${id}`, { method: 'DELETE' })
      await client.invalidateQueries({ queryKey: ['mistakes'] })
    } catch {
      // A linha continua na tela e ele pode tentar de novo.
    }
  }

  return (
    <Card className="mt-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[14.5px] font-semibold">Caderno de erros</p>
          <p className="mt-0.5 text-[13px] text-muted">
            {items.length} {items.length === 1 ? 'questão para revisar' : 'questões para revisar'}
            {topics.length > 0 ? ` — mais erros em ${topics[0].subject} (${topics[0].topic})` : ''}. Dá para virar um simulado.
          </p>
        </div>
        <Link
          to="/atividades?secao=pratica&tab=simulado&focus=errors"
          className="inline-flex h-9 shrink-0 items-center rounded-control bg-accent px-3.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
        >
          Praticar estes erros
        </Link>
      </div>

      <ul className="mt-4 grid gap-2.5">
        {items.slice(0, 8).map((m) => (
          <li key={m.id} className="rounded-card border border-line bg-surface p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">
              {m.subject} · {m.topic}
            </p>
            <p className="mt-1 text-[13.5px] leading-snug">{m.prompt}</p>
            <p className="mt-2 text-[12.5px]">
              <span className="font-medium text-danger">Você: {m.options[m.chosen] ?? '—'}</span>
              <span className="text-faint"> · </span>
              <span className="font-medium text-success">Certo: {m.options[m.answer] ?? '—'}</span>
            </p>
            {m.explanation && <p className="mt-1 text-[12.5px] text-muted">{m.explanation}</p>}
            <button
              type="button"
              onClick={() => void remove(m.id)}
              className="mt-2 text-[12px] font-medium text-muted transition-colors hover:text-danger"
            >
              Tirar do caderno
            </button>
          </li>
        ))}
      </ul>
      {items.length > 8 && <p className="mt-3 text-[12px] text-faint">Mostrando as 8 mais recentes de {items.length}.</p>}
    </Card>
  )
}
