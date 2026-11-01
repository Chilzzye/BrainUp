import { ArrowLeft, Layers, Share2 } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router'

import { Logo } from '../components/Shell'
import { Spinner } from '../components/ui'
import { ApiError, useSharedDeck } from '../lib/api'

/** Baralho aberto por link público (/baralho/<token>).
 *  Serve para quem NÃO está logado (chamada direto do Gate, fora das rotas —
 *  por isso o token sai do pathname, não do useParams) e para quem já tem
 *  sessão, aí montada dentro do Shell. Sempre somente-leitura: nada de
 *  progresso, sessão ou dados de quem compartilhou. */
export function SharedDeck({ standalone = false }: { standalone?: boolean }) {
  const params = useParams()
  const location = useLocation()
  const token = params.token ?? location.pathname.replace(/^\/baralho\//, '').split('/')[0] ?? ''
  const { data, isLoading, error } = useSharedDeck(token)

  const body = (() => {
    if (isLoading) {
      return (
        <div className="grid min-h-[50vh] place-items-center">
          <Spinner />
        </div>
      )
    }
    if (error || !data) {
      const gone = error instanceof ApiError && error.status === 404
      return (
        <div className="grid min-h-[50vh] place-items-center text-center">
          <div>
            <p className="text-[44px]">🔗</p>
            <h1 className="mt-3 text-[24px] font-bold tracking-tight">{gone ? 'Este link não existe mais' : 'Não consegui abrir o baralho'}</h1>
            <p className="mt-2 max-w-sm text-[14px] text-muted">
              {gone ? 'O compartilhamento foi desligado por quem criou o baralho.' : 'Verifique sua conexão e tente de novo.'}
            </p>
          </div>
        </div>
      )
    }
    const { deck, cards } = data
    return (
      <div>
        <p className="flex items-center gap-2 text-[13px] font-medium text-faint">
          <Layers className="size-4" />
          {deck.cardCount} {deck.cardCount === 1 ? 'cartão' : 'cartões'} · compartilhado por link
        </p>
        <h1 className="mt-2 text-[30px] font-bold tracking-[-0.02em]">{deck.title}</h1>
        {deck.description && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{deck.description}</p>}
        <ul className="mt-6 flex flex-col gap-2">
          {cards.map((card, i) => (
            <li key={card.id} className="grid gap-2 rounded-card bg-surface px-5 py-4 shadow-card sm:grid-cols-[1fr_1.4fr] sm:gap-6">
              <div className="flex items-start gap-3">
                <span className="w-5 shrink-0 pt-0.5 text-[12px] tabular-nums text-faint">{i + 1}</span>
                <p className="text-[15px] font-medium leading-snug">{card.term}</p>
              </div>
              <p className="border-t border-line pt-2 text-[14.5px] leading-snug text-muted sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">{card.definition}</p>
            </li>
          ))}
          {cards.length === 0 && (
            <li className="rounded-card border-2 border-dashed border-line-strong py-12 text-center text-[15px] font-medium">Este baralho ainda não tem cartões.</li>
          )}
        </ul>
        {/* A porta de entrada de quem veio pelo link: criar conta e estudar. */}
        <div className="mt-8 rounded-card border border-accent/30 bg-accent-soft px-5 py-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
          <p className="text-[14px] leading-relaxed">
            <b className="font-semibold">Crie sua biblioteca de estudos</b> — cartões, revisão espaçada e simulados com a sua matéria.
          </p>
          <div className="mt-3 flex shrink-0 gap-2 sm:mt-0">
            <a href="/entrar" className="inline-flex h-10 items-center rounded-control bg-accent px-4 text-[14px] font-semibold text-white">
              Criar conta grátis
            </a>
            <a href="/demo" className="inline-flex h-10 items-center rounded-control border border-line-strong bg-surface px-4 text-[14px] font-medium">
              Amostra
            </a>
          </div>
        </div>
      </div>
    )
  })()

  if (!standalone) return body
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex h-16 w-full max-w-[1000px] items-center justify-between px-5 sm:px-8">
        <Logo />
        <Link to="/" className="inline-flex items-center gap-1.5 text-[13.5px] text-muted hover:text-fg">
          <ArrowLeft className="size-4" />
          Início
        </Link>
      </header>
      <main className="mx-auto w-full max-w-[1000px] px-5 pb-16 sm:px-8">
        <div className="mb-6 inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1.5 text-[12.5px] font-medium text-accent">
          <Share2 className="size-3.5" />
          Baralho compartilhado — somente leitura
        </div>
        {body}
      </main>
    </div>
  )
}
