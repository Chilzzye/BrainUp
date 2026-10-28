import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import type { EssayFeedback, EssayRecord } from '../../shared/types'
import { Button, Card, Spinner, useToast } from '../components/ui'
import { api, useApiMutation } from '../lib/api'

/** Redação: tema + texto, correção no padrão Enem (5 competências) e histórico. */
export function Redacao() {
  const toast = useToast()
  const client = useQueryClient()
  const [theme, setTheme] = useState('')
  const [text, setText] = useState('')
  const [feedback, setFeedback] = useState<EssayFeedback | null>(null)

  const history = useQuery({
    queryKey: ['essayHistory'],
    queryFn: () => api<{ items: EssayRecord[] }>('/study/essay/history'),
    staleTime: 30_000,
  })

  const correct = useApiMutation(
    (input: { theme: string; text: string }) => api<{ feedback: EssayFeedback }>('/study/essay', { method: 'POST', json: input }),
    ['missions', 'rewards', 'essayHistory'],
    {
      onSuccess: (result) => {
        setFeedback(result.feedback)
        setText('')
        toast('Redação corrigida!')
        client.invalidateQueries({ queryKey: ['essayHistory'] })
      },
    },
  )

  const items = history.data?.items ?? []

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Redação ✍️</h1>
      <p className="mt-1 text-[14.5px] text-muted">Escreva uma redação dissertativa — a IA corrige no padrão Enem com as 5 competências.</p>

      <div className="mt-6 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <label className="block">
            <span className="text-[12.5px] font-medium text-faint">Tema (opcional — deixe vazio para tema livre)</span>
            <input
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              maxLength={160}
              placeholder="Ex.: Desafios para a valorização de comunidades tradicionais"
              className="mt-1.5 h-11 w-full rounded-tile border border-line-strong bg-surface px-3 text-[14px] outline-none focus:border-accent"
            />
          </label>
          <label className="mt-4 block">
            <span className="text-[12.5px] font-medium text-faint">Sua redação</span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={14}
              maxLength={8000}
              placeholder="Comece pela introdução: apresente o tema e sua tese…"
              className="mt-1.5 w-full resize-y rounded-tile border border-line-strong bg-surface p-3 text-[14px] leading-relaxed outline-none focus:border-accent"
            />
          </label>
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-[12px] text-faint tabular-nums">{text.length} caracteres (mínimo 120)</span>
            <Button variant="primary" disabled={text.trim().length < 120 || correct.isPending} onClick={() => correct.mutate({ theme, text })}>
              {correct.isPending ? <Spinner className="size-4" /> : null}
              {correct.isPending ? 'Corrigindo…' : 'Corrigir com a IA'}
            </Button>
          </div>
          {correct.error && <p className="mt-2 text-[13px] text-danger">{correct.error.message}</p>}
        </Card>

        <div className="flex flex-col gap-3">
          {feedback ? (
            <Card className="p-5">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[14px] font-semibold">Correção</h2>
                <p className="text-[26px] font-bold tabular-nums">
                  {feedback.total}
                  <span className="text-[13px] font-medium text-muted">/1000</span>
                </p>
              </div>
              <ul className="mt-4 flex flex-col gap-3">
                {feedback.competences.map((comp, i) => (
                  <li key={i}>
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="font-medium">{comp.name}</span>
                      <span className="tabular-nums text-muted">{comp.score}/200</span>
                    </div>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-2">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round((comp.score / 200) * 100)}%` }} />
                    </span>
                    {comp.comment && <p className="mt-1 text-[12px] leading-snug text-faint">{comp.comment}</p>}
                  </li>
                ))}
              </ul>
              {feedback.overall && <p className="mt-4 text-[13.5px] font-medium">{feedback.overall}</p>}
              {feedback.improvement.length > 0 && (
                <div className="mt-3 rounded-tile bg-surface-2 p-3">
                  <p className="text-[12px] font-semibold">Para melhorar</p>
                  <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4 text-[12.5px] text-muted">
                    {feedback.improvement.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          ) : (
            <Card className="p-5">
              <h2 className="text-[14px] font-semibold">Correção</h2>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">
                A correção aparece aqui com nota de 0 a 1000, as 5 competências individuais e dicas concretas de melhoria.
              </p>
            </Card>
          )}

          <Card className="p-5">
            <h2 className="text-[14px] font-semibold">Histórico</h2>
            {history.isLoading && (
              <div className="mt-3 flex items-center gap-2 text-[13px] text-muted">
                <Spinner className="size-4" /> Carregando…
              </div>
            )}
            {!history.isLoading && items.length === 0 && <p className="mt-2 text-[13px] text-muted">Nenhuma redação corrigida ainda.</p>}
            <ul className="mt-3 flex flex-col gap-2">
              {items.map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 rounded-tile bg-surface-2 px-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium">{row.theme}</span>
                    <span className="text-[11.5px] text-faint">{new Date(row.createdAt).toLocaleDateString('pt-BR')}</span>
                  </span>
                  <span className="shrink-0 text-[14px] font-bold tabular-nums">{row.score}</span>
                </li>
              ))}
            </ul>
            <Evolution items={items} />
          </Card>
        </div>
      </div>
    </div>
  )
}

/** Evolução por competência: a última redação frente à anterior (quando há
 *  duas gravadas com nota por competência — as antigas guardam só o total). */
function Evolution({ items }: { items: EssayRecord[] }) {
  const withScore = items.filter((row) => (row.competences?.length ?? 0) > 0)
  const latest = withScore[0]
  const previous = withScore[1]
  if (!latest) return null
  return (
    <section className="mt-5">
      <h3 className="text-[13px] font-semibold">Evolução por competência</h3>
      <p className="mt-0.5 text-[11.5px] text-faint">
        A última redação frente à anterior{previous ? ` (${new Date(previous.createdAt).toLocaleDateString('pt-BR')})` : ''}.
      </p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {latest.competences!.map((comp, i) => {
          const before = previous?.competences?.[i]?.name === comp.name ? previous.competences![i].score : undefined
          const delta = before === undefined ? null : comp.score - before
          return (
            <li key={comp.name} className="flex items-center justify-between gap-3 rounded-tile bg-surface-2 px-3 py-2">
              <span className="min-w-0 truncate text-[12.5px]">{comp.name}</span>
              <span className="flex shrink-0 items-center gap-2 text-[12.5px] tabular-nums">
                <span className="font-semibold">{comp.score}</span>
                <span className={delta === null || delta === 0 ? 'text-faint' : delta > 0 ? 'text-accent' : 'text-warning'}>
                  {delta === null ? '—' : delta > 0 ? `↑ +${delta}` : delta < 0 ? `↓ ${delta}` : '→ 0'}
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
