import { Eye, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { api, logPlay, useApiMutation, useMe, useMemorySet, useTopicSet, type MemoryPair } from '../lib/api'
import { cx } from '../lib/cx'
import { shuffle } from '../components/Summary'
import { Button, Card, Input, Spinner, useToast } from '../components/ui'

type GameId = 'memory' | 'sequence' | 'shapes' | 'columns'

const GAMES = [
  { id: 'memory', name: 'Memória', hint: 'Ache os pares, no seu ritmo.' },
  { id: 'sequence', name: 'Sequência', hint: 'Repita os passos de luz.' },
  { id: 'shapes', name: 'Cores e formas', hint: 'Encontre a peça igual.' },
  { id: 'columns', name: 'Colunas', hint: 'Junte termo e significado.' },
] as const

/** Content options for the memory game: the default emojis, or AI-generated
 *  term/meaning pairs that turn it into a vocabulary match. */
const CONTENT_SOURCES = [
  { id: 'emojis', label: 'Emojis' },
  { id: 'terms', label: 'Termos e significados' },
  { id: 'topic', label: 'Assunto à escolha' },
] as const

/**
 * "Brincar": gentle games for students who learn better with less pressure —
 * no timers, no penalties and no failure screens — plus a quick stimulus
 * toggle (calm mode) that the whole app respects.
 */
export function PlayPage() {
  const [game, setGame] = useState<GameId>('memory')

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Brincar</h1>
      <p className="mt-1 text-[14.5px] text-muted">Jogos calmos, no seu ritmo: sem cronômetro, sem erro feio e com instruções curtas.</p>

      <div className="mt-5 flex flex-wrap gap-2">
        {GAMES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={game === item.id}
            onClick={() => setGame(item.id)}
            className={cx(
              'rounded-control px-4 py-2.5 text-left transition-colors',
              game === item.id ? 'bg-accent text-white' : 'border border-line-strong bg-surface text-muted hover:text-fg',
            )}
          >
            <span className="block text-[13.5px] font-semibold">{item.name}</span>
            <span className={cx('mt-0.5 block text-[11.5px]', game === item.id ? 'text-white/75' : 'text-faint')}>{item.hint}</span>
          </button>
        ))}
      </div>

      <Card className="mt-4 p-5">
        {game === 'memory' && <MemoryGame />}
        {game === 'sequence' && <SequenceGame />}
        {game === 'shapes' && <ShapesGame />}
        {game === 'columns' && <ColumnsGame />}
      </Card>

      <StimuliCard />
    </div>
  )
}

/** Shared header for each game: name, one-line instruction and a restart. */
function GameHead({ title, hint, onRestart }: { title: string; hint: string; onRestart: () => void }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[14px] font-semibold">{title}</h2>
        <p className="mt-0.5 text-[12.5px] text-faint">{hint}</p>
      </div>
      <Button size="sm" onClick={onRestart}>
        <RotateCcw className="size-3.5" />
        Jogar de novo
      </Button>
    </div>
  )
}

/* ---------------------------------- Memória ---------------------------------- */

const MEMORY_SYMBOLS = ['🌟', '🌙', '☀️', '🍂', '🌊', '🍀']

type MemCard = { key: number; pair: string; label: string; text: boolean; strong: boolean }

function dealMemory(): MemCard[] {
  return shuffle([...MEMORY_SYMBOLS, ...MEMORY_SYMBOLS].map((symbol, key) => ({ key, pair: symbol, label: symbol, text: false, strong: false })))
}

/** A term and its meaning become two cards of the same pair. */
function dealTerms(pairs: MemoryPair[]): MemCard[] {
  return shuffle(
    pairs.flatMap((pair, i) => [
      { key: i * 2, pair: String(i), label: pair.term, text: true, strong: true },
      { key: i * 2 + 1, pair: String(i), label: pair.meaning, text: true, strong: false },
    ]),
  )
}

function MemoryGame() {
  const [source, setSource] = useState<'emojis' | 'terms' | 'topic'>('emojis')
  const [topic, setTopic] = useState('')
  const [topicRequest, setTopicRequest] = useState('')
  const profileMemory = useMemorySet(source === 'terms')
  const topicMemory = useTopicSet(source === 'topic' ? topicRequest : '')
  const active = source === 'topic' ? topicMemory : profileMemory
  const activeData = active.data
  const [cards, setCards] = useState<MemCard[]>(dealMemory)
  const [flipped, setFlipped] = useState<number[]>([])
  const [matched, setMatched] = useState<string[]>([])
  const [preview, setPreview] = useState(false)
  const [previewLeft, setPreviewLeft] = useState(5)
  const previewTimers = useRef<number[]>([])

  // A fresh deck stays face up for 5 seconds to be memorized, then it flips
  // down and is shuffled (the same calm pace as the rest of Brincar).
  function beginPreview() {
    previewTimers.current.forEach((t) => window.clearTimeout(t))
    previewTimers.current = []
    setPreview(true)
    setPreviewLeft(5)
    for (let left = 4; left >= 1; left--) {
      previewTimers.current.push(window.setTimeout(() => setPreviewLeft(left), (5 - left) * 1000))
    }
    previewTimers.current.push(
      window.setTimeout(() => {
        setPreview(false)
        setCards((c) => shuffle(c))
        setFlipped([])
        setMatched([])
      }, 5000),
    )
  }

  // Unmount: drop any pending preview timers with the component.
  useEffect(() => () => previewTimers.current.forEach((t) => window.clearTimeout(t)), [])

  // Switching the content deals a fresh deck (waiting for the AI set).
  useEffect(() => {
    const dealt = source === 'emojis' ? dealMemory() : activeData ? dealTerms(activeData.pairs) : []
    setCards(dealt)
    setFlipped([])
    setMatched([])
    if (dealt.length > 0) beginPreview()
    else {
      previewTimers.current.forEach((t) => window.clearTimeout(t))
      previewTimers.current = []
      setPreview(false)
    }
    // The intro preview runs per dealt deck.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, activeData])

  const busy = flipped.length === 2
  const totalPairs = new Set(cards.map((c) => c.pair)).size
  const done = totalPairs > 0 && matched.length === totalPairs

  // A finished board is one logged round (fire-and-forget) for Progresso.
  const loggedRef = useRef(false)
  useEffect(() => {
    if (!done) {
      loggedRef.current = false
      return
    }
    if (!loggedRef.current) {
      loggedRef.current = true
      logPlay({ game: 'memory', source, topic: source === 'topic' ? topicRequest : undefined, detail: totalPairs })
    }
  }, [done, source, topicRequest, totalPairs])

  function pick(key: number) {
    if (busy || preview) return
    const card = cards.find((c) => c.key === key)
    if (!card || flipped.includes(key) || matched.includes(card.pair)) return
    const next = [...flipped, key]
    setFlipped(next)
    if (next.length < 2) return
    const [a, b] = next.map((k) => cards.find((c) => c.key === k)!)
    if (a.pair === b.pair) {
      // Pairs stay open with a soft confirmation; no timers counting against.
      window.setTimeout(() => {
        setMatched((m) => [...m, a.pair])
        setFlipped([])
      }, 450)
    } else {
      // Wrong pair: come back face down slowly, without any penalty.
      window.setTimeout(() => setFlipped([]), 1100)
    }
  }

  function restart() {
    const dealt = source === 'emojis' ? dealMemory() : activeData ? dealTerms(activeData.pairs) : []
    setCards(dealt)
    setFlipped([])
    setMatched([])
    if (dealt.length > 0) beginPreview()
  }

  const withCards = source === 'emojis' || Boolean(activeData)

  return (
    <div>
      <GameHead title="Memória de pares" hint="Vire as cartas e junte as iguais. Sem tempo, sem pressa." onRestart={restart} />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-medium">Conteúdo:</span>
        {CONTENT_SOURCES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={source === item.id}
            onClick={() => setSource(item.id)}
            className={cx('h-8 rounded-control px-3 text-[12.5px] font-medium transition-colors', source === item.id ? 'bg-accent text-white' : 'border border-line-strong bg-surface text-muted hover:text-fg')}
          >
            {item.label}
          </button>
        ))}
        {source === 'terms' && <span className="text-[11.5px] text-faint">Pares gerados pela IA com o seu ano e suas matérias.</span>}
      </div>

      {source === 'topic' && (
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const value = topic.trim()
            if (value.length >= 2) setTopicRequest(value)
          }}
        >
          <Input className="w-full sm:w-[300px]" placeholder="Ex.: Segunda Guerra Mundial, sistema solar…" value={topic} maxLength={60} onChange={(e) => setTopic(e.target.value)} />
          <Button type="submit" variant="primary" disabled={topic.trim().length < 2 || active.isLoading}>
            Gerar com a IA
          </Button>
          <span className="w-full text-[11.5px] text-faint">Só assuntos escolares e adequados — o conteúdo respeita as leis e regras brasileiras.</span>
        </form>
      )}

      {source !== 'emojis' && active.isLoading && (
        <div className="mt-4 flex items-center gap-2 text-[13.5px] text-muted">
          <Spinner className="size-4" />
          {source === 'topic' ? 'Montando cartas sobre o seu assunto…' : 'Montando as cartas com a IA…'}
        </div>
      )}
      {source !== 'emojis' && active.isError && (
        <div className="mt-4 rounded-tile bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
          <p>{active.error instanceof Error ? active.error.message : 'Não consegui gerar as cartas agora.'}</p>
          <button type="button" onClick={() => setSource('emojis')} className="mt-1.5 font-medium underline">
            Voltar aos emojis
          </button>
        </div>
      )}

      {withCards && (
        <>
          {preview && (
            <p className="mt-4 rounded-tile bg-accent-soft px-3 py-2 text-[13.5px] font-medium text-accent">
              Memorize as cartas — viram e embaralham em <span className="font-bold">{previewLeft}</span>s…
            </p>
          )}
          <p className={cx('text-[13.5px] text-muted', preview ? 'mt-2' : 'mt-4')}>
            Pares: <span className="font-semibold text-fg">{matched.length} de {totalPairs}</span>
          </p>

          <div className={cx('mt-3 grid gap-2.5', cards[0]?.text ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-3 sm:grid-cols-4')}>
            {cards.map((card) => {
              const isMatched = matched.includes(card.pair)
              const isUp = preview || isMatched || flipped.includes(card.key)
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => pick(card.key)}
                  aria-label={isUp ? card.label : 'Carta virada'}
                  disabled={isMatched}
                  className={cx(
                    'flex items-center justify-center rounded-tile text-center transition-colors duration-300',
                    card.text ? 'min-h-[96px] p-2.5' : 'aspect-square text-[26px] sm:text-[30px]',
                    isMatched ? 'bg-success-soft' : isUp ? 'bg-accent-soft' : 'bg-surface-2 text-faint hover:bg-raised',
                  )}
                >
                  {isUp ? (
                    card.text ? (
                      <span className={cx('leading-snug', card.strong ? 'text-[13px] font-semibold text-fg' : 'text-[11.5px] text-muted')}>{card.label}</span>
                    ) : (
                      card.label
                    )
                  ) : (
                    '?'
                  )}
                </button>
              )
            })}
          </div>

          {done && <p className="mt-4 rounded-tile bg-success-soft px-3 py-2 text-[13.5px] font-medium text-success">Muito bem! Você encontrou todos os pares. 🎉</p>}
        </>
      )}
    </div>
  )
}

/* --------------------------------- Sequência --------------------------------- */

const PADS = [
  { name: 'azul', color: '#0b76c4' },
  { name: 'verde', color: '#128a5c' },
  { name: 'amarelo', color: '#eab308' },
  { name: 'rosa', color: '#db3a84' },
]

type SequencePhase = 'idle' | 'show' | 'input' | 'ok' | 'retry'

function SequenceGame() {
  const [seq, setSeq] = useState<number[]>([])
  const [phase, setPhase] = useState<SequencePhase>('idle')
  const [step, setStep] = useState<number | null>(null)
  const [flash, setFlash] = useState<number | null>(null)
  const [inputIdx, setInputIdx] = useState(0)
  const [message, setMessage] = useState('')
  const timers = useRef<number[]>([])

  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms))
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])

  // Playback: each pad glows at a calm pace, then it's the student's turn.
  useEffect(() => {
    if (phase !== 'show' || seq.length === 0) return
    let cancelled = false
    const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
    void (async () => {
      for (const pad of seq) {
        if (cancelled) return
        setStep(pad)
        await wait(800)
        if (cancelled) return
        setStep(null)
        await wait(400)
      }
      if (cancelled) return
      setPhase('input')
      setInputIdx(0)
    })()
    return () => {
      cancelled = true
    }
  }, [phase, seq])

  function start() {
    setMessage('')
    setFlash(null)
    setSeq([Math.floor(Math.random() * PADS.length)])
    setPhase('show')
  }

  function tap(pad: number) {
    if (phase !== 'input') return
    // Light the pressed pad for a moment so it's always clear which one was hit.
    setFlash(pad)
    later(() => setFlash(null), 450)
    if (seq[inputIdx] !== pad) {
      // Gentle miss: nothing is lost, we simply begin again.
      setPhase('retry')
      setMessage('Faltou pouco. Vamos começar de novo, sem pressa.')
      return
    }
    if (inputIdx + 1 < seq.length) {
      setInputIdx(inputIdx + 1)
      return
    }
    setPhase('ok')
    setMessage('Muito bem! Você acertou a sequência 🎉')
    logPlay({ game: 'sequence', detail: seq.length })
    later(() => {
      setSeq((s) => [...s, Math.floor(Math.random() * PADS.length)])
      setPhase('show')
      setMessage('')
    }, 1400)
  }

  return (
    <div>
      <GameHead title="Sequência de padrões" hint="Olhe a ordem das luzes e repita. Ela cresce devagar a cada rodada." onRestart={start} />

      <p className="mt-4 text-[13.5px] text-muted">
        Rodada: <span className="font-semibold text-fg">{seq.length > 0 ? seq.length : 1}</span>
      </p>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {PADS.map((pad, i) => {
          // Pads rest dark; only the sequence step, the student's own tap and
          // the celebration light them up, so there is never any ambiguity.
          const lit = step === i || flash === i || phase === 'ok'
          return (
            <button
              key={pad.name}
              type="button"
              aria-label={pad.name}
              onClick={() => tap(i)}
              disabled={phase !== 'input'}
              className={cx('h-20 rounded-card transition duration-200 sm:h-24', lit ? 'scale-[1.03] opacity-100' : 'opacity-40')}
              style={{ background: pad.color }}
            />
          )
        })}
      </div>

      <div className="mt-4 min-h-[44px]">
        {phase === 'idle' && (
          <Button variant="primary" onClick={start}>
            Começar
          </Button>
        )}
        {phase === 'retry' && (
          <Button variant="primary" onClick={start}>
            Começar de novo
          </Button>
        )}
        {(phase === 'ok' || phase === 'retry') && <p className="mt-3 text-[13.5px] font-medium text-muted">{message}</p>}
        {phase === 'input' && <p className="text-[13.5px] text-muted">Agora você: toque na mesma ordem.</p>}
      </div>
    </div>
  )
}

/* ------------------------------ Cores e formas ------------------------------ */

type Shape = 'circle' | 'square' | 'triangle' | 'star'
type Shaped = { shape: Shape; color: { name: string; hex: string } }

const SHAPE_COLORS = [
  { name: 'azul', hex: '#0b76c4' },
  { name: 'verde', hex: '#128a5c' },
  { name: 'amarelo', hex: '#eab308' },
  { name: 'rosa', hex: '#db3a84' },
]
const SHAPES: Shape[] = ['circle', 'square', 'triangle', 'star']

const pickOf = <T,>(items: T[]): T => items[Math.floor(Math.random() * items.length)]

function newShapeRound(): { target: Shaped; options: Shaped[] } {
  const target: Shaped = { shape: pickOf(SHAPES), color: pickOf(SHAPE_COLORS) }
  const options: Shaped[] = [target]
  while (options.length < 6) {
    const candidate: Shaped = { shape: pickOf(SHAPES), color: pickOf(SHAPE_COLORS) }
    if (!options.some((o) => o.shape === candidate.shape && o.color.hex === candidate.color.hex)) options.push(candidate)
  }
  return { target, options: shuffle(options) }
}

function ShapeGlyph({ shape, hex, className }: { shape: Shape; hex: string; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cx('size-10', className)} aria-hidden>
      {shape === 'circle' && <circle cx="24" cy="24" r="18" fill={hex} />}
      {shape === 'square' && <rect x="7" y="7" width="34" height="34" rx="7" fill={hex} />}
      {shape === 'triangle' && <polygon points="24,6 44,42 4,42" fill={hex} />}
      {shape === 'star' && <polygon points="24,4 29.5,17.5 44,19 33,29 36,44 24,36.5 12,44 15,29 4,19 18.5,17.5" fill={hex} />}
    </svg>
  )
}

function ShapesGame() {
  const [round, setRound] = useState(newShapeRound)
  const [roundNo, setRoundNo] = useState(1)
  const [hit, setHit] = useState<number | null>(null)
  const [miss, setMiss] = useState<number | null>(null)
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])

  function choose(index: number) {
    if (hit !== null || miss !== null) return
    const option = round.options[index]
    if (option.shape === round.target.shape && option.color.hex === round.target.color.hex) {
      setHit(index)
      logPlay({ game: 'shapes', detail: roundNo })
      timers.current.push(
        window.setTimeout(() => {
          setHit(null)
          setRoundNo((n) => n + 1)
          setRound(newShapeRound())
        }, 1100),
      )
    } else {
      // A wrong tap only dims the piece for a moment — no score, no scolding.
      setMiss(index)
      timers.current.push(window.setTimeout(() => setMiss(null), 700))
    }
  }

  function restart() {
    setRoundNo(1)
    setHit(null)
    setMiss(null)
    setRound(newShapeRound())
  }

  return (
    <div>
      <GameHead title="Cores e formas" hint="Toque na peça igual à amostra. Se errar, tudo bem: tente outra vez." onRestart={restart} />

      <div className="mt-4 flex items-center gap-4 rounded-tile bg-surface-2 p-4">
        <ShapeGlyph shape={round.target.shape} hex={round.target.color.hex} className="size-14 shrink-0" />
        <div className="min-w-0">
          <p className="text-[13.5px] font-semibold">Encontre a peça igual a esta</p>
          <p className="mt-0.5 text-[12.5px] text-faint">
            Rodada <span className="font-semibold text-muted">{roundNo}</span>
          </p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2.5">
        {round.options.map((option, i) => (
          <button
            key={`${option.shape}-${option.color.hex}`}
            type="button"
            onClick={() => choose(i)}
            aria-label={`${option.shape} ${option.color.name}`}
            className={cx(
              'grid aspect-square place-items-center rounded-tile transition-colors duration-300',
              hit === i ? 'bg-success-soft' : miss === i ? 'bg-surface-2 opacity-45' : 'bg-surface-2 hover:bg-raised',
            )}
          >
            <ShapeGlyph shape={option.shape} hex={option.color.hex} className="size-9" />
          </button>
        ))}
      </div>

      {hit !== null && <p className="mt-4 rounded-tile bg-success-soft px-3 py-2 text-[13.5px] font-medium text-success">Isso! Muito bem. ✨</p>}
    </div>
  )
}

/* --------------------------------- Colunas --------------------------------- */

/** Content options for the columns game: profile-based term pairs, or an
 *  assunto the student types — both come from the same AI pair endpoints. */
const COLUMN_SOURCES = [
  { id: 'terms', label: 'Termos das matérias' },
  { id: 'topic', label: 'Assunto à escolha' },
] as const

/** "Juntar as colunas": a column of terms and a column of meanings, both
 *  shuffled — tap one of each to join the pair. Calm by design: a miss only
 *  flashes the pieces, nothing is lost and there is no timer. */
function ColumnsGame() {
  const [source, setSource] = useState<'terms' | 'topic'>('terms')
  const [topic, setTopic] = useState('')
  const [topicRequest, setTopicRequest] = useState('')
  const profileSet = useMemorySet(source === 'terms')
  const topicSet = useTopicSet(source === 'topic' ? topicRequest : '')
  const active = source === 'topic' ? topicSet : profileSet
  const pairs = active.data?.pairs ?? []
  const [left, setLeft] = useState<number[]>([])
  const [right, setRight] = useState<number[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [matched, setMatched] = useState<number[]>([])
  const [miss, setMiss] = useState<{ left: number; right: number } | null>(null)
  const [hint, setHint] = useState('')
  const timers = useRef<number[]>([])
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms))
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])

  // (Re)deal both columns whenever the AI set arrives or the content changes.
  useEffect(() => {
    if (pairs.length === 0) return
    setLeft(shuffle(pairs.map((_, i) => i)))
    setRight(shuffle(pairs.map((_, i) => i)))
    setSelected(null)
    setMatched([])
    setMiss(null)
    setHint('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairs])

  const total = pairs.length
  const done = total > 0 && matched.length === total

  // A finished board is one logged round (fire-and-forget) for Progresso.
  const loggedRef = useRef(false)
  useEffect(() => {
    if (!done) {
      loggedRef.current = false
      return
    }
    if (!loggedRef.current) {
      loggedRef.current = true
      logPlay({ game: 'columns', source, topic: source === 'topic' ? topicRequest : undefined, detail: total })
    }
  }, [done, source, topicRequest, total])

  function tapLeft(id: number) {
    if (matched.includes(id)) return
    setSelected(id)
    setHint('')
  }

  function tapRight(id: number) {
    if (matched.includes(id)) return
    if (selected === null) {
      setHint('Toque primeiro num termo da coluna da esquerda.')
      return
    }
    if (selected === id) {
      setMatched((m) => [...m, id])
      setSelected(null)
      setMiss(null)
      setHint('')
      return
    }
    // A wrong pair only flashes both pieces — the selection stays, no penalty.
    setMiss({ left: selected, right: id })
    setHint('Esse não é o par certo — tente outro.')
    later(() => setMiss(null), 900)
  }

  function restart() {
    if (total === 0) return
    setLeft(shuffle(pairs.map((_, i) => i)))
    setRight(shuffle(pairs.map((_, i) => i)))
    setSelected(null)
    setMatched([])
    setMiss(null)
    setHint('')
  }

  return (
    <div>
      <GameHead title="Juntar as colunas" hint="Toque num termo e depois no significado dele. Um par de cada vez, sem cronômetro." onRestart={restart} />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-medium">Conteúdo:</span>
        {COLUMN_SOURCES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={source === item.id}
            onClick={() => setSource(item.id)}
            className={cx('h-8 rounded-control px-3 text-[12.5px] font-medium transition-colors', source === item.id ? 'bg-accent text-white' : 'border border-line-strong bg-surface text-muted hover:text-fg')}
          >
            {item.label}
          </button>
        ))}
        {source === 'terms' && <span className="text-[11.5px] text-faint">Pares gerados pela IA com o seu ano e suas matérias.</span>}
      </div>

      {source === 'topic' && (
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const value = topic.trim()
            if (value.length >= 2) setTopicRequest(value)
          }}
        >
          <Input className="w-full sm:w-[300px]" placeholder="Ex.: Revolução Industrial, mitologia grega…" value={topic} maxLength={60} onChange={(e) => setTopic(e.target.value)} />
          <Button type="submit" variant="primary" disabled={topic.trim().length < 2 || active.isLoading}>
            Gerar com a IA
          </Button>
          <span className="w-full text-[11.5px] text-faint">Só assuntos escolares e adequados — o conteúdo respeita as leis e regras brasileiras.</span>
        </form>
      )}

      {source === 'terms' && active.isLoading && (
        <div className="mt-4 flex items-center gap-2 text-[13.5px] text-muted">
          <Spinner className="size-4" />
          Montando as colunas com a IA…
        </div>
      )}
      {source === 'terms' && active.isError && (
        <div className="mt-4 rounded-tile bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
          <p>{active.error instanceof Error ? active.error.message : 'Não consegui montar as colunas agora.'}</p>
          <button type="button" onClick={() => setSource('topic')} className="mt-1.5 font-medium underline">
            Escolher um assunto à mão
          </button>
        </div>
      )}

      {total > 0 && (
        <>
          <p className="mt-4 text-[13.5px] text-muted">
            Pares: <span className="font-semibold text-fg">{matched.length} de {total}</span>
          </p>

          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-4">
            <div className="flex flex-col gap-2.5">
              <p className="text-[11.5px] font-semibold uppercase tracking-wide text-faint">Termos</p>
              {left.map((id) => {
                const isMatched = matched.includes(id)
                const isSelected = selected === id
                const isMiss = miss?.left === id
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={isMatched}
                    onClick={() => tapLeft(id)}
                    className={cx(
                      'min-h-[52px] rounded-tile px-3 py-2.5 text-left text-[13.5px] leading-snug transition-colors duration-300',
                      isMatched ? 'bg-success-soft text-success' : isMiss ? 'bg-danger-soft text-danger' : isSelected ? 'bg-accent text-white' : 'bg-surface-2 text-fg hover:bg-raised',
                    )}
                  >
                    {pairs[id].term}
                  </button>
                )
              })}
            </div>
            <div className="flex flex-col gap-2.5">
              <p className="text-[11.5px] font-semibold uppercase tracking-wide text-faint">Significados</p>
              {right.map((id) => {
                const isMatched = matched.includes(id)
                const isMiss = miss?.right === id
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={isMatched}
                    onClick={() => tapRight(id)}
                    className={cx(
                      'min-h-[52px] rounded-tile px-3 py-2.5 text-left text-[13.5px] leading-snug transition-colors duration-300',
                      isMatched ? 'bg-success-soft text-success' : isMiss ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-fg hover:bg-raised',
                    )}
                  >
                    {pairs[id].meaning}
                  </button>
                )
              })}
            </div>
          </div>

          <p className="mt-3 min-h-[20px] text-[13px] text-muted">{hint}</p>
          {done && <p className="mt-2 rounded-tile bg-success-soft px-3 py-2 text-[13.5px] font-medium text-success">Muito bem! Você juntou todas as colunas. 🎉</p>}
        </>
      )}
    </div>
  )
}

/* ------------------------------ Estímulos ---------------------------- */

/** Quick control at the bottom of Brincar: the calm-mode toggle the whole app
 *  respects. Progress and profile live in the teacher area and in
 *  Configurações → Seu perfil. */
function StimuliCard() {
  const { data: me } = useMe()
  const toast = useToast()
  const pickCalm = useApiMutation((calm: boolean) => api('/me/calm', { method: 'PUT', json: { calm } }), ['me'], {
    onSuccess: () => toast('Estímulos atualizados'),
  })

  if (!me) return null
  const chip = (on: boolean) =>
    cx('h-9 rounded-control px-3.5 text-[13.5px] font-medium transition-colors', on ? 'bg-accent text-white' : 'border border-line-strong bg-surface text-muted hover:text-fg')

  return (
    <Card className="mt-4 p-5">
      <div className="flex items-start gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-accent-soft text-accent">
          <Eye className="size-4.5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold">Estímulos</h2>
          <p className="mt-0.5 text-[12.5px] text-faint">O modo calmo reduz animações e movimentos do app inteiro — para quem precisa de menos estímulo.</p>
        </div>
      </div>

      <p className="mt-5 text-[13px] font-medium">Modo calmo</p>
      <div className="mt-2.5 flex gap-2">
        {(
          [
            [false, 'Normal'],
            [true, 'Modo calmo'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={me.calm === value}
            disabled={pickCalm.isPending}
            onClick={() => pickCalm.mutate(value)}
            className={chip(me.calm === value)}
          >
            {label}
          </button>
        ))}
      </div>
    </Card>
  )
}
