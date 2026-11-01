import { ArrowLeft, Brain, Check, Download, Image as ImageIcon, Layers, Link2, MoreHorizontal, Pencil, Plus, Share2, Shuffle, Trash2, X } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { ProgressRing } from '../components/DeckCard'
import { Button, ConfirmDialog, Dialog, Field, Input, Menu, Select, Spinner, Textarea, useFieldId, useToast } from '../components/ui'
import { api, uploadCardImage, useApiMutation, useDeck, useMe } from '../lib/api'
import { cx } from '../lib/cx'
import { relativeTime } from '../lib/format'
import { parseCards } from './Library'
import { INTERESTS, MODE_LABEL, type Card } from '../../shared/types'

const modes = [
  { key: 'flashcards', label: 'Cartões', detail: 'Vire os cartões e separe o que você já sabe', icon: Layers },
  { key: 'learn', label: 'Aprender', detail: 'Múltipla escolha, focada nos cartões mais fracos', icon: Brain },
  { key: 'match', label: 'Associar', detail: 'Associe termos e definições contra o relógio', icon: Shuffle },
] as const

/** Próxima revisão vinda do agendador FSRS: vencido, hoje ou em X dias. */
function dueLabel(nextDue: number | null): string {
  if (nextDue === null) return 'novo'
  const days = Math.ceil((nextDue - Date.now()) / 86_400_000)
  if (days <= 0) return 'vencido'
  if (days === 1) return 'amanhã'
  if (days < 30) return `em ${days}d`
  return `em ${Math.round(days / 30)}m`
}

export function Deck() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { data, isLoading, error } = useDeck(id)
  const { data: me } = useMe()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editingCard, setEditingCard] = useState<Card | null>(null)
  const [sharing, setSharing] = useState(false)

  const remove = useApiMutation(() => api(`/decks/${id}`, { method: 'DELETE' }), ['decks', 'stats', 'me'], { onSuccess: () => navigate('/') })
  const removeCard = useApiMutation((cardId: string) => api(`/decks/${id}/cards/${cardId}`, { method: 'DELETE' }), ['deck', 'decks'])
  const imageMutation = useApiMutation((input: { cardId: string; file: File }) => uploadCardImage(id!, input.cardId, input.file), ['deck'], { onSuccess: () => toast('Imagem adicionada') })
  const removeImage = useApiMutation((cardId: string) => api(`/decks/${id}/cards/${cardId}/image`, { method: 'DELETE' }), ['deck'])
  const fileInput = useRef<HTMLInputElement>(null)
  const [imageTarget, setImageTarget] = useState<string | null>(null)
  // Exportar volta o arquivo pelo Content-Disposition — é o download do mesmo.
  const exportDeck = (format: 'csv' | 'anki') => {
    window.location.href = `/api/decks/${id}/export?format=${format}`
  }

  if (isLoading) {
    return (
      <div className="grid min-h-[50vh] place-items-center">
        <Spinner />
      </div>
    )
  }
  // Baralho inexistente (ou apagado): sem isto a página ficava em loading para
  // sempre, porque `data` nunca chega quando a API responde 404.
  if (!data || error) {
    return (
      <div className="grid min-h-[50vh] place-items-center text-center">
        <div>
          <p className="text-[44px]">🧩</p>
          <h1 className="mt-3 text-[24px] font-bold tracking-tight">Baralho não encontrado</h1>
          <p className="mt-2 max-w-sm text-[14px] text-muted">
            {error?.message ?? 'Este baralho não existe ou foi apagado.'}
          </p>
          <Button className="mt-5" onClick={() => navigate('/cartoes')}>
            <ArrowLeft />
            Voltar para Cartões
          </Button>
        </div>
      </div>
    )
  }
  const { deck, cards, sessions } = data
  const weak = cards.filter((c) => c.progress.mastery < 40).length

  return (
    <div>
      <Link to="/cartoes" className="inline-flex h-8 items-center gap-1.5 text-[13.5px] text-muted hover:text-fg">
        <ArrowLeft className="size-4" />
        Cartões
      </Link>

      <header className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="relative grid place-items-center">
            <ProgressRing value={deck.mastery} size={64} stroke={5} hue={deck.hue} />
            <span className="absolute text-[13px] font-bold tabular-nums">{deck.mastery}%</span>
          </div>
          <div>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">{deck.title}</h1>
            {deck.description && <p className="mt-1 max-w-xl text-[14.5px] text-muted">{deck.description}</p>}
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-faint">
              <span>{deck.cardCount} cartões</span>
              <span>{deck.mastered} dominados</span>
              {weak > 0 && <span className="text-warning">{weak} ainda aprendendo</span>}
              {deck.lastStudiedAt && <span>Estudado {relativeTime(deck.lastStudiedAt)}</span>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={() => setAdding(true)}>
            <Plus />
            Adicionar cartões
          </Button>
          <Menu
            trigger={
              <Button size="icon" aria-label="Mais">
                <MoreHorizontal />
              </Button>
            }
            items={[
              { label: 'Editar baralho', icon: <Pencil />, onSelect: () => setEditing(true) },
              { label: 'Compartilhar', icon: <Share2 />, onSelect: () => setSharing(true) },
              { label: 'Exportar CSV (Excel)', icon: <Download />, onSelect: () => exportDeck('csv') },
              { label: 'Exportar para Anki', icon: <Download />, onSelect: () => exportDeck('anki') },
              { label: 'Excluir baralho', icon: <Trash2 />, danger: true, onSelect: () => setDeleting(true) },
            ]}
          />
        </div>
      </header>

      <div className="mt-8 grid gap-3 sm:grid-cols-3">
        {modes.map(({ key, label, detail, icon: Icon }) => {
          const disabled = cards.length < (key === 'match' ? 3 : key === 'learn' ? 4 : 1)
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => navigate(`/decks/${deck.id}/${key}`)}
              className="group flex h-[108px] flex-col justify-between rounded-card bg-surface p-4 text-left shadow-card transition-[box-shadow,transform] hover:-translate-y-0.5 hover:shadow-pop disabled:pointer-events-none disabled:opacity-50"
            >
              <span className="grid size-9 place-items-center rounded-[12px] bg-accent-soft text-accent">
                <Icon className="size-4" />
              </span>
              <span>
                <span className="block text-[15px] font-semibold">{label}</span>
                <span className="block text-[12.5px] text-muted">{disabled ? `Precisa de pelo menos ${key === 'match' ? 3 : 4} cartões` : detail}</span>
              </span>
            </button>
          )
        })}
      </div>

      <div className="mt-10 flex items-center justify-between">
        <h2 className="text-[14px] font-semibold text-muted">Cartões</h2>
        {sessions[0] && (
          <span className="text-[13px] text-faint">
            Última sessão: {sessions[0].accuracy}% em {MODE_LABEL[sessions[0].mode]}
          </span>
        )}
      </div>
      <ul className="mt-3 flex flex-col gap-2">
        {/* Empilhado no celular: as 3 colunas de desktop não cabem em 373px
            (a linha de stats sozinha tem ~284px e a página rolar 231px para a
            direita); acima de sm o grid de 3 colunas volta. */}
        {cards.map((card, i) => (
          <li key={card.id} className="group flex flex-col items-stretch gap-3 rounded-card bg-surface px-5 py-3.5 shadow-card sm:grid sm:grid-cols-[1fr_1fr_auto] sm:items-center sm:gap-4">
            <div className="flex items-start gap-4">
              <span className="w-6 shrink-0 pt-0.5 text-[12px] tabular-nums text-faint">{i + 1}</span>
              <div className="min-w-0">
                <p className="text-[15px] font-medium leading-snug">{card.term}</p>
                {card.hasImage && <img src={`/api/decks/${deck.id}/cards/${card.id}/image`} alt={`Imagem do cartão: ${card.term}`} className="mt-2 h-20 w-28 rounded-[12px] object-cover" />}
              </div>
            </div>
            <p className="border-t border-line pt-3 text-[14.5px] leading-snug text-muted sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">{card.definition}</p>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                {me?.capabilities.files && (
                  <button
                    type="button"
                    aria-label={card.hasImage ? 'Remover imagem' : 'Adicionar imagem'}
                    onClick={() => {
                      if (card.hasImage) removeImage.mutate(card.id)
                      else {
                        setImageTarget(card.id)
                        fileInput.current?.click()
                      }
                    }}
                    className={cx('grid size-8 place-items-center rounded-tile text-faint hover:bg-surface-2 hover:text-fg', card.hasImage && 'text-accent')}
                  >
                    <ImageIcon className="size-4" />
                  </button>
                )}
                <button type="button" aria-label="Editar cartão" onClick={() => setEditingCard(card)} className="grid size-8 place-items-center rounded-tile text-faint hover:bg-surface-2 hover:text-fg">
                  <Pencil className="size-4" />
                </button>
                <button type="button" aria-label="Excluir cartão" onClick={() => removeCard.mutate(card.id)} className="grid size-8 place-items-center rounded-tile text-faint hover:bg-surface-2 hover:text-danger">
                  <Trash2 className="size-4" />
                </button>
              </div>
              <span className="w-[72px] text-right text-[12px] text-faint" title="Próxima revisão (curva FSRS)">
                {dueLabel(card.progress.nextDue)}
              </span>
              <span className="w-[88px] text-right"><MasteryPill value={card.progress.mastery} /></span>
            </div>
          </li>
        ))}
        {cards.length === 0 && (
          <li className="rounded-card border-2 border-dashed border-line-strong py-12 text-center">
            <p className="text-[15px] font-medium">Nenhum cartão ainda</p>
            <Button variant="primary" className="mt-4" onClick={() => setAdding(true)}>
              <Plus />
              Adicionar cartões
            </Button>
          </li>
        )}
      </ul>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file && imageTarget) imageMutation.mutate({ cardId: imageTarget, file })
          e.target.value = ''
        }}
      />

      <ShareDialog open={sharing} onClose={() => setSharing(false)} deckId={deck.id} token={deck.shareToken} />
      <AddCardsDialog open={adding} onClose={() => setAdding(false)} deckId={deck.id} />
      <EditDeckDialog open={editing} onClose={() => setEditing(false)} deckId={deck.id} title={deck.title} description={deck.description ?? ''} interest={deck.interest ?? ''} />
      <EditCardDialog card={editingCard} deckId={deck.id} onClose={() => setEditingCard(null)} />
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={() => remove.mutate(undefined)}
        loading={remove.isPending}
        title={`Excluir ${deck.title}?`}
        description="Todos os cartões, o progresso e o histórico de sessões serão removidos."
      />
    </div>
  )
}

export function MasteryPill({ value }: { value: number }) {
  const tone = value >= 80 ? 'bg-success-soft text-success' : value >= 40 ? 'bg-warning-soft text-warning' : value > 0 ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-faint'
  const label = value >= 80 ? 'Dominado' : value >= 40 ? 'Aprendendo' : value > 0 ? 'Fraco' : 'Novo'
  return <span className={cx('inline-flex h-6 items-center gap-1 rounded-[8px] px-2 text-[12px] font-medium', tone)}>{value >= 80 && <Check className="size-3" />}{label}</span>
}

function FieldInput(props: React.ComponentPropsWithoutRef<typeof Input>) {
  const id = useFieldId()
  return <Input id={id} {...props} />
}
function FieldTextarea(props: React.ComponentPropsWithoutRef<typeof Textarea>) {
  const id = useFieldId()
  return <Textarea id={id} {...props} />
}

/** Compartilhar por link público: gera/desliga o token e mostra o link para
 *  copiar. O link abre /baralho/<token> em qualquer navegador, sem conta. */
function ShareDialog({ open, onClose, deckId, token }: { open: boolean; onClose: () => void; deckId: string; token: string | null }) {
  const toast = useToast()
  const link = token ? `${window.location.origin}/baralho/${token}` : ''
  const enable = useApiMutation(() => api<{ token: string }>(`/decks/${deckId}/share`, { method: 'POST' }), ['deck'], {
    onSuccess: () => toast('Link público criado'),
  })
  const disable = useApiMutation(() => api(`/decks/${deckId}/share`, { method: 'DELETE' }), ['deck'], {
    onSuccess: () => toast('Link público desligado'),
  })
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Compartilhar baralho"
      width={520}
      footer={
        <>
          {token && (
            <Button variant="ghost" onClick={() => disable.mutate(undefined)} loading={disable.isPending}>
              Desligar link
            </Button>
          )}
          <Button variant="primary" onClick={onClose}>
            Concluir
          </Button>
        </>
      }
    >
      {token ? (
        <div>
          <p className="text-[14px] leading-relaxed text-muted">
            Qualquer pessoa com este link abre o baralho para ver os cartões — somente leitura, sem o seu progresso. Desligar o link bloqueia o acesso na hora.
          </p>
          <div className="mt-4 flex gap-2">
            <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Link público do baralho" />
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link)
                  toast('Link copiado')
                } catch {
                  toast('Não consegui copiar — selecione o link e copie à mão')
                }
              }}
            >
              <Link2 />
              Copiar
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <p className="text-[14px] leading-relaxed text-muted">
            Gere um link para qualquer pessoa ver estes cartões sem conta — para estudar junto, revisar com alguém ou mandar num grupo.
          </p>
          <Button className="mt-4" variant="primary" onClick={() => enable.mutate(undefined)} loading={enable.isPending}>
            <Share2 />
            Gerar link público
          </Button>
          {enable.error && <p className="mt-3 text-[13px] text-danger">{enable.error.message}</p>}
        </div>
      )}
    </Dialog>
  )
}

function AddCardsDialog({ open, onClose, deckId }: { open: boolean; onClose: () => void; deckId: string }) {
  const toast = useToast()
  const [rows, setRows] = useState([{ term: '', definition: '' }])
  const [bulk, setBulk] = useState('')
  const [tab, setTab] = useState<'one' | 'bulk'>('one')
  const cards = tab === 'one' ? rows.filter((r) => r.term.trim() && r.definition.trim()) : parseCards(bulk)
  const add = useApiMutation(() => api<{ added: number }>(`/decks/${deckId}/cards`, { method: 'POST', json: { cards } }), ['deck', 'decks'], {
    onSuccess: (r) => {
      toast(`${r.added} ${r.added === 1 ? 'cartão adicionado' : 'cartões adicionados'}`)
      setRows([{ term: '', definition: '' }])
      setBulk('')
      onClose()
    },
  })
  function submit(e: FormEvent) {
    e.preventDefault()
    if (cards.length) add.mutate(undefined)
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Adicionar cartões"
      width={560}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form="add-cards" loading={add.isPending} disabled={cards.length === 0}>
            Adicionar {cards.length > 0 ? cards.length : ''} {cards.length === 1 ? 'cartão' : 'cartões'}
          </Button>
        </>
      }
    >
      <div className="grid h-9 grid-cols-2 rounded-control bg-surface-2 p-1 text-[13px] font-medium">
        {(['one', 'bulk'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={cx('rounded-[10px] transition-colors', tab === t ? 'bg-surface shadow-card' : 'text-muted')}>
            {t === 'one' ? 'Um a um' : 'Colar uma lista'}
          </button>
        ))}
      </div>
      <form id="add-cards" onSubmit={submit} className="mt-4">
        {tab === 'one' ? (
          <div className="flex flex-col gap-2">
            {rows.map((row, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_36px] gap-2">
                <Input placeholder="Termo" value={row.term} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, term: e.target.value } : r)))} />
                <Input placeholder="Definição" value={row.definition} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, definition: e.target.value } : r)))} />
                <Button size="icon" variant="ghost" aria-label="Remover linha" disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                  <X />
                </Button>
              </div>
            ))}
            <Button variant="ghost" className="self-start" onClick={() => setRows([...rows, { term: '', definition: '' }])}>
              <Plus />
              Outro cartão
            </Button>
          </div>
        ) : (
          <Field label="Cartões" hint="Um por linha: termo, depois hífen, dois-pontos ou tabulação, e então a definição.">
            <FieldTextarea value={bulk} onChange={(e) => setBulk(e.target.value)} className="min-h-[180px] font-mono text-[13px]" placeholder={'fotossíntese - como as plantas produzem alimento com a luz\nosmose - movimento da água através de uma membrana'} />
          </Field>
        )}
        {add.error && <p className="mt-3 text-[13px] text-danger">{add.error.message}</p>}
      </form>
    </Dialog>
  )
}

function EditDeckDialog({ open, onClose, deckId, title, description, interest }: { open: boolean; onClose: () => void; deckId: string; title: string; description: string; interest: string }) {
  const [form, setForm] = useState({ title, description, interest })
  const save = useApiMutation(() => api(`/decks/${deckId}`, { method: 'PATCH', json: form }), ['deck', 'decks'], { onSuccess: onClose })
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Editar baralho"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!form.title.trim()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Título">
          <FieldInput value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <Field label="Descrição">
          <FieldInput value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <Field label="Tema" hint="Em qual interesse do aluno este baralho se encaixa.">
          <Select value={form.interest} onChange={(e) => setForm({ ...form, interest: e.target.value })}>
            <option value="">Sem tema</option>
            {INTERESTS.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Dialog>
  )
}

function EditCardDialog({ card, deckId, onClose }: { card: Card | null; deckId: string; onClose: () => void }) {
  const [form, setForm] = useState({ term: '', definition: '' })
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  if (card && loadedFor !== card.id) {
    setForm({ term: card.term, definition: card.definition })
    setLoadedFor(card.id)
  }
  const save = useApiMutation(() => api(`/decks/${deckId}/cards/${card?.id}`, { method: 'PATCH', json: form }), ['deck'], { onSuccess: onClose })
  return (
    <Dialog
      open={Boolean(card)}
      onClose={onClose}
      title="Editar cartão"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!form.term.trim() || !form.definition.trim()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Termo">
          <FieldInput value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} />
        </Field>
        <Field label="Definição">
          <FieldTextarea value={form.definition} onChange={(e) => setForm({ ...form, definition: e.target.value })} />
        </Field>
      </div>
    </Dialog>
  )
}
