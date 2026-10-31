import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, LayoutGrid, Link2, ListOrdered, PartyPopper, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { Button, Spinner } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { cx } from '../lib/cx'
import { EXTRA_ACTIVITIES } from '../../shared/types'
import type { ExtraActivity, ExtraActivityKind } from '../../shared/types'

const ICONS: Record<ExtraActivityKind, ReactNode> = {
  match: <Link2 className="size-5" />,
  order: <ListOrdered className="size-5" />,
  classify: <LayoutGrid className="size-5" />,
}

function shuffle<T>(items: T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Sends a finished round's score to the server exactly once — it becomes the
 *  day's best result for that kind and shows up in Progresso. */
function useReportScore(kind: ExtraActivityKind, finished: boolean, correct: number, total: number) {
  const client = useQueryClient()
  const reported = useRef(false)
  useEffect(() => {
    if (!finished || reported.current || total < 1) return
    reported.current = true
    api<{ score: { correct: number; total: number } }>('/activities/extra-score', { method: 'POST', json: { kind, correct, total } })
      .then(() => client.invalidateQueries({ queryKey: ['stats'] }))
      .catch(() => {
        /* sem rede o placar simplesmente não é registrado */
      })
  }, [finished, kind, correct, total, client])
}

/** The three extra activities, listed under the daily challenge. */
export function ExtraSection({ onPlay }: { onPlay: (kind: ExtraActivityKind) => void }) {
  return (
    <section className="mt-8">
      <h2 className="text-[17px] font-semibold tracking-tight">Mais atividades</h2>
      <p className="mt-1 text-[14px] text-muted">Outros formatos para praticar — gerados pela IA com o seu ano e as suas matérias.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {EXTRA_ACTIVITIES.map((activity) => (
          <button
            key={activity.id}
            type="button"
            onClick={() => onPlay(activity.id)}
            className="flex flex-col items-start gap-3 rounded-[22px] bg-surface p-5 text-left shadow-card transition-transform duration-200 hover:-translate-y-0.5"
          >
            <span className="grid size-10 place-items-center rounded-[14px] bg-accent-soft text-accent">{ICONS[activity.id]}</span>
            <span>
              <span className="block text-[15px] font-semibold">{activity.title}</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-muted">{activity.hint}</span>
            </span>
            <span className="text-[13px] font-semibold text-accent">Jogar</span>
          </button>
        ))}
      </div>
    </section>
  )
}

type GameProps = { data: ExtraActivity; onAgain: () => void }

function Head({ data, label }: { data: ExtraActivity; label: string }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {data.subject && <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[11.5px] font-semibold text-accent">{data.subject}</span>}
        <span className="text-[12px] text-faint">{label}</span>
      </div>
      <p className="mt-2 text-balance text-[17px] font-semibold leading-snug tracking-tight sm:text-[19px]">{data.prompt}</p>
    </>
  )
}

function Result({ correct, total, note, onAgain }: { correct: number; total: number; note?: ReactNode; onAgain: () => void }) {
  const pct = total ? Math.round((correct / total) * 100) : 0
  const summary = pct === 100 ? 'Perfeito! Você acertou tudo.' : pct >= 75 ? 'Muito bem! Quase perfeito.' : pct >= 50 ? 'Bom trabalho! Continue praticando.' : 'Sem problema: refaça quando quiser.'
  return (
    <div className="rounded-[28px] bg-surface p-8 text-center shadow-float">
      <div className="mx-auto grid size-16 place-items-center rounded-full bg-accent-soft text-accent">
        <PartyPopper className="size-7" />
      </div>
      <p className="mt-4 text-[42px] font-bold tracking-tight tabular-nums">
        {correct}
        <span className="text-muted">/{total}</span>
      </p>
      <p className="mt-1 text-[15px] text-muted">{summary}</p>
      {note}
      <Button variant="primary" className="mt-5" onClick={onAgain}>
        <RotateCcw />
        Jogar de novo
      </Button>
    </div>
  )
}

/** Associar: tap a term, then its definition. A pair scores only if its first
 *  attempt was right; wrong taps just flash calmly, never punish. */
function MatchGame({ data, onAgain }: GameProps) {
  const pairs = data.pairs ?? []
  const [leftOrder] = useState(() => shuffle(pairs.map((_, i) => i)))
  const [rightOrder] = useState(() => shuffle(pairs.map((_, i) => i)))
  const [selected, setSelected] = useState<number | null>(null)
  const [matched, setMatched] = useState<number[]>([])
  const [wrong, setWrong] = useState<number[]>([])
  const [tried, setTried] = useState<[number, number] | null>(null)
  const [flash, setFlash] = useState<'right' | 'wrong' | null>(null)

  const done = matched.length === pairs.length
  useReportScore('match', done, pairs.length - wrong.length, pairs.length)

  if (pairs.length === 0) return null

  function tapRight(pair: number) {
    if (selected === null || done) return
    setTried([selected, pair])
    if (selected === pair) {
      setMatched((m) => [...m, pair])
      setFlash('right')
    } else {
      setWrong((w) => (w.includes(selected) ? w : [...w, selected]))
      setFlash('wrong')
    }
    setSelected(null)
    window.setTimeout(() => setFlash(null), 800)
  }

  if (done) return <Result correct={pairs.length - wrong.length} total={pairs.length} onAgain={onAgain} />

  return (
    <div className="rounded-[28px] bg-surface p-5 shadow-float sm:p-6">
      <Head data={data} label="Associar pares" />
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-4">
        <div className="flex flex-col gap-2.5">
          {leftOrder.map((pair) => {
            const isMatched = matched.includes(pair)
            const isSelected = selected === pair
            const isWrong = flash === 'wrong' && tried?.[0] === pair
            return (
              <button
                key={pair}
                type="button"
                disabled={isMatched}
                onClick={() => setSelected(pair)}
                className={cx(
                  'flex min-h-[56px] items-start gap-2 rounded-[16px] border-2 px-3 py-3 text-left text-[13.5px] leading-snug transition-[border-color,background-color,opacity] duration-200',
                  isMatched && 'border-success bg-success-soft opacity-60',
                  !isMatched && isWrong && 'border-danger bg-danger-soft',
                  !isMatched && !isWrong && isSelected && 'border-accent bg-accent-soft',
                  !isMatched && !isWrong && !isSelected && 'border-transparent bg-surface-2 hover:border-accent/40',
                )}
              >
                {isMatched && <Check className="mt-0.5 size-4 shrink-0 text-success" />}
                <span className="flex-1 font-medium">{pairs[pair].left}</span>
              </button>
            )
          })}
        </div>
        <div className="flex flex-col gap-2.5">
          {rightOrder.map((pair) => {
            const isMatched = matched.includes(pair)
            const isWrong = flash === 'wrong' && tried?.[1] === pair
            return (
              <button
                key={pair}
                type="button"
                disabled={isMatched}
                onClick={() => tapRight(pair)}
                className={cx(
                  'flex min-h-[56px] items-start gap-2 rounded-[16px] border-2 px-3 py-3 text-left text-[13.5px] leading-snug transition-[border-color,background-color,opacity] duration-200',
                  isMatched && 'border-success bg-success-soft opacity-60',
                  !isMatched && isWrong && 'border-danger bg-danger-soft',
                  !isMatched && !isWrong && 'border-transparent bg-surface-2 hover:border-accent/40',
                )}
              >
                {isMatched && <Check className="mt-0.5 size-4 shrink-0 text-success" />}
                <span className="flex-1">{pairs[pair].right}</span>
              </button>
            )
          })}
        </div>
      </div>
      <p className={cx('mt-3 min-h-[20px] text-center text-[13px]', flash === 'right' ? 'text-success' : flash === 'wrong' ? 'text-danger' : 'text-faint')}>
        {flash === 'right'
          ? 'Boa! Par certo.'
          : flash === 'wrong'
            ? 'Esse não é o par — tente de novo.'
            : selected === null
              ? 'Toque num termo, depois na definição certa.'
              : 'Agora toque na definição correspondente.'}
      </p>
    </div>
  )
}

/** Ordenar: tap items into your sequence (tap a placed one to send it back),
 *  then Concluir scores how many landed in the right position. */
function OrderGame({ data, onAgain }: GameProps) {
  const items = data.items ?? []
  const [shuffled] = useState(() => shuffle(items.map((_, i) => i)))
  const [placed, setPlaced] = useState<number[]>([])
  const [checked, setChecked] = useState(false)

  const correct = placed.reduce((n, original, position) => n + (original === position ? 1 : 0), 0)
  useReportScore('order', checked, correct, items.length)

  if (items.length === 0) return null
  const pool = shuffled.filter((i) => !placed.includes(i))

  if (checked) {
    return (
      <Result
        correct={correct}
        total={items.length}
        onAgain={onAgain}
        note={
          <div className="mx-auto mt-4 max-w-[480px] text-left">
            <p className="text-[13px] font-semibold text-fg">A ordem certa:</p>
            <ol className="mt-1.5 flex list-decimal flex-col gap-1.5 pl-5 marker:text-accent marker:font-semibold">
              {items.map((item) => (
                <li key={item} className="text-[13.5px] leading-snug text-muted">
                  {item}
                </li>
              ))}
            </ol>
          </div>
        }
      />
    )
  }

  return (
    <div className="rounded-[28px] bg-surface p-5 shadow-float sm:p-6">
      <Head data={data} label="Ordenar" />
      <p className="mt-2 text-[13px] text-faint">Toque nos itens na ordem que você acha certa — e toque num item colocado para devolvê-lo.</p>
      <div className="mt-3 rounded-[18px] border border-dashed border-line-strong bg-surface-2 p-3">
        <p className="text-[11.5px] font-semibold uppercase tracking-wide text-faint">Sua ordem</p>
        {placed.length === 0 ? (
          <p className="mt-1.5 text-[13.5px] text-muted">Vazia — comece tocando em um item abaixo.</p>
        ) : (
          <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 marker:text-accent marker:font-semibold">
            {placed.map((original) => (
              <li key={original}>
                <button
                  type="button"
                  onClick={() => setPlaced((p) => p.filter((x) => x !== original))}
                  className="w-full rounded-[12px] bg-surface px-3 py-2 text-left text-[14px] leading-snug shadow-card transition-colors hover:bg-danger-soft"
                >
                  {items[original]}
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {pool.map((original) => (
          <button
            key={original}
            type="button"
            onClick={() => setPlaced((p) => [...p, original])}
            className="rounded-[14px] border-2 border-transparent bg-surface-2 px-3.5 py-2.5 text-left text-[14px] leading-snug transition-[border-color,background-color] duration-200 hover:border-accent/50 hover:bg-accent-soft/50"
          >
            {items[original]}
          </button>
        ))}
        {pool.length === 0 && <span className="text-[13px] text-faint">Todos os itens estão na sua ordem.</span>}
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-[13px] tabular-nums text-muted">
          {placed.length}/{items.length} itens
        </span>
        <Button variant="primary" disabled={placed.length !== items.length} onClick={() => setChecked(true)}>
          Concluir
        </Button>
      </div>
    </div>
  )
}

/** Classificar: tap an item, then its category; the first attempt at each
 *  item decides its score, and a wrong tap only flashes the category. */
function ClassifyGame({ data, onAgain }: GameProps) {
  const entries = data.entries ?? []
  const categories = data.categories ?? []
  const [shuffled] = useState(() => shuffle(entries.map((_, i) => i)))
  const [selected, setSelected] = useState<number | null>(null)
  const [filed, setFiled] = useState<number[]>([])
  const [wrong, setWrong] = useState<number[]>([])
  const [tried, setTried] = useState<[number, number] | null>(null)
  const [flash, setFlash] = useState<'right' | 'wrong' | null>(null)

  const done = filed.length === entries.length
  useReportScore('classify', done, entries.length - wrong.length, entries.length)

  if (entries.length === 0 || categories.length === 0) return null
  const pool = shuffled.filter((i) => !filed.includes(i))

  function tapCategory(category: number) {
    if (selected === null || done) return
    setTried([selected, category])
    if (entries[selected].category === category) {
      setFiled((f) => [...f, selected])
      setFlash('right')
    } else {
      setWrong((w) => (w.includes(selected) ? w : [...w, selected]))
      setFlash('wrong')
    }
    setSelected(null)
    window.setTimeout(() => setFlash(null), 800)
  }

  if (done) return <Result correct={entries.length - wrong.length} total={entries.length} onAgain={onAgain} />

  return (
    <div className="rounded-[28px] bg-surface p-5 shadow-float sm:p-6">
      <Head data={data} label="Classificar" />
      <div className="mt-4 flex flex-wrap gap-2">
        {pool.map((entry) => (
          <button
            key={entry}
            type="button"
            onClick={() => setSelected(entry)}
            className={cx(
              'rounded-[14px] border-2 px-3.5 py-2.5 text-left text-[14px] leading-snug transition-[border-color,background-color] duration-200',
              selected === entry ? 'border-accent bg-accent-soft font-semibold' : 'border-transparent bg-surface-2 hover:border-accent/40',
            )}
          >
            {entries[entry].text}
          </button>
        ))}
        {pool.length === 0 && <span className="text-[13px] text-faint">Todos os itens classificados.</span>}
      </div>
      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
        {categories.map((category, index) => {
          const isWrong = flash === 'wrong' && tried?.[1] === index
          const isRight = flash === 'right' && tried?.[1] === index
          const mine = entries
            .map((_, i) => i)
            .filter((entry) => filed.includes(entry) && entries[entry].category === index)
          return (
            <button
              key={category}
              type="button"
              onClick={() => tapCategory(index)}
              className={cx(
                'rounded-[18px] border-2 px-4 py-3 text-left transition-[border-color,background-color] duration-200',
                isWrong ? 'border-danger bg-danger-soft' : isRight ? 'border-success bg-success-soft' : 'border-dashed border-line-strong bg-surface-2 hover:border-accent/50',
              )}
            >
              <span className="text-[14px] font-semibold">{category}</span>
              <span className="mt-1.5 flex flex-col gap-1.5">
                {mine.map((entry) => (
                  <span key={entry} className="flex items-center gap-1.5 rounded-[10px] bg-surface px-2.5 py-1.5 text-[13px] shadow-card">
                    <Check className="size-3.5 shrink-0 text-success" />
                    {entries[entry].text}
                  </span>
                ))}
              </span>
            </button>
          )
        })}
      </div>
      <p className={cx('mt-3 min-h-[20px] text-center text-[13px]', flash === 'right' ? 'text-success' : flash === 'wrong' ? 'text-danger' : 'text-faint')}>
        {flash === 'right'
          ? 'Boa! Certo lugar.'
          : flash === 'wrong'
            ? 'Essa não é a categoria certa — tente outra.'
            : selected === null
              ? 'Toque num item, depois na categoria certa.'
              : `Agora toque na categoria de "${entries[selected].text}".`}
      </p>
    </div>
  )
}

/** Loads one activity (AI-generated, cached per day) and runs its player.
 *  "Jogar de novo" remounts the game with a fresh shuffle of the same set. */
export function ExtraPlayer({ kind, onBack }: { kind: ExtraActivityKind; onBack: () => void }) {
  const [round, setRound] = useState(0)
  const query = useQuery({ queryKey: ['extra', kind], queryFn: () => api<ExtraActivity>(`/activities/extra/${kind}`), retry: 1 })
  const meta = EXTRA_ACTIVITIES.find((a) => a.id === kind)

  return (
    <div className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-control px-2 py-1.5 text-[13.5px] font-medium text-muted transition-colors hover:text-accent"
        >
          <ArrowLeft className="size-4" />
          Voltar
        </button>
        <span className="text-[13px] font-semibold text-accent">{meta?.title}</span>
      </div>

      {query.isLoading ? (
        <div className="mt-4 grid min-h-[240px] place-items-center rounded-[28px] bg-surface shadow-float">
          <Spinner />
        </div>
      ) : query.error ? (
        <div className="mt-4 rounded-[28px] bg-surface p-8 text-center shadow-float">
          <p className="text-[14.5px] text-danger">{query.error instanceof ApiError ? query.error.message : 'Não consegui carregar a atividade.'}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {/* Sem "Voltar" aqui: ele já fica no topo desta mesma tela — dois
                botões com a mesma ação na mesma dobra é só ruído. */}
            <Button variant="primary" onClick={() => query.refetch()}>
              <RotateCcw />
              Tentar de novo
            </Button>
          </div>
        </div>
      ) : query.data ? (
        <div key={round} className="mt-4">
          {kind === 'match' ? <MatchGame data={query.data} onAgain={() => setRound((r) => r + 1)} /> : null}
          {kind === 'order' ? <OrderGame data={query.data} onAgain={() => setRound((r) => r + 1)} /> : null}
          {kind === 'classify' ? <ClassifyGame data={query.data} onAgain={() => setRound((r) => r + 1)} /> : null}
        </div>
      ) : null}
    </div>
  )
}
