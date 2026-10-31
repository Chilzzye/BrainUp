import { motion } from 'motion/react'
import { GraduationCap, Send } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { ApiError, sendChat, useInvalidate, type ChatMsg } from '../lib/api'
import { cx } from '../lib/cx'
import { Button, Card, Spinner } from './ui'

/**
 * Tutor de dúvidas com foco: aparece na Trilha com a matéria (e o conteúdo)
 * que o aluno escolheu, e manda o foco junto no /api/ai/chat — é isso que
 * deixa a resposta no nível do ano letivo e no assunto pedido. Trocar de
 * matéria abre uma conversa nova: contexto diferente, conversa diferente.
 */
export function Tutor({ subject, topic }: { subject: string; topic?: string }) {
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const bottom = useRef<HTMLDivElement>(null)
  const invalidate = useInvalidate()

  // Conversa nova a cada foco (matéria/conteúdo muda → o contexto muda).
  useEffect(() => {
    setMessages([
      {
        from: 'bot',
        text: `Sou seu tutor de ${subject}${topic ? ` — especificamente de ${topic}` : ''}. Pode perguntar o que não entendeu da aula, pedir exemplo ou revisão.`,
      },
    ])
    setError('')
  }, [subject, topic])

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
      const { reply } = await sendChat(history, { subject, topic })
      setMessages((prev) => [...prev, { from: 'bot', text: reply }])
      void invalidate('aiHistory')
    } catch (e) {
      // Só a mensagem do servidor: um erro de rede chega em inglês, cru de
      // máquina ("Failed to fetch").
      setError(e instanceof ApiError ? e.message : 'Não consegui responder agora. Tente de novo em instantes.')
    } finally {
      setPending(false)
    }
  }

  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-accent-soft text-accent">
          <GraduationCap className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold">Tutor de dúvidas — {subject}</h2>
          <p className="mt-0.5 text-[12.5px] text-faint">
            IA com o conteúdo do seu ano letivo{topic ? ` em ${topic}` : ''} — pergunte, peça exemplo ou peça para repetir de outro jeito.
          </p>
        </div>
      </div>

      <div className="scrollbar-thin mt-4 flex max-h-[300px] min-h-[128px] flex-col gap-2.5 overflow-y-auto pr-1">
        {messages.map((msg, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className={cx(
              'max-w-[92%] rounded-[16px] px-3.5 py-2 text-[13.5px] leading-relaxed whitespace-pre-wrap',
              msg.from === 'bot' ? 'self-start bg-surface-2 text-fg' : 'self-end bg-accent text-white',
            )}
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
          placeholder={`Sua dúvida em ${subject}…`}
          aria-label={`Pergunta para o tutor de ${subject}`}
          className="h-9 w-full min-w-0 rounded-control border border-line-strong bg-surface px-3 text-[13.5px] text-fg placeholder:text-faint transition-[border-color,box-shadow] focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-accent/15"
        />
        <Button type="submit" variant="primary" size="icon" aria-label="Enviar" disabled={!draft.trim() || pending}>
          <Send />
        </Button>
      </form>
    </Card>
  )
}
