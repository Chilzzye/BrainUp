import { motion } from 'motion/react'
import { History as HistoryIcon, Send } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { BRAND } from '../../shared/types'
import { relativeTime } from '../lib/format'
import { ApiError, sendChat, useChatHistory, useInvalidate, useMe, type ChatMsg } from '../lib/api'
import { cx } from '../lib/cx'
import { Button, Card, Spinner } from './ui'

/**
 * The study assistant on the dashboard: a small chat wired to the Worker's
 * /api/ai/chat, primed with the BrainUp pitch and the student's profile.
 */
export function AssistantChat() {
  const { data: me } = useMe()
  const first = me?.user.name?.split(' ')[0]
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [showHistory, setShowHistory] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)
  const invalidate = useInvalidate()
  const { data: saved, isLoading: historyLoading } = useChatHistory()
  const past = saved?.items ?? []

  useEffect(() => {
    setMessages([{ from: 'bot', text: `Oi${first ? `, ${first}` : ''}! Sou o assistente da ${BRAND}. Pode me perguntar sobre qualquer matéria — respondo com base no seu perfil.` }])
  }, [first])

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages, pending])

  async function send() {
    const text = draft.trim()
    if (!text || pending) return
    const history = [...messages, { from: 'user' as const, text }]
    setMessages(history)
    setDraft('')
    setError('')
    setPending(true)
    try {
      const { reply } = await sendChat(history)
      setMessages((prev) => [...prev, { from: 'bot', text: reply }])
      void invalidate('aiHistory')
    } catch (e) {
      // Só a mensagem do servidor vai para a bolha: um erro de rede chega em
      // inglês, cru de máquina ("Failed to fetch").
      setError(e instanceof ApiError ? e.message : 'Não consegui responder agora. Tente de novo em instantes.')
    } finally {
      setPending(false)
    }
  }

  return (
    <Card className="flex h-full flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold">Tire suas dúvidas</h2>
          <p className="mt-0.5 text-[12.5px] text-faint">Assistente de estudos com IA — adaptado ao seu perfil.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowHistory((open) => !open)}
          aria-pressed={showHistory}
          aria-label="Histórico de perguntas"
          title="Histórico de perguntas"
          className={cx('grid size-8 shrink-0 place-items-center rounded-tile transition-colors', showHistory ? 'bg-accent-soft text-accent' : 'text-faint hover:bg-surface-2 hover:text-fg')}
        >
          <HistoryIcon className="size-4" />
        </button>
      </div>

      {showHistory && (
        <div className="scrollbar-thin mt-3 max-h-[176px] overflow-y-auto rounded-tile bg-surface-2 p-1.5">
          {historyLoading && past.length === 0 && <p className="px-2 py-1.5 text-[12.5px] text-faint">Carregando…</p>}
          {!historyLoading && past.length === 0 && (
            <p className="px-2 py-1.5 text-[12.5px] text-faint">Nenhuma pergunta ainda — suas pesquisas ficam salvas aqui (as últimas 30).</p>
          )}
          {past.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setDraft(item.prompt)
                setShowHistory(false)
              }}
              title={item.reply}
              className="flex w-full items-start gap-2 rounded-[10px] px-2 py-1.5 text-left transition-colors hover:bg-surface"
            >
              <HistoryIcon className="mt-0.5 size-3.5 shrink-0 text-faint" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-medium text-fg">{item.prompt}</span>
                <span className="block truncate text-[11.5px] text-faint">{relativeTime(item.createdAt)}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="scrollbar-thin mt-4 flex max-h-[280px] min-h-[168px] flex-1 flex-col gap-2.5 overflow-y-auto pr-1">
        {messages.map((msg, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className={cx('max-w-[88%] rounded-[16px] px-3.5 py-2 text-[13.5px] leading-relaxed', msg.from === 'bot' ? 'self-start bg-surface-2 text-fg' : 'self-end bg-accent text-white')}
          >
            {msg.text}
          </motion.div>
        ))}
        {pending && (
          <div className="inline-flex items-center gap-2 self-start rounded-[16px] bg-surface-2 px-3.5 py-2.5 text-[13px] text-faint">
            <Spinner className="size-3.5" />
            Pensando…
          </div>
        )}
        {error && <p className="self-start text-[12.5px] text-danger">{error}</p>}
        <div ref={bottom} />
      </div>

      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Pergunte sobre uma matéria…"
          aria-label="Mensagem para o assistente"
          className="h-9 w-full min-w-0 rounded-control border border-line-strong bg-surface px-3 text-[13.5px] text-fg placeholder:text-faint transition-[border-color,box-shadow] focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-accent/15"
        />
        <Button type="submit" variant="primary" size="icon" aria-label="Enviar" disabled={!draft.trim() || pending}>
          <Send />
        </Button>
      </form>
    </Card>
  )
}
