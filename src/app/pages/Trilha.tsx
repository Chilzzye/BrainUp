import { useQuery } from '@tanstack/react-query'
import { Circle, CircleCheck, CircleDot } from 'lucide-react'

import { Spinner } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { cx } from '../lib/cx'
import type { StudyProgress, TopicProgress } from '../../shared/types'

/** Como um tópico aparece na trilha: dominado, em estudo ou intocado. */
const STATUS: Record<TopicProgress['status'], { label: string; className: string; Icon: typeof Circle }> = {
  dominado: { label: 'Dominado', className: 'text-success', Icon: CircleCheck },
  estudando: { label: 'Estudando', className: 'text-accent', Icon: CircleDot },
  novo: { label: 'Ainda não estudei', className: 'text-faint', Icon: Circle },
}

/** Mapa de progresso por tópico: matéria por matéria, o que já domina e o que
 *  falta — alimentado pelo desafio do dia (por questão) e pelos simulados. */
export function Trilha() {
  const query = useQuery({
    queryKey: ['study-progress'],
    queryFn: () => api<StudyProgress>('/study/progress'),
    staleTime: 30_000,
  })

  if (query.isLoading) {
    return (
      <div className="grid min-h-[50vh] place-items-center">
        <Spinner />
      </div>
    )
  }

  if (query.error) {
    return (
      <div>
        <h1 className="text-[26px] font-bold tracking-[-0.02em]">Trilha</h1>
        <p className="mt-6 rounded-card bg-surface p-6 text-[14px] text-danger">
          {query.error instanceof ApiError ? query.error.message : 'Não consegui carregar seu progresso.'}
        </p>
      </div>
    )
  }

  const year = query.data?.year ?? null
  const subjects = (query.data?.subjects ?? []).filter((subject) => subject.topics.length > 0)
  const studied = subjects.filter((subject) => subject.total > 0).length

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em]">Trilha</h1>
          <p className="mt-1 text-[14.5px] text-muted">
            O que você já domina e o que ainda falta, matéria por matéria — vem do desafio do dia e dos simulados.
          </p>
        </div>
        {!year && (
          <span className="rounded-control bg-warning-soft px-3 py-1.5 text-[12.5px] font-semibold text-warning">
            Defina seu ano escolar em Configurações
          </span>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-card bg-surface px-4 py-3 text-[12.5px] text-muted shadow-card">
        {(['dominado', 'estudando', 'novo'] as const).map((status) => {
          const { label, className, Icon } = STATUS[status]
          return (
            <span key={status} className="inline-flex items-center gap-1.5">
              <Icon className={cx('size-4', className)} />
              {label}
            </span>
          )
        })}
        <span className="text-faint">
          {studied === 0
            ? 'Nenhum tópico estudado ainda — responda o desafio de hoje para começar.'
            : `${studied} de ${subjects.length} matérias com estudo registrado.`}
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {subjects.map((subject) => {
          const pct = subject.total > 0 ? Math.round((subject.correct / subject.total) * 100) : 0
          const mastered = subject.topics.filter((topic) => topic.status === 'dominado').length
          return (
            <section key={subject.subject} className="rounded-card bg-surface p-5 shadow-card">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-[15px] font-semibold">{subject.subject}</h2>
                <span className="text-[12.5px] text-muted">
                  {mastered > 0 && <span className="text-success">{mastered} dominado{mastered === 1 ? '' : 's'}</span>}
                  {mastered > 0 && subject.total > 0 && ' · '}
                  {subject.total > 0 ? `${subject.correct}/${subject.total} acertos` : 'sem registros'}
                </span>
              </div>
              {subject.total > 0 && (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                </div>
              )}
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {subject.topics.map((topic) => {
                  const { label, className, Icon } = STATUS[topic.status]
                  return (
                    <li
                      key={topic.topic}
                      title={label}
                      className="flex items-center gap-2.5 rounded-tile bg-surface-2 px-3 py-2.5"
                    >
                      <Icon className={cx('size-4 shrink-0', className)} />
                      <span className="min-w-0 flex-1 truncate text-[13.5px]">
                        {topic.topic === 'geral' ? 'Questões diversas' : topic.topic}
                      </span>
                      <span className="shrink-0 text-[12px] tabular-nums text-faint">
                        {topic.total > 0 ? `${topic.correct}/${topic.total}` : '—'}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}
