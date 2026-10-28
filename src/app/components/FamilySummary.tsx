import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { Button, Card, Skeleton, Spinner, useToast } from './ui'
import { api, useApiMutation } from '../lib/api'
import type { FamilyWeek } from '../../shared/types'

type WeeklyPayload = { summary: string; stats: FamilyWeek }

/** Resumo da semana + números, compartilhados pelo card da Home e pela
 *  página da Família (a mesma chave de cache vira uma chamada só).
 *  O texto já vem pronto na leitura — a família consulta sem clicar. */
export function useWeeklySummary() {
  const toast = useToast()
  const digest = useQuery({
    queryKey: ['weekly'],
    queryFn: () => api<WeeklyPayload>('/study/weekly'),
    staleTime: 60_000,
  })
  const [text, setText] = useState<string | null>(null)

  const generate = useApiMutation(
    () => api<{ summary: string; generated: boolean }>('/study/weekly', { method: 'POST' }),
    [],
    {
      onSuccess: (result) => {
        setText(result.summary)
        if (!result.generated) toast('Resumo montado com os seus números')
      },
    },
  )

  return {
    summary: text ?? digest.data?.summary ?? null,
    stats: digest.data?.stats ?? null,
    isLoading: digest.isLoading,
    generate,
    error: generate.error,
  }
}

/** Card da Home: um parágrafo do que o estudante fez na semana. */
export function FamilySummary() {
  const { summary: shown, isLoading, generate } = useWeeklySummary()

  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[14px] font-semibold">Resumo para a família 👨‍👩‍👧</h2>
        <Button variant="secondary" disabled={generate.isPending || isLoading} onClick={() => generate.mutate(undefined)}>
          {generate.isPending ? <Spinner className="size-4" /> : null}
          {shown ? 'Gerar de novo' : 'Gerar com IA'}
        </Button>
      </div>
      {shown ? (
        <p className="mt-3 text-[13.5px] leading-relaxed text-muted">{shown}</p>
      ) : isLoading ? (
        <Skeleton className="mt-3 h-[64px] rounded-tile" />
      ) : (
        <p className="mt-3 text-[13px] leading-relaxed text-muted">
          Um parágrafo simples do que você estudou nesta semana — dias, minutos, acertos e sequência — pronto para mandar
          para pais, avós ou responsáveis.
        </p>
      )}
      {generate.error && <p className="mt-2 text-[13px] text-danger">{generate.error.message}</p>}
    </Card>
  )
}
