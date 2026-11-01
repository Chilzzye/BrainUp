import { BookOpen, Plus, Sparkles, Upload } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'

import { DeckCard } from '../components/DeckCard'
import { PageTabs, usePageTab } from '../components/PageTabs'
import { Button, Dialog, EmptyState, Field, Input, Select, Skeleton, Textarea, useFieldId, useToast } from '../components/ui'
import { api, useApiMutation, useDecks, useMe } from '../lib/api'
import { cx } from '../lib/cx'
import { solidTile } from '../lib/hue'
import { INTERESTS, type ClassDeck, type Deck } from '../../shared/types'
import { BooksPage } from './Books'

/** Baralhos publicados pelo professor para a turma: o aluno puxa uma cópia
 *  para os próprios cartões (some quando a turma não tem nada publicado). */
function ClassDeckShelf() {
  const toast = useToast()
  const { data, isLoading } = useQuery({
    queryKey: ['classDecks'],
    queryFn: () => api<{ items: ClassDeck[] }>('/study/class-decks'),
    staleTime: 30_000,
  })
  const items = data?.items ?? []
  const addDeck = useApiMutation(
    (id: string) => api<{ ok: boolean; already: boolean }>(`/study/class-decks/${id}/import`, { method: 'POST' }),
    ['decks', 'classDecks'],
    {
      onSuccess: (result) => toast(result.already ? 'Você já tem este baralho' : 'Baralho adicionado aos seus cartões'),
    },
  )
  if (isLoading || items.length === 0) return null
  return (
    <section className="mt-8 rounded-card bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold">Baralhos da turma 📚</h2>
        <span className="text-[12.5px] text-faint">publicados pelo professor</span>
      </div>
      <p className="mt-1 text-[12.5px] leading-snug text-muted">
        Ao adicionar, o baralho vira um baralho seu: você pode estudar, revisar e até editar os cartões.
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {items.map((deck) => (
          <li key={deck.id} className="flex items-center justify-between gap-3 rounded-tile bg-surface-2 px-3 py-2.5">
            <span className="min-w-0">
              <span className="block truncate text-[13.5px] font-medium">{deck.title}</span>
              <span className="text-[11.5px] text-faint">
                {deck.cardCount} cartão(es)
                {deck.interest ? ` · ${deck.interest}` : ''}
              </span>
            </span>
            <Button variant="secondary" disabled={deck.imported || addDeck.isPending} onClick={() => addDeck.mutate(deck.id)}>
              {deck.imported ? 'Com você' : <Plus className="size-4" />}
              {deck.imported ? '' : ' Adicionar'}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

const TABS = [
  { value: 'baralhos', label: '📚 Baralhos' },
  { value: 'livros', label: '📖 Livros' },
]

export function Library() {
  const { data: me } = useMe()
  const { data, isLoading } = useDecks()
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const { tab, setTab } = usePageTab(TABS)
  const decks = data?.items ?? []
  const selected = me?.interests ?? []
  const saveInterests = useApiMutation(
    (next: string[]) => api<{ interests: string[] }>('/me/interests', { method: 'PUT', json: { interests: next } }),
    ['me'],
  )
  function toggleInterest(name: string) {
    saveInterests.mutate(selected.includes(name) ? selected.filter((i) => i !== name) : [...selected, name])
  }

  // Livros virou um segmento de Cartões.
  if (tab === 'livros') {
    return (
      <div>
        <PageTabs tabs={TABS} value={tab} onChange={setTab} />
        <BooksPage />
      </div>
    )
  }
  const tagged = INTERESTS.filter((name) => decks.some((d) => d.interest === name)).map((name) => ({
    name,
    items: decks.filter((d) => d.interest === name),
  }))
  const others = decks.filter((d) => !d.interest || !(INTERESTS as readonly string[]).includes(d.interest))
  const groups = others.length > 0 ? [...tagged, { name: 'Outros', items: others }] : tagged
  // Fila de revisão espaçada: baralhos com cartões pendentes, mais atrasados primeiro.
  const dueDecks = decks.filter((d) => d.dueCount > 0).sort((a, b) => b.dueCount - a.dueCount)
  const totalDue = dueDecks.reduce((n, d) => n + d.dueCount, 0)

  return (
    <div>
      <PageTabs tabs={TABS} value={tab} onChange={setTab} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em]">Cartões</h1>
          <p className="mt-1 text-[14.5px] text-muted">Seus baralhos, agrupados por tema.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setImporting(true)}>
            <Upload />
            Importar
          </Button>
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus />
            Novo baralho
          </Button>
        </div>
      </div>

      <section className="mt-8 rounded-card bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold">Seus interesses</h2>
          <span className="text-[12.5px] text-faint">
            {selected.length > 0 ? `${selected.length} de ${INTERESTS.length} escolhidos` : 'A BrainUp adapta seus estudos ao que você gosta'}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {INTERESTS.map((name) => {
            const on = selected.includes(name)
            return (
              <button
                key={name}
                type="button"
                aria-pressed={on}
                onClick={() => toggleInterest(name)}
                className={cx('h-8 rounded-control px-3 text-[13px] font-medium transition-colors', on ? 'bg-accent text-white' : 'bg-surface-2 text-muted hover:text-fg')}
              >
                {name}
              </button>
            )
          })}
        </div>
        {selected.length === 0 && (
          <p className="mt-2 text-[12.5px] text-faint">Escolha o que você gosta: com isso, o Início monta as recomendações “Para você” e sua biblioteca se organiza por tema.</p>
        )}
      </section>

      <ClassDeckShelf />

      {!isLoading && dueDecks.length > 0 && (
        <section className="mt-8 rounded-card bg-surface p-4 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold">Fila de revisão 🃏</h2>
            <span className="inline-flex items-center gap-2.5">
              <span className="text-[12.5px] text-faint tabular-nums">{totalDue} {totalDue === 1 ? 'cartão' : 'cartões'} pendente{totalDue === 1 ? '' : 's'} hoje</span>
              <Link
                to="/revisar"
                className="inline-flex h-8 items-center rounded-tile bg-accent px-3 text-[12.5px] font-semibold text-white transition-colors hover:opacity-90"
              >
                Revisar todos agora
              </Link>
            </span>
          </div>
          <p className="mt-1 text-[12.5px] leading-snug text-muted">
            A repetição espaçada traz de volta os cartões que você ainda não dominou — comece pelos mais atrasados.
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {dueDecks.map((deck) => (
              <li key={deck.id}>
                <Link
                  to={`/decks/${deck.id}/learn`}
                  className="flex items-center justify-between gap-3 rounded-tile bg-surface-2 px-3 py-2.5 transition-colors hover:bg-accent-soft"
                >
                  <span className="inline-flex min-w-0 items-center gap-2.5">
                    <span
                      className="grid size-7 shrink-0 place-items-center rounded-[9px] text-[12px] font-bold"
                      style={{ ...solidTile(deck.hue) }}
                    >
                      {deck.title[0]?.toUpperCase()}
                    </span>
                    <span className="truncate text-[13.5px] font-medium">{deck.title}</span>
                  </span>
                  <span className="shrink-0 text-[12.5px] text-muted tabular-nums">{deck.dueCount} para revisar →</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="mt-10 text-[14px] font-semibold text-muted">Seus baralhos</h2>
      {isLoading && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[168px] rounded-card" />
          ))}
        </div>
      )}
      {!isLoading &&
        groups.map((group, gi) => (
          <div key={group.name} className="mt-4">
            <p className="text-[13px] font-medium text-accent">{group.name}</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {group.items.map((d, i) => (
                <DeckCard key={d.id} deck={d} index={i} />
              ))}
              {gi === groups.length - 1 && (
                <button
                  type="button"
                  onClick={() => setCreating(true)}
                  className="flex h-[168px] flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-line-strong text-muted transition-colors hover:border-accent hover:text-accent"
                >
                  <Plus className="size-5" />
                  <span className="text-[14px] font-medium">Novo baralho</span>
                </button>
              )}
            </div>
          </div>
        ))}
      {!isLoading && decks.length === 0 && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="flex h-[168px] flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-line-strong text-muted transition-colors hover:border-accent hover:text-accent"
          >
            <Plus className="size-5" />
            <span className="text-[14px] font-medium">Novo baralho</span>
          </button>
        </div>
      )}
      {data && decks.length === 0 && <EmptyState icon={<BookOpen />} title="Sua biblioteca está vazia" description="Crie um baralho e adicione alguns cartões para começar." />}

      <NewDeckDialog open={creating} onClose={() => setCreating(false)} />
      <ImportDialog open={importing} onClose={() => setImporting(false)} />
    </div>
  )
}

function FieldInput(props: React.ComponentPropsWithoutRef<typeof Input>) {
  const id = useFieldId()
  return <Input id={id} {...props} />
}
function FieldTextarea(props: React.ComponentPropsWithoutRef<typeof Textarea>) {
  const id = useFieldId()
  return <Textarea id={id} {...props} />
}

export function parseCards(text: string) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [term, ...rest] = line.split(/\s+[-–—:]\s+|\t/)
      return { term: term.trim(), definition: rest.join(' ').trim() }
    })
    .filter((c) => c.term && c.definition)
}

export function NewDeckDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [interest, setInterest] = useState('')
  const [cardsText, setCardsText] = useState('')
  const [tab, setTab] = useState<'manual' | 'ai'>('manual')
  const [aiText, setAiText] = useState('')
  const { data: me } = useMe()
  const interests = me?.interests ?? []
  const generate = useApiMutation(
    () => api<{ cards: { term: string; definition: string }[] }>('/ai/cards', { method: 'POST', json: { text: aiText } }),
    [],
    {
      onSuccess: (result) => {
        setCardsText(result.cards.map((card) => `${card.term} - ${card.definition}`).join('\n'))
        setAiText('')
        setTab('manual')
        toast(`${result.cards.length} cartões gerados — revise e clique em Criar`)
      },
    },
  )
  const create = useApiMutation(
    () => api<{ deck: Deck }>('/decks', { method: 'POST', json: { title, description, interest: interest || null, cards: parseCards(cardsText) } }),
    ['decks', 'me'],
    {
      onSuccess: (result) => {
        toast('Baralho criado')
        onClose()
        setTitle('')
        setDescription('')
        setInterest('')
        setCardsText('')
        navigate(`/decks/${result.deck.id}`)
      },
    },
  )
  const parsed = parseCards(cardsText)

  function submit(e: FormEvent) {
    e.preventDefault()
    create.mutate(undefined)
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Novo baralho"
      width={600}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form="new-deck" loading={create.isPending} disabled={!title.trim()}>
            Criar{parsed.length > 0 ? ` com ${parsed.length} cartões` : ''}
          </Button>
        </>
      }
    >
      <form id="new-deck" onSubmit={submit} className="grid gap-4">
        <Field label="Título">
          <FieldInput required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Biologia celular" />
        </Field>
        <Field label="Descrição">
          <FieldInput value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Opcional" />
        </Field>
        <Field label="Tema" hint="Em qual interesse do aluno este baralho se encaixa. A biblioteca usa isso para organizar e recomendar.">
          <Select value={interest} onChange={(e) => setInterest(e.target.value)}>
            <option value="">Sem tema</option>
            {INTERESTS.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid h-9 grid-cols-2 rounded-control bg-surface-2 p-1 text-[13px] font-medium">
          <button
            type="button"
            onClick={() => setTab('manual')}
            className={cx('rounded-[10px] transition-colors', tab === 'manual' ? 'bg-surface shadow-card' : 'text-muted')}
          >
            Manual
          </button>
          <button
            type="button"
            onClick={() => setTab('ai')}
            className={cx('rounded-[10px] transition-colors', tab === 'ai' ? 'bg-surface shadow-card' : 'text-muted')}
          >
            Gerar com IA
          </button>
        </div>
        {tab === 'manual' ? (
          <Field label="Cartões" hint="Um por linha, termo e definição separados por hífen, dois-pontos ou tabulação. Você também pode adicionar depois.">
            <FieldTextarea value={cardsText} onChange={(e) => setCardsText(e.target.value)} placeholder={'hola - olá\ngracias - obrigado'} className="min-h-[120px] font-mono text-[13px]" />
          </Field>
        ) : (
          <div>
            <Field
              label="Conteúdo da aula"
              hint={`Cole o texto (anotações, apostila, transcrição) e a IA extrai os cartões${interests.length ? `, adaptando as explicações aos seus interesses: ${interests.join(', ')}` : ''}.`}
            >
              <FieldTextarea value={aiText} onChange={(e) => setAiText(e.target.value)} placeholder={'Mitocôndria é a organela responsável pela respiração celular, que produz ATP...'} className="min-h-[140px]" />
            </Field>
            <div className="mt-3 flex items-center gap-3">
              <Button variant="primary" loading={generate.isPending} disabled={aiText.trim().length < 40} onClick={() => generate.mutate(undefined)}>
                <Sparkles />
                Gerar cartões
              </Button>
              <span className="text-[12px] text-faint">Revise antes de criar</span>
            </div>
            {generate.error && <p className="mt-2 text-[13px] text-danger">{generate.error.message}</p>}
          </div>
        )}
        {create.error && <p className="text-[13px] text-danger">{create.error.message}</p>}
      </form>
    </Dialog>
  )
}

/** Importar arquivo: CSV do Excel (Frente;Verso), TSV do Anki ou texto com
 *  uma linha por cartão. O servidor lê o formato e cria o baralho novo. */
function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const create = useApiMutation(
    () => api<{ deck: Deck; added: number }>('/decks/import', { method: 'POST', json: { title: title.trim() || undefined, text } }),
    ['decks', 'me'],
    {
      onSuccess: (result) => {
        toast(`${result.added} cartões importados`)
        onClose()
        setText('')
        setTitle('')
        setFileName('')
        navigate(`/decks/${result.deck.id}`)
      },
    },
  )

  async function pickFile(file: File | undefined) {
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      toast('Arquivo muito grande — máximo 2 MB.')
      return
    }
    setText(await file.text())
    setFileName(file.name)
    if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 80))
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Importar baralho"
      width={600}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={create.isPending} disabled={!text.trim()} onClick={() => create.mutate(undefined)}>
            Importar
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Título do baralho">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Em branco = nome do arquivo" />
        </Field>
        <Field
          label="Arquivo"
          hint="CSV do Excel (Frente;Verso), arquivo exportado do Anki, ou texto com uma linha por cartão no formato “termo - definição”."
        >
          <div className="flex items-center gap-2">
            <input
              ref={fileInput}
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/plain"
              className="hidden"
              onChange={(e) => {
                void pickFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <Button type="button" onClick={() => fileInput.current?.click()}>
              <Upload />
              Escolher arquivo
            </Button>
            {fileName && <span className="min-w-0 truncate text-[12.5px] text-muted">{fileName}</span>}
          </div>
        </Field>
        <Field label="Ou cole o conteúdo aqui">
          <FieldTextarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="min-h-[160px]"
            placeholder={'Frente;Verso\nMitocôndria;Organela que produz ATP'}
          />
        </Field>
        {create.error && <p className="text-[13px] text-danger">{create.error.message}</p>}
      </div>
    </Dialog>
  )
}
