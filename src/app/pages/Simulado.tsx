import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Pause, Play, Timer, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'

import { subjectsForYear, type MockAttempt } from '../../shared/types'
import { CURRICULUM, topicsFor } from '../../worker/curriculum'
import { Button, Card, Field, Select, Spinner, useToast } from '../components/ui'
import { api, useApiMutation, useMe } from '../lib/api'
import { cx } from '../lib/cx'

type Question = { kind: string; subject: string; prompt: string; options: string[]; answer: number; explanation: string }
type MockPayload = {
  day: string
  questions: Question[]
  attempts: MockAttempt[]
  /** Foco confirmado pelo servidor; `errors` traz os tópicos dos erros. */
  focus: { subject: string | null; topic: string | null; errors: string[] }
}
/** Matéria + conteúdo escolhidos pelo aluno para montar o simulado. */
type Focus = { subject: string; topic: string }

/** Conteúdos de uma matéria: os do ano do aluno; sem ano cadastrado, a união
 *  de todos os anos (sem repetir) — os chips substituem o texto livre. */
function topicsForSubject(year: string | null, subject: string): string[] {
  if (!subject) return []
  const own = topicsFor(year ?? '', subject)
  if (own.length > 0) return own
  const seen = new Set<string>()
  for (const plan of Object.values(CURRICULUM)) for (const topic of plan[subject] ?? []) seen.add(topic)
  return [...seen]
}

const mmss = (total: number) => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`

/** Simulado do dia: 10 questões estilo Enem, correção no final com explicação.
 *  O aluno pode focar em uma matéria e num conteúdo antes de montar. */
export function Simulado() {
  const toast = useToast()
  const client = useQueryClient()
  const { data: me } = useMe()

  // Parâmetros da URL: foco de quem veio de fora (Trilha → Praticar) e o
  // "meus erros" do caderno de erros. Valem na abertura, e daí o foco é do
  // próprio painel.
  const [search, setSearch] = useSearchParams()
  const fromUrl = { subject: search.get('subject') ?? '', topic: search.get('topic') ?? '' }

  const [focus, setFocus] = useState<Focus>(fromUrl)
  const [draftSubject, setDraftSubject] = useState(fromUrl.subject)
  const [draftTopic, setDraftTopic] = useState(fromUrl.topic)
  const [mode, setMode] = useState<'day' | 'errors'>(search.get('focus') === 'errors' ? 'errors' : 'day')

  /** Sai do foco "meus erros" e tira o parâmetro da URL (mantém a aba). O
   *  merge é obrigatório: substituir a query apagaria o ?secao= da página
   *  Atividades e jogaria o aluno de volta para o desafio. */
  function dropErrorsParam() {
    if (!search.get('focus')) return
    setSearch(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('focus')
        return next
      },
      { replace: true },
    )
  }

  /** Entra no simulado dos erros pelo próprio painel (mesmo rastro na URL). */
  function enterErrors() {
    setMode('errors')
    setSearch(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('tab', 'simulado')
        next.set('focus', 'errors')
        return next
      },
      { replace: true },
    )
    resetExam()
  }

  const { data, isLoading, error } = useQuery({
    queryKey: ['mock', mode, focus.subject, focus.topic],
    queryFn: () => {
      const params = new URLSearchParams()
      if (mode === 'errors') params.set('focus', 'errors')
      if (focus.subject) params.set('subject', focus.subject)
      if (focus.topic) params.set('topic', focus.topic)
      const query = params.toString()
      return api<MockPayload>(`/study/mock${query ? `?${query}` : ''}`)
    },
    staleTime: 60_000,
    retry: false,
  })

  const [answers, setAnswers] = useState<Record<number, number>>({})
  const [index, setIndex] = useState(0)
  const [finished, setFinished] = useState(false)

  const score = useApiMutation(
    (input: { correct: number; total: number; subject: string | null; topic: string | null }) =>
      api<{ ok: boolean }>('/study/mock/score', { method: 'POST', json: input }),
    ['missions', 'rewards'],
    { onSuccess: () => client.invalidateQueries({ queryKey: ['mock'] }) },
  )

  const questions = data?.questions ?? []
  const current = questions[index]
  const correctCount = questions.filter((q, i) => answers[i] === q.answer).length

  // Prova cronometrada: conta o tempo da prova (pausa quando o aluno pedir) e
  // avisa uma vez quando passa do sugerido — 1 minuto por questão.
  const runKey = `${data?.day ?? ''}|${mode}|${focus.subject}|${focus.topic}`
  const suggested = Math.max(60, questions.length * 60)
  const [elapsed, setElapsed] = useState(0)
  const [paused, setPaused] = useState(false)
  const [warned, setWarned] = useState(false)
  useEffect(() => {
    setElapsed(0)
    setPaused(false)
    setWarned(false)
  }, [runKey])
  useEffect(() => {
    if (finished || paused || questions.length === 0) return
    const id = window.setInterval(() => setElapsed((s) => s + 1), 1000)
    return () => window.clearInterval(id)
  }, [finished, paused, questions.length])
  const overtime = elapsed >= suggested
  useEffect(() => {
    if (overtime && !warned) {
      setWarned(true)
      toast(`Tempo sugerido atingido (${mmss(suggested)}) — pode pausar o cronômetro se quiser.`)
    }
  }, [overtime, warned, suggested, toast])

  function resetExam() {
    setAnswers({})
    setIndex(0)
    setFinished(false)
  }

  /** Troca o foco (matéria/conteúdo) e recomeça o simulado do zero. */
  function applyFocus() {
    const next = { subject: draftSubject.trim(), topic: draftTopic.trim() }
    if (next.subject === focus.subject && next.topic === focus.topic && mode === 'day') return
    setMode('day')
    dropErrorsParam()
    setFocus(next)
    resetExam()
  }

  function clearFocus() {
    setDraftSubject('')
    setDraftTopic('')
    const wasErrors = mode === 'errors'
    if (!wasErrors && !focus.subject && !focus.topic) return
    setMode('day')
    dropErrorsParam()
    setFocus({ subject: '', topic: '' })
    resetExam()
  }

  // O servidor decide o foco de verdade (ignora matéria fora da lista):
  // mostramos o que ele confirmou, caindo no pedido local enquanto carrega.
  const shownFocus = data?.focus ?? { subject: focus.subject || null, topic: focus.topic || null, errors: [] as string[] }
  const inErrors = mode === 'errors'
  const errorTopics = inErrors ? shownFocus.errors : []
  const hasFocus = inErrors || Boolean(shownFocus.subject || shownFocus.topic)
  const subjects = subjectsForYear(me?.schoolYear ?? null)
  const topics = topicsForSubject(me?.schoolYear ?? null, draftSubject)
  const picker = (
    <Card className="mt-5 p-4">
      <p className="text-[13.5px] font-semibold">Montar um simulado</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Field label="Matéria" className="min-w-[190px] flex-1">
          <Select value={draftSubject} onChange={(e) => setDraftSubject(e.target.value)}>
            <option value="">Todas as matérias</option>
            {subjects.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Conteúdo (opcional)" className="min-w-[210px] flex-1">
          <input
            value={draftTopic}
            onChange={(e) => setDraftTopic(e.target.value)}
            maxLength={60}
            placeholder="Ex.: frações, Revolução Industrial"
            className="h-11 w-full rounded-tile border border-line-strong bg-surface px-3 text-[14px] outline-none focus:border-accent"
          />
        </Field>
        <Button variant="primary" onClick={applyFocus}>
          Montar simulado
        </Button>
      </div>
      {topics.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11.5px] font-medium text-faint">Conteúdos de {draftSubject}:</span>
          {topics.map((topic) => {
            const on = draftTopic.trim() === topic
            return (
              <button
                key={topic}
                type="button"
                onClick={() => setDraftTopic(on ? '' : topic)}
                className={cx(
                  'rounded-full border px-2.5 py-1 text-[12px] transition-colors',
                  on
                    ? 'border-accent bg-accent-soft font-semibold text-accent'
                    : 'border-line-strong bg-surface text-muted hover:border-accent hover:text-accent',
                )}
              >
                {topic}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => setDraftTopic('')}
            className="px-1 text-[11.5px] text-faint underline transition-colors hover:text-accent"
          >
            limpar
          </button>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        {hasFocus ? (
          <>
            <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[11.5px] font-semibold text-accent">
              Foco:{' '}
              {inErrors
                ? `meus erros${errorTopics.length ? ` — ${errorTopics.slice(0, 2).join(', ')}${errorTopics.length > 2 ? '…' : ''}` : ''}`
                : [shownFocus.subject, shownFocus.topic].filter(Boolean).join(' · ')}
            </span>
            <button type="button" onClick={clearFocus} className="text-[12.5px] font-medium text-muted transition-colors hover:text-accent">
              Voltar ao simulado do dia
            </button>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-[12.5px] text-faint">Sem foco, o simulado do dia mistura as matérias do seu ano.</p>
            <button type="button" onClick={enterErrors} className="text-[12.5px] font-medium text-accent transition-colors hover:underline">
              Praticar meus erros
            </button>
          </div>
        )}
      </div>
    </Card>
  )

  function finish() {
    setFinished(true)
    // O foco que o servidor confirmou (matéria fora da lista é ignorada lá).
    score.mutate(
      {
        correct: correctCount,
        total: questions.length,
        subject: data?.focus.subject ?? null,
        topic: data?.focus.topic ?? null,
      },
      { onSuccess: () => toast('Simulado registrado!') },
    )
  }

  if (isLoading) {
    // Conteúdo escrito desde o primeiro frame: o título e a explicação já
    // estão na tela enquanto o servidor monta as questões do dia.
    return (
      <div>
        <h1 className="text-[26px] font-bold tracking-[-0.02em]">
          Simulado {inErrors ? 'dos meus erros' : focus.subject || focus.topic ? 'focado' : 'do dia'} 📝
        </h1>
        <p className="mt-1 text-[14.5px] text-muted">10 questões no padrão Enem, com correção e explicação de cada uma no final.</p>
        <div className="mt-5 rounded-card bg-surface p-8 text-center shadow-card">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-accent-soft text-accent">
            <Spinner className="size-6" />
          </div>
          <p className="mt-4 text-[18px] font-semibold">Montando o simulado…</p>
          <p className="mx-auto mt-1.5 max-w-[460px] text-balance text-[14px] text-muted">
            Estamos preparando as questões com base no seu ano e nas suas matérias — leva só um instante.
          </p>
        </div>
      </div>
    )
  }
  if (error) {
    return (
      <div>
        <h1 className="text-[26px] font-bold tracking-[-0.02em]">Simulado</h1>
        <p className="mt-3 rounded-card bg-surface p-5 text-[13.5px] text-muted shadow-card">{error.message}</p>
        {picker}
      </div>
    )
  }

  const attempts = data?.attempts ?? []

  if (finished) {
    const pct = questions.length ? Math.round((correctCount / questions.length) * 100) : 0
    return (
      <div>
        <h1 className="text-[26px] font-bold tracking-[-0.02em]">Resultado do simulado</h1>
        <Card className="mt-5 p-5 text-center">
          <p className="text-[38px] font-bold tabular-nums">
            {correctCount}
            <span className="text-[18px] text-muted">/{questions.length}</span>
          </p>
          <p className="mt-1 text-[14px] text-muted">{pct}% de acertos · {score.isPending ? 'Registrando…' : 'Placar salvo no seu histórico.'}</p>
          <div className="mt-4 flex justify-center gap-2">
            <Button variant="secondary" onClick={resetExam}>
              Rever questões
            </Button>
          </div>
        </Card>
        {picker}
        <ul className="mt-4 flex flex-col gap-2.5">
          {questions.map((q, i) => {
            const ok = answers[i] === q.answer
            return (
              <li key={i} className="rounded-card bg-surface p-4 shadow-card">
                <div className="flex items-start gap-2.5">
                  {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-danger" />}
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-medium">{q.prompt}</p>
                    <p className="mt-1 text-[13px] text-muted">
                      Correta: <strong>{q.options[q.answer]}</strong>
                      {!ok && answers[i] !== undefined && <span className="text-danger"> · sua: {q.options[answers[i]]}</span>}
                    </p>
                    {q.explanation && <p className="mt-1 text-[12.5px] text-faint">{q.explanation}</p>}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    )
  }

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[26px] font-bold tracking-[-0.02em]">Simulado {inErrors ? 'dos meus erros' : hasFocus ? 'focado' : 'do dia'} 📝</h1>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[13px] text-muted tabular-nums">
            {index + 1} de {questions.length}
          </span>
          <span
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-semibold tabular-nums',
              overtime ? 'border-danger/40 bg-danger-soft text-danger' : 'border-line-strong bg-surface text-muted',
              paused && !overtime && 'border-warning/50 bg-warning-soft text-warning',
            )}
            title={`Tempo sugerido: ${mmss(suggested)} (${questions.length} questão(ões) × 1 min)`}
          >
            <Timer className="size-3.5" />
            {mmss(elapsed)}
          </span>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1 rounded-control border border-line-strong bg-surface px-2 py-1 text-[12px] font-medium text-muted transition-colors hover:border-accent hover:text-accent"
          >
            {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
            {paused ? 'Retomar' : 'Pausar'}
          </button>
        </div>
      </div>
      {paused && (
        <p className="mt-2 text-[12.5px] font-medium text-warning">Cronômetro pausado — o tempo parou de correr.</p>
      )}
      {overtime && !paused && (
        <p className="mt-2 text-[12.5px] font-medium text-danger">Você passou do tempo sugerido ({mmss(suggested)}).</p>
      )}

      {index === 0 && picker}

      {current ? (
        <Card className="mt-5 p-5">
          <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[11.5px] font-semibold text-accent">{current.subject}</span>
          <p className="mt-3 text-[15.5px] font-medium leading-relaxed">{current.prompt}</p>
          <ul className="mt-4 flex flex-col gap-2">
            {current.options.map((option, i) => {
              const selected = answers[index] === i
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => setAnswers({ ...answers, [index]: i })}
                    className={cx(
                      'flex w-full items-center gap-3 rounded-tile border px-4 py-3 text-left text-[13.5px] transition-colors',
                      selected ? 'border-accent bg-accent-soft font-medium text-accent' : 'border-line-strong bg-surface hover:border-accent/50',
                    )}
                  >
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-[12px] font-bold">{String.fromCharCode(65 + i)}</span>
                    {option}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="mt-5 flex items-center justify-between gap-3">
            <Button variant="secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>
              Anterior
            </Button>
            {index < questions.length - 1 ? (
              <Button variant="primary" disabled={answers[index] === undefined} onClick={() => setIndex(index + 1)}>
                Próxima
              </Button>
            ) : (
              <Button variant="primary" disabled={Object.keys(answers).length < questions.length} onClick={finish}>
                {score.isPending ? <Spinner className="size-4" /> : null}
                Corrigir
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <p className="mt-5 rounded-card bg-surface p-5 text-[13.5px] text-muted shadow-card">Nenhuma questão disponível agora.</p>
      )}

      {attempts.length > 0 && (
        <div className="mt-6">
          <h2 className="text-[14px] font-semibold">Tentativas anteriores</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {attempts.map((a) => (
              <li key={`${a.day}-${a.createdAt}`} className="rounded-tile bg-surface-2 px-3 py-2 text-[12.5px] tabular-nums">
                {new Date(a.createdAt).toLocaleDateString('pt-BR')} · {a.correct}/{a.total}
                {(a.subject || a.topic) && (
                  <span className="ml-1.5 font-medium text-muted">
                    · {[a.subject, a.topic].filter(Boolean).join(' — ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
