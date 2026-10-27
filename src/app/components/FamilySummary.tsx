import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { Button, Card, Skeleton, Spinner, useToast } from './ui'
import { api, useApiMutation } from '../lib/api'

/** Resumo da semana em português claro, escrito pela IA para a família
 *  (ou montado a partir dos números reais quando não há chave de IA).
 *  O texto já vem pronto na leitura — a família consulta sem clicar. */
export function FamilySummary() {
  const toast = useToast()
  const digest = useQuery({ queryKey: ['weekly'], queryFn: () => api<{ summary: string }>('/study/weekly'), staleTime: 60_000 })
  const [text, setText] = useState<string | null>(null)
  const shown = text ?? digest.data?.summary ?? null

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

  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[14px] font-semibold">Resumo para a família 👨‍👩‍👧</h2>
        <Button variant="secondary" disabled={generate.isPending || digest.isLoading} onClick={() => generate.mutate(undefined)}>
          {generate.isPending ? <Spinner className="size-4" /> : null}
          {text ? 'Gerar de novo' : 'Gerar com IA'}
        </Button>
      </div>
      {shown ? (
        <p className="mt-3 text-[13.5px] leading-relaxed text-muted">{shown}</p>
      ) : digest.isLoading ? (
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
