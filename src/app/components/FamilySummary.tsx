import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useToast } from './ui'
import { api, useApiMutation } from '../lib/api'
import type { FamilyWeek } from '../../shared/types'

type WeeklyPayload = { summary: string; stats: FamilyWeek }

type Generated = { summary: string; stats: FamilyWeek }

/** Resumo da semana + números, o que a página da Família mostra (e o que o
 *  card do Início mostrava antes de sair dali — a página é o lugar único
 *  agora, e a mesma chave de cache vira uma chamada só).
 *  O texto já vem pronto na leitura — a família consulta sem clicar.
 *
 *  O texto gerado pela IA vem junto dos números da época em que foi gerado:
 *  se os números mudarem (novo dia de estudo, lista nova), o texto antigo some
 *  e volta o resumo calculado — senão o parágrafo e a grade ficariam contando
 *  histórias diferentes. */
export function useWeeklySummary() {
  const toast = useToast()
  const digest = useQuery({
    queryKey: ['weekly'],
    queryFn: () => api<WeeklyPayload>('/study/weekly'),
    staleTime: 60_000,
  })
  const [generated, setGenerated] = useState<Generated | null>(null)

  const generate = useApiMutation(
    () => api<Generated & { generated: boolean }>('/study/weekly', { method: 'POST' }),
    [],
    {
      onSuccess: (result) => {
        setGenerated({ summary: result.summary, stats: result.stats })
        if (!result.generated) toast('Resumo montado com os seus números')
      },
    },
  )

  const stats = digest.data?.stats ?? null
  const sameNumbers = Boolean(
    generated && stats && (Object.keys(stats) as (keyof FamilyWeek)[]).every((key) => generated.stats[key] === stats[key]),
  )

  return {
    summary: (sameNumbers ? generated?.summary : null) ?? digest.data?.summary ?? null,
    stats,
    isLoading: digest.isLoading,
    generate,
    error: generate.error,
  }
}
