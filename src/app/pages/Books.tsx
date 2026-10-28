import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Check, ExternalLink, RotateCcw } from 'lucide-react'

import { Button, EmptyState, Skeleton } from '../components/ui'
import { api, ApiError } from '../lib/api'
import type { BookState, BooksDay } from '../../shared/types'

/** The daily reading list: Open Library picks that rotate every day. */
export function BooksPage() {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ['books'], queryFn: () => api<BooksDay>('/books/today'), retry: 1 })
  // "Li" / "quero ler": vira histórico de leitura e alimenta as listas
  // que o professor e a família já contam.
  const mark = useMutation({
    mutationFn: (input: { key: string; status: BookState | null }) => api<{ ok: boolean }>('/books/state', { method: 'PUT', json: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['books'] }),
  })
  const dayLabel = query.data ? new Date(`${query.data.day}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em]">Livros</h1>
          <p className="mt-1 text-[14.5px] text-muted">{dayLabel ? `Recomendações de ${dayLabel}. ` : ''}A lista muda todos os dias, com os livros mais lidos que combinam com o seu ano e com os seus gostos.</p>
        </div>
        <Button onClick={() => query.refetch()}>
          <RotateCcw className={query.isFetching ? 'animate-spin' : undefined} />
          Atualizar
        </Button>
      </div>

      {query.isLoading ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex gap-4 rounded-tile bg-surface p-4 shadow-card">
              <Skeleton className="h-[120px] w-[80px] shrink-0 rounded-[6px]" />
              <div className="flex-1 space-y-2 py-1">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3.5 w-1/2" />
                <Skeleton className="h-3.5 w-2/3" />
              </div>
            </div>
          ))}
        </div>
      ) : query.error ? (
        <div className="mt-6 rounded-[24px] bg-surface p-8 text-center shadow-card">
          <p className="text-[14.5px] text-danger">{query.error instanceof ApiError ? query.error.message : 'Não consegui carregar as recomendações.'}</p>
          <Button variant="primary" className="mt-4" onClick={() => query.refetch()}>
            <RotateCcw />
            Tentar de novo
          </Button>
        </div>
      ) : query.data && query.data.books.length > 0 ? (
        <>
          {query.data.stale && (
            <p className="mt-4 rounded-tile bg-warning-soft px-4 py-2.5 text-[13px] text-warning">A Open Library não respondeu agora — mostrando a última lista salva.</p>
          )}
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {query.data.books.map((book) => {
              const state = query.data.states?.[book.key]
              return (
              <div key={book.key} className="flex flex-col rounded-tile bg-surface p-4 shadow-card transition-transform duration-200 hover:-translate-y-0.5">
              <a
                href={book.url}
                target="_blank"
                rel="noreferrer"
                className="group flex gap-4"
              >
                {book.coverId ? (
                  <img
                    src={`https://covers.openlibrary.org/b/id/${book.coverId}-M.jpg`}
                    alt={`Capa de ${book.title}`}
                    loading="lazy"
                    className="h-[120px] w-[80px] shrink-0 rounded-[6px] bg-surface-2 object-cover"
                  />
                ) : (
                  <div className="grid h-[120px] w-[80px] shrink-0 place-items-center rounded-[6px] bg-surface-2 text-muted">
                    <BookOpen className="size-6" />
                  </div>
                )}
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="line-clamp-2 text-[15px] font-semibold leading-snug tracking-tight">{book.title}</p>
                  <p className="mt-1 text-[13px] text-muted">
                    {book.author}
                    {book.year ? ` · ${book.year}` : ''}
                  </p>
                  {book.interest && <span className="mt-2 w-fit rounded-full bg-accent-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-accent">{book.interest}</span>}
                  <span className="mt-auto flex items-center gap-1 pt-2 text-[12.5px] font-medium text-accent opacity-0 transition-opacity group-hover:opacity-100">
                    Ver na Open Library
                    <ExternalLink className="size-3" />
                  </span>
                </div>
              </a>
              <div className="mt-3 flex items-center gap-2 border-t border-surface-2 pt-3">
                <Button
                  size="sm"
                  variant={state === 'lido' ? 'primary' : 'secondary'}
                  onClick={() => mark.mutate({ key: book.key, status: state === 'lido' ? null : 'lido' })}
                >
                  <Check /> Li este livro
                </Button>
                <Button
                  size="sm"
                  variant={state === 'quero' ? 'primary' : 'secondary'}
                  onClick={() => mark.mutate({ key: book.key, status: state === 'quero' ? null : 'quero' })}
                >
                  Quero ler
                </Button>
              </div>
              </div>
              )
            })}
          </div>
          {query.data.history.length > 0 && (
            <section className="mt-8">
              <h2 className="text-[14px] font-semibold">Listas anteriores</h2>
              <p className="mt-0.5 text-[12.5px] text-faint">O que foi recomendado nos últimos dias — dá para acompanhar a leitura junto.</p>
              <ul className="mt-3 flex flex-col gap-2">
                {query.data.history.map((entry) => (
                  <li key={entry.day} className="rounded-tile bg-surface px-4 py-3 shadow-card">
                    <p className="text-[12.5px] font-semibold text-muted">
                      {new Date(`${entry.day}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted">{entry.books.map((book) => book.title).join(' · ')}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <div className="mt-6">
          <EmptyState icon={<BookOpen className="size-6" />} title="Nenhum livro encontrado hoje" description="A Open Library não devolveu resultados para o seu perfil. Tente atualizar mais tarde." action={<Button onClick={() => query.refetch()}>Atualizar</Button>} />
        </div>
      )}
    </div>
  )
}
