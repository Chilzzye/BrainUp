import { useQuery } from '@tanstack/react-query'
import { Circle, CircleCheck, CircleDot } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { Button, Skeleton } from '../components/ui'
import { Tutor } from '../components/Tutor'
import { api, ApiError } from '../lib/api'
import { cx } from '../lib/cx'
import type { StudyProgress, TopicProgress } from '../../shared/types'

/** Como um tópico aparece na trilha: dominado, em estudo ou intocado. */
const STATUS: Record<TopicProgress['status'], { label: string; className: string; Icon: typeof Circle }> = {
  dominado: { label: 'Dominado', className: 'text-success', Icon: CircleCheck },
  estudando: { label: 'Estudando', className: 'text-accent', Icon: CircleDot },
  novo: { label: 'Ainda não estudei', className: 'text-faint', Icon: Circle },
}

/** Chip de seleção — mesmo desenho dos conteúdos do simulado. */
const chip = (on: boolean) =>
  cx(
    'rounded-full border px-2.5 py-1 text-[12px] transition-colors',
    on
      ? 'border-accent bg-accent-soft font-semibold text-accent'
      : 'border-line-strong bg-surface text-muted hover:border-accent hover:text-accent',
  )

/** Mapa de progresso por tópico: matéria por matéria, o que já domina e o que
 *  falta — alimentado pelo desafio do dia (por questão) e pelos simulados.
 *  Dá para escolher matéria/conteúdo e sair praticando o que se quiser. */
export function Trilha() {
  const query = useQuery({
    queryKey: ['study-progress'],
    queryFn: () => api<StudyProgress>('/study/progress'),
    staleTime: 30_000,
  })

  // O que o aluno escolheu praticar: filtra o mapa e monta o link de saída.
  const [subject, setSubject] = useState('')
  const [topic, setTopic] = useState('')
  const navigate = useNavigate()

  function pickSubject(name: string) {
    setSubject(name === subject ? '' : name)
    setTopic('')
  }

  /** Vai para o desafio do dia (foco por matéria) ou para o simulado
   *  (matéria + conteúdo), com o foco escrito na URL. */
  function practice(target: 'challenge' | 'mock') {
    const params = new URLSearchParams()
    if (subject) params.set('subject', subject)
    if (target === 'mock' && topic) params.set('topic', topic)
    // O desafio continua em /atividades (seção padrão); o simulado vai para a
    // seção Prática da mesma página, com o foco na query.
    const path = target === 'challenge' ? '/atividades' : '/atividades?secao=pratica'
    const query = params.toString()
    navigate(query ? `${path}${path.includes('?') ? '&' : '?'}${query}` : path)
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

  const loading = query.isLoading
  const year = query.data?.year ?? null
  const all = (query.data?.subjects ?? []).filter((subject) => subject.topics.length > 0)
  const studied = all.filter((subject) => subject.total > 0).length
  // Matéria escolhida → só ela no mapa; sem escolha, o mapa inteiro.
  const current = all.find((entry) => entry.subject === subject) ?? null
  const subjects = current ? [current] : all
  // "geral" é o bolo de questões diversas — não é conteúdo para praticar.
  const topics = (current?.topics ?? []).map((entry) => entry.topic).filter((entry) => entry !== 'geral')

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em]">Trilha</h1>
          <p className="mt-1 text-[14.5px] text-muted">
            O que você já domina e o que ainda falta, matéria por matéria — vem do desafio do dia e dos simulados.
          </p>
        </div>
        {!year && !loading && (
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
          {loading
            ? 'Carregando seu progresso…'
            : studied === 0
              ? 'Nenhum tópico estudado ainda — responda o desafio de hoje para começar.'
              : `${studied} de ${all.length} matérias com estudo registrado.`}
        </span>
      </div>

      {/* Escolher o conteúdo: filtra o mapa e libera a saída para praticar. */}
      <div className="mt-4 rounded-card bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11.5px] font-medium text-faint">Matéria:</span>
          {loading ? (
            <>
              <Skeleton className="h-7 w-16 rounded-full" />
              <Skeleton className="h-7 w-24 rounded-full" />
              <Skeleton className="h-7 w-20 rounded-full" />
            </>
          ) : (
            <>
              <button type="button" onClick={() => { setSubject(''); setTopic('') }} className={chip(!subject)}>
                Todas
              </button>
              {all.map((entry) => (
                <button key={entry.subject} type="button" onClick={() => pickSubject(entry.subject)} className={chip(subject === entry.subject)}>
                  {entry.subject}
                </button>
              ))}
            </>
          )}
        </div>
        {topics.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11.5px] font-medium text-faint">Conteúdo de {subject}:</span>
            {topics.map((name) => (
              <button key={name} type="button" onClick={() => setTopic(name === topic ? '' : name)} className={chip(topic === name)}>
                {name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setTopic('')}
              className="px-1 text-[11.5px] text-faint underline transition-colors hover:text-accent"
            >
              limpar
            </button>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <p className="min-w-0 flex-1 text-[12.5px] text-muted">
            {subject
              ? topic
                ? `Praticar ${topic} · ${subject}`
                : `Praticar ${subject} — escolha um conteúdo acima, se quiser. `
              : 'Escolha uma matéria e um conteúdo para praticar o que você quiser.'}
            {subject && <span className="text-faint">O mapa abaixo já está filtrado.</span>}
          </p>
          <Button variant="secondary" disabled={!subject} onClick={() => practice('challenge')}>
            Desafio
          </Button>
          <Button variant="primary" disabled={!subject} onClick={() => practice('mock')}>
            Simulado
          </Button>
        </div>
      </div>

      {/* Tutor de dúvidas com o foco que o aluno escolheu acima. */}
      {subject && (
        <div className="mt-4">
          <Tutor subject={subject} topic={topic || undefined} />
        </div>
      )}

      <div className="mt-4 flex flex-col gap-3">
        {loading ? (
          <>
            <Skeleton className="h-[136px] rounded-card" />
            <Skeleton className="h-[136px] rounded-card" />
          </>
        ) : (
          subjects.map((subject) => {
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
                {subject.topics.map((entry) => {
                  const { label, className, Icon } = STATUS[entry.status]
                  return (
                    <li
                      key={entry.topic}
                      title={label}
                      className={cx(
                        'flex items-center gap-2.5 rounded-tile bg-surface-2 px-3 py-2.5',
                        entry.topic === topic && 'ring-1 ring-accent',
                      )}
                    >
                      <Icon className={cx('size-4 shrink-0', className)} />
                      <span className="min-w-0 flex-1 truncate text-[13.5px]">
                        {entry.topic === 'geral' ? 'Questões diversas' : entry.topic}
                      </span>
                      <span className="shrink-0 text-[12px] tabular-nums text-faint">
                        {entry.total > 0 ? `${entry.correct}/${entry.total}` : '—'}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
          })
        )}
      </div>
    </div>
  )
}
